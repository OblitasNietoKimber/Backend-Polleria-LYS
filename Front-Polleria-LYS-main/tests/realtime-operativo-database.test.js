import { afterAll, beforeAll, expect, test } from 'vitest';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { asLocalUser, createLocalDatabase, localUsers } from '../scripts/local-db.mjs';

let db;
const query = (role, sql, params) => asLocalUser(db, localUsers.find(user => user.rol === role), tx => tx.query(sql, params));
const cambiar = async (role, action, data) => (await query(role,
  'SELECT public.flujo_operar($1, $2) AS resultado', [action, { operacion: randomUUID(), ...data }],
)).rows[0].resultado;

beforeAll(async () => {
  db = await createLocalDatabase(undefined, { inventory: true });
  await db.exec("CREATE OR REPLACE FUNCTION public.hora_lima_reservas() RETURNS time LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT TIME '17:00' $$");
}, 60000);
afterAll(async () => { await db?.close(); });

test('las reservas avisan a mesas aunque no exista ningún pedido', async () => {
  await db.exec('TRUNCATE realtime.messages');
  await cambiar('mesera', 'reservar', { mesa: 12, cliente: 'Reserva local', hora: '20:00', telefono: '987654321', comensales: 2 });
  const { rows } = await db.query("SELECT channel_name, event_name, payload FROM realtime.messages");
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.every(row => row.channel_name === 'lys:staff' && row.event_name === 'lys:mesa-actualizada')).toBe(true);
  expect(rows[0].payload).toEqual({ mesaId: 12 });
});

test('mesas solo descarga cuentas abiertas del salón, y los cobros y entregas tienen avisos propios', async () => {
  await db.exec('TRUNCATE realtime.messages');
  const { pedido } = await cambiar('mesera', 'abrir', { mesa: 13, items: [{ id: 1, qty: 1 }] });
  const cliente = randomUUID();
  await query('cliente', 'SELECT public.crear_pedido_cliente($1,$2,$3,$4,$5)',
    [cliente, 'recojo', [{ id: 1, qty: 1 }], { name: 'Cliente local', phone: '987654321' }, 'efectivo']);

  const snapshot = async () => (await query('mesera', 'SELECT public.flujo_mesas() AS data')).rows[0].data;
  const version = async () => (await snapshot()).cuentas.find(cuenta => cuenta.id === pedido).version_cuenta;
  const data = await snapshot();
  expect(data.cuentas.map(cuenta => cuenta.id)).toContain(pedido);
  expect(data.cuentas.map(cuenta => cuenta.id)).not.toContain(cliente);
  expect(data.cuentas.find(cuenta => cuenta.id === pedido)).not.toHaveProperty('historial');
  await expect(query('cliente', 'SELECT public.flujo_mesas()')).rejects.toThrow(/restringido a mesas/);

  await cambiar('caja', 'cobrar', { pedido, version: await version(), metodo: 'efectivo', recibido: 100, anticipado: true });
  for (const accion of ['comenzar', 'listo', 'entregar']) await cambiar('cocina', accion, { pedido, version: await version() });

  const mensajes = (await db.query("SELECT event_name, payload FROM realtime.messages WHERE channel_name = 'lys:staff'")).rows;
  expect(mensajes).toEqual(expect.arrayContaining([
    { event_name: 'lys:pedido-actualizado', payload: { pedidoId: pedido, tipo: 'salon', mesaId: 13 } },
    { event_name: 'lys:pago-actualizado', payload: { pedidoId: pedido } },
    { event_name: 'lys:entrega-cocina-actualizada', payload: { pedidoId: pedido } },
  ]));
  const dia = (await db.query("SELECT (creado_en AT TIME ZONE 'America/Lima')::date::text AS dia FROM public.pagos WHERE pedido_id=$1", [pedido])).rows[0].dia;
  const resumen = (await query('caja', 'SELECT public.obtener_resumen_caja($1) AS data', [dia])).rows[0].data;
  expect(resumen).toMatchObject({ cobrados: 1, efectivo: resumen.ventas });
  expect(resumen.ventas).toBeGreaterThan(0);
  await expect(query('cliente', 'SELECT public.obtener_resumen_caja($1)', [dia])).rejects.toThrow(/restringido a caja/);
});

test('catálogo anónimo puede escuchar el stock sin recibir cantidades ni canales privados', async () => {
  await db.exec('TRUNCATE realtime.messages');
  await query('admin', 'SELECT public.ajustar_inventario($1,$2,$3,$4)', [1, 1, 'Verificación del evento', randomUUID()]);
  const { rows } = await db.query("SELECT event_name, payload FROM realtime.messages WHERE channel_name = 'lys:catalogo'");
  expect(rows).toEqual([{ event_name: 'lys:catalogo-actualizado', payload: { recurso: 'stock', inventarioId: expect.any(String) } }]);
  expect((await query('anon', 'SELECT pattern FROM realtime.channels')).rows).toEqual([{ pattern: 'lys:catalogo' }]);
});

test('la lectura parcial devuelve solo la mesa afectada y reduce el tamaño de la respuesta', async () => {
  const { pedido } = await cambiar('mesera', 'abrir', { mesa: 10, items: [{ id: 1, qty: 1 }] });
  await cambiar('mesera', 'abrir', { mesa: 11, items: [{ id: 2, qty: 1 }] });
  const full = (await query('mesera', 'SELECT public.flujo_mesas() AS data')).rows[0].data;
  const partial = (await query('mesera', 'SELECT public.flujo_mesas_parcial($1) AS data', [[10]])).rows[0].data;
  expect(partial.mesas.map(m => m.id)).toEqual([10]);
  expect(partial.cuentas.map(p => p.id)).toEqual([pedido]);
  expect(partial.cuentas).toEqual(full.cuentas.filter(p => p.id === pedido));
  expect(Buffer.byteLength(JSON.stringify(partial))).toBeLessThan(Buffer.byteLength(JSON.stringify(full)));
  for (const role of ['anon','cliente','caja','cocina']) {
    await expect(query(role, 'SELECT public.flujo_mesas_parcial($1)', [[10]])).rejects.toThrow();
  }
  for (const ids of [null,[],Array(101).fill(10),[null]]) {
    await expect(query('mesera', 'SELECT public.flujo_mesas_parcial($1)', [ids])).rejects.toThrow(/entre 1 y 100/);
  }
});

test('restaurar permisos elimina GRANT amplios sin romper las lecturas de salón ni el catálogo público', async () => {
  await db.exec(await readFile(new URL('../../migrations/validacion/20261120131000_validaciones-carrito-perfiles.sql', import.meta.url), 'utf8'));
  await db.exec('CREATE TABLE public.schema_migrations(version text PRIMARY KEY,checksum text,applied_at timestamptz); GRANT ALL ON public.perfiles,public.pedidos TO anon,authenticated');
  await db.exec(await readFile(new URL('../../migrations/restauracion/20261128191000_restaurar-permisos-explicitos.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../migrations/restauracion/20261128192000_limitar-api-restaurada.sql', import.meta.url), 'utf8'));
  await db.exec('ALTER TABLE realtime.channels DISABLE ROW LEVEL SECURITY; ALTER TABLE realtime.messages DISABLE ROW LEVEL SECURITY');
  await db.exec(await readFile(new URL('../../migrations/restauracion/20261128193000_activar-rls-realtime.sql', import.meta.url), 'utf8'));
  const privilege = (await db.query("SELECT has_column_privilege('authenticated','public.perfiles','rol','UPDATE') AS allowed")).rows[0];
  expect(privilege.allowed).toBe(false);
  await expect(query('cliente', "UPDATE public.perfiles SET rol='admin' WHERE id=auth.uid()")).rejects.toThrow(/permission denied/);
  await expect(query('mesera','SELECT public.flujo_mesas_parcial($1)',[[10]])).resolves.toBeTruthy();
  await expect(query('anon','SELECT id,stock FROM public.productos_catalogo LIMIT 1')).resolves.toBeTruthy();
  expect((await query('anon','SELECT pattern FROM realtime.channels')).rows).toEqual([{ pattern: 'lys:catalogo' }]);
  await expect(query('anon','SELECT id FROM public.pagos LIMIT 1')).rejects.toThrow(/permission denied/);
  await expect(query('cliente', "UPDATE public.pedidos SET notas='Alterado' WHERE false")).rejects.toThrow(/permission denied/);
  await expect(query('cliente', "UPDATE public.perfiles SET nombre='Cliente Local' WHERE id=auth.uid()")).resolves.toBeTruthy();
  await expect(query('cliente','SELECT public.crear_pedido_cliente_validacion_base($1,$2,$3,$4,$5)',
    [randomUUID(),'recojo',[],{},'efectivo'])).rejects.toThrow(/permission denied/);
});
