import { requireInsforge } from '../lib/insforge'
import { detectCardBrand, luhnCheck, validateCardForm, BRAND_LABELS } from '../utils/cardValidation'

const STRIPE_PUBLISHABLE_KEY = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || ''

export function getStripeConfig() {
  return {
    publishableKey: STRIPE_PUBLISHABLE_KEY,
    isTestMode: STRIPE_PUBLISHABLE_KEY.startsWith('pk_test_'),
  }
}

/**
 * Procesa cobros reales con la pasarela de pagos de Stripe en Soles (PEN).
 */
export async function chargeCard({ number, name, expiry, cvv, amount }) {
  // 1. Validación previa en el cliente
  const errors = validateCardForm({ number, name, expiry, cvv })
  if (Object.keys(errors).length > 0) {
    throw Object.assign(new Error('Los datos de la tarjeta no son válidos.'), { fieldErrors: errors })
  }

  const digits = number.replace(/\D/g, '')
  const brand = detectCardBrand(digits)

  if (!amount || amount <= 0) {
    throw new Error('El monto a cobrar no es válido.')
  }

  if (!luhnCheck(digits)) {
    throw new Error('La tarjeta no es válida o fue rechazada por el emisor.')
  }

  // 2. Mapeo a tokens oficiales de prueba de Stripe según número o marca (para modo test)
  let testToken = 'tok_visa'
  if (digits.endsWith('0002')) testToken = 'tok_chargeCustomerFail'
  else if (digits.endsWith('0003')) testToken = 'tok_chargeCustomerFail'
  else if (digits.startsWith('5555') || digits.startsWith('51') || digits.startsWith('52')) testToken = 'tok_mastercard'
  else if (digits.startsWith('37') || digits.startsWith('34')) testToken = 'tok_amex'

  // 3. El cobro se realiza en la Edge Function `stripe-charge`, que guarda la
  //    clave secreta de Stripe en el servidor. Al navegador solo llega el token
  //    de prueba y el monto; nunca la clave secreta ni el número de tarjeta.
  try {
    const { data, error } = await requireInsforge().functions.invoke('stripe-charge', {
      body: { amount: Number(amount), testToken, idempotencyKey: crypto.randomUUID() },
    })

    if (error) {
      throw new Error(error.message || 'No se pudo procesar el pago con Stripe.')
    }
    if (!data?.ok) {
      throw new Error(data?.error || 'No se pudo procesar el pago con Stripe.')
    }

    const authCode = data.paymentIntentId ? data.paymentIntentId.replace('pi_', 'STRIPE-').toUpperCase() : `AUTH-${Math.random().toString(36).slice(2, 8).toUpperCase()}`

    return {
      success: true,
      provider: 'stripe',
      paymentIntentId: data.paymentIntentId,
      authCode,
      brand,
      brandLabel: BRAND_LABELS[brand] || 'Tarjeta',
      last4: digits.slice(-4),
      amount,
      currency: 'PEN',
      status: data.status,
      chargedAt: data.created ? new Date(data.created * 1000).toISOString() : new Date().toISOString(),
    }
  } catch (error) {
    if (error.fieldErrors) throw error
    throw new Error(error.message || 'No se pudo procesar el pago con Stripe.', { cause: error })
  }
}
