-- La copia histórica incluía GRANT generales en tablas con RLS.
-- Las operaciones de pedidos, pagos y salón se realizan mediante RPC.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE
  public.roles, public.perfiles, public.categorias, public.productos,
  public.estados_pedido, public.mesas, public.pedidos, public.detalles_pedido,
  public.pagos, public.historial_estados_pedido, public.entregas_cocina,
  public.atenciones_salon, public.actividades_salon, public.incidencias_atencion,
  public.cancelaciones_autorizadas_atencion, public.operaciones_atencion,
  public.inventario_asignaciones, public.inventario_movimientos,
  public.inventario_recetas, public.inventario_recursos, public.schema_migrations
FROM PUBLIC, anon, authenticated;

REVOKE SELECT ON TABLE public.roles, public.perfiles, public.mesas,
  public.pedidos, public.detalles_pedido, public.pagos,
  public.historial_estados_pedido, public.entregas_cocina,
  public.atenciones_salon, public.actividades_salon, public.incidencias_atencion,
  public.cancelaciones_autorizadas_atencion, public.operaciones_atencion,
  public.inventario_asignaciones, public.inventario_movimientos,
  public.inventario_recetas, public.inventario_recursos, public.schema_migrations
FROM PUBLIC, anon;

-- Escrituras directas que sí usa el cliente, siempre sujetas a las RLS existentes.
GRANT UPDATE(nombre, apellido, telefono, preferencias) ON public.perfiles TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.productos, public.categorias TO authenticated;

REVOKE ALL ON SEQUENCE public.productos_id_seq, public.actividades_salon_id_seq,
  public.entregas_cocina_id_seq, public.historial_estados_pedido_id_seq, public.inventario_movimientos_id_seq
FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.productos_id_seq TO authenticated;
NOTIFY pgrst, 'reload schema';
