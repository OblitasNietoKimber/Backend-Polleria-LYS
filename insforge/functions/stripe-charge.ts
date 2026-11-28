// Edge Function de InsForge: procesa el cobro con tarjeta en Stripe.
// La clave secreta vive solo aquí, como secreto STRIPE_SECRET_KEY del proyecto;
// nunca debe enviarse al navegador ni guardarse en variables VITE_*.
import { createClient } from 'npm:@insforge/sdk';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

// Solo se aceptan los tokens de prueba oficiales de Stripe que usa el checkout.
const ALLOWED_TOKENS = new Set(['tok_visa', 'tok_mastercard', 'tok_amex', 'tok_chargeCustomerFail']);
const MAX_AMOUNT_PEN = 5000;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function translateStripeError(error: { decline_code?: string; code?: string; message?: string } | null): string {
  if (!error) return 'Ocurrió un error al procesar el pago con Stripe.';
  const code = error.decline_code || error.code || '';
  const message = error.message || '';
  if (code === 'insufficient_funds') return 'Fondos insuficientes en la tarjeta.';
  if (code === 'expired_card') return 'La tarjeta ha vencido.';
  if (code === 'incorrect_cvc') return 'El código de seguridad (CVC) es incorrecto.';
  if (code === 'card_declined' || code === 'generic_decline') return 'La tarjeta fue rechazada por el emisor.';
  if (code === 'processing_error') return 'Error temporal al procesar la tarjeta. Intenta nuevamente.';
  if (message.includes('declined')) return 'La tarjeta fue rechazada por el emisor.';
  return 'No se pudo procesar el pago con Stripe. Revisa los datos de la tarjeta.';
}

export default async function (req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, error: 'Método no permitido.' }, 405);

  const secretKey = Deno.env.get('STRIPE_SECRET_KEY');
  if (!secretKey) return json({ ok: false, error: 'La pasarela de pagos no está configurada.' }, 500);

  // Solo usuarios autenticados pueden generar cobros.
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const client = createClient({ baseUrl: Deno.env.get('INSFORGE_BASE_URL'), accessToken: token });
  const { data: userData } = await client.auth.getCurrentUser();
  const userId = userData?.user?.id;
  if (!userId) return json({ ok: false, error: 'Debes iniciar sesión para pagar con tarjeta.' }, 401);

  let body: { amount?: unknown; testToken?: unknown; idempotencyKey?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'Solicitud inválida.' }, 400);
  }

  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT_PEN) {
    return json({ ok: false, error: 'El monto a cobrar no es válido.' }, 400);
  }
  const testToken = String(body.testToken || '');
  if (!ALLOWED_TOKENS.has(testToken)) {
    return json({ ok: false, error: 'La tarjeta no es válida o fue rechazada por el emisor.' }, 400);
  }
  const idempotencyKey = typeof body.idempotencyKey === 'string' && body.idempotencyKey.length <= 255
    ? body.idempotencyKey
    : crypto.randomUUID();

  const params = new URLSearchParams();
  params.append('amount', String(Math.round(amount * 100))); // Céntimos en PEN
  params.append('currency', 'pen');
  params.append('confirm', 'true');
  params.append('payment_method_data[type]', 'card');
  params.append('payment_method_data[card][token]', testToken);
  params.append('payment_method_data[billing_details][name]', 'Cliente Pollería LYS');
  params.append('description', `Pollería LYS - Cobro con tarjeta (S/ ${amount.toFixed(2)})`);
  params.append('metadata[user_id]', userId);
  params.append('automatic_payment_methods[enabled]', 'true');
  params.append('automatic_payment_methods[allow_redirects]', 'never');

  let data: { id?: string; status?: string; created?: number; error?: { decline_code?: string; code?: string; message?: string } };
  try {
    const response = await fetch('https://api.stripe.com/v1/payment_intents', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': idempotencyKey,
      },
      body: params,
    });
    data = await response.json();
  } catch {
    return json({ ok: false, error: 'No se pudo conectar con Stripe. Intenta nuevamente.' }, 502);
  }

  // Los rechazos de tarjeta se devuelven con 200 para que el SDK entregue el mensaje.
  if (data.error) return json({ ok: false, error: translateStripeError(data.error) });

  return json({
    ok: true,
    paymentIntentId: data.id,
    status: data.status,
    created: data.created,
  });
}
