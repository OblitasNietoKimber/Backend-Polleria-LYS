-- Lecturas parciales de salon y avisos dirigidos. No reescribe pedidos ni perfiles.
-- Devuelve solo el salón y las cuentas de atenciones abiertas, sin historial de cocina ni cobros históricos.
CREATE OR REPLACE FUNCTION public.flujo_mesas_parcial(p_mesa_ids bigint[])
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR COALESCE(public.rol_actual(), '') NOT IN ('mesera','admin') THEN
    RAISE EXCEPTION 'Acceso restringido a mesas' USING ERRCODE = '42501';
  END IF;

  IF p_mesa_ids IS NULL OR cardinality(p_mesa_ids) NOT BETWEEN 1 AND 100 OR array_position(p_mesa_ids,NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'Selecciona entre 1 y 100 mesas' USING ERRCODE='22023';
  END IF;

  RETURN jsonb_build_object(
    'mesas', COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id) FROM public.mesas m WHERE m.id = ANY(p_mesa_ids)), '[]'::jsonb),
    'atenciones', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', id, 'mesa_id', mesa_id, 'abierta_en', abierta_en))
      FROM public.atenciones_salon WHERE cerrada_en IS NULL AND mesa_id = ANY(p_mesa_ids)
    ), '[]'::jsonb),
    'actividades', COALESCE((
      SELECT jsonb_agg(to_jsonb(a) ORDER BY a.creado_en DESC, a.id DESC)
      FROM (SELECT * FROM public.actividades_salon ORDER BY creado_en DESC, id DESC LIMIT 20) a
    ), '[]'::jsonb),
    'cuentas', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'cuenta_principal_id', p.cuenta_principal_id, 'comanda_editable', public.comanda_salon_editable(p), 'atencion_id', p.atencion_id, 'estado', p.estado, 'estado_pago', p.estado_pago,
        'cuenta_solicitada', p.cuenta_solicitada, 'cocina_entregado_en', p.cocina_entregado_en,
        'cocina_cancelada_en', p.cocina_cancelada_en, 'version_cuenta', p.version_cuenta,
        'comensales', p.comensales, 'total', p.total, 'subtotal', p.subtotal, 'notas', p.notas,
        'items', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', d.id, 'producto_id', d.producto_id, 'nombre_producto', d.nombre_producto,
            'cantidad', d.cantidad, 'precio_unitario', d.precio_unitario, 'requiere_preparacion', d.requiere_preparacion
          ) ORDER BY d.id) FROM public.detalles_pedido d WHERE d.pedido_id = p.id
        ), '[]'::jsonb),
        'entregas', COALESCE((
          SELECT jsonb_agg(jsonb_build_object('items', e.items))
          FROM public.entregas_cocina e WHERE e.pedido_id = p.id
        ), '[]'::jsonb),
        'incidencias', COALESCE((
          SELECT jsonb_agg(jsonb_build_object('tipo', i.tipo, 'estado', i.estado, 'motivo', i.motivo) ORDER BY i.creada_en)
          FROM public.incidencias_atencion i WHERE i.pedido_id = p.id
        ), '[]'::jsonb)
      ) ORDER BY p.creado_en DESC, p.id DESC)
      FROM public.pedidos p JOIN public.atenciones_salon a ON a.id = p.atencion_id
      WHERE a.cerrada_en IS NULL AND a.mesa_id = ANY(p_mesa_ids)
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.flujo_mesas_parcial(bigint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flujo_mesas_parcial(bigint[]) TO authenticated;
NOTIFY pgrst, 'reload schema';

CREATE OR REPLACE FUNCTION public.notificar_pedido_cocina()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  pedido uuid;
  cliente uuid;
  datos jsonb;
  tipo_pedido text;
BEGIN
  IF TG_TABLE_NAME = 'detalles_pedido' THEN
    pedido := CASE WHEN TG_OP = 'DELETE' THEN OLD.pedido_id ELSE NEW.pedido_id END;
    UPDATE public.pedidos SET actualizado_en = clock_timestamp() WHERE id = pedido;
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    pedido := OLD.id;
    cliente := OLD.cliente_id;
    tipo_pedido := OLD.tipo;
  ELSE
    pedido := NEW.id;
    cliente := NEW.cliente_id;
    tipo_pedido := NEW.tipo;
  END IF;
  datos := jsonb_build_object('pedidoId', pedido, 'tipo', tipo_pedido);
  PERFORM realtime.publish('lys:staff', 'lys:pedido-actualizado', datos || jsonb_build_object('mesaId', CASE WHEN TG_OP='DELETE' THEN OLD.mesa_id ELSE NEW.mesa_id END));
  IF cliente IS NOT NULL THEN
    PERFORM realtime.publish('lys:client:' || cliente::text, 'lys:pedido-actualizado', datos);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.notificar_cambio_operativo()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  fila jsonb;
  datos jsonb := '{}'::jsonb;
  evento text := TG_ARGV[0];
BEGIN
  IF TG_OP = 'UPDATE' AND to_jsonb(NEW) = to_jsonb(OLD) THEN RETURN NULL; END IF;
  fila := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  IF evento = 'lys:mesa-actualizada' THEN
    IF TG_TABLE_NAME = 'mesas' THEN datos := jsonb_build_object('mesaId',fila->'id');
    ELSIF TG_TABLE_NAME = 'atenciones_salon' THEN datos := jsonb_build_object('mesaId',fila->'mesa_id');
    ELSE datos := jsonb_build_object('mesaId',(SELECT id FROM public.mesas WHERE lpad(numero::text,2,'0')=lpad(fila->>'mesa_numero',2,'0')));
    END IF;
  END IF;

  IF evento = 'lys:incidencia-actualizada' THEN
    IF fila->>'tipo' <> 'devolucion' THEN RETURN NULL; END IF;
    IF TG_OP = 'UPDATE' AND NEW.estado <> 'resuelta' AND OLD.estado <> 'resuelta' THEN RETURN NULL; END IF;
    IF TG_OP <> 'UPDATE' AND fila->>'estado' <> 'resuelta' THEN RETURN NULL; END IF;
  END IF;

  IF evento IN ('lys:pago-actualizado', 'lys:entrega-cocina-actualizada') THEN
    datos := jsonb_build_object('pedidoId', COALESCE(fila->>'pedido_id', fila->>'id'));
  END IF;
  PERFORM realtime.publish('lys:staff', evento, datos);
  RETURN NULL;
END;
$$;


REVOKE ALL ON FUNCTION public.notificar_pedido_cocina(), public.notificar_cambio_operativo() FROM PUBLIC, anon, authenticated;
