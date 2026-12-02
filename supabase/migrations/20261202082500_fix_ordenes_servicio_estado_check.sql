-- ==============================================================================
-- MIGRACIÓN: Restaurar estados válidos en ordenes_servicio_estado_check
-- Incluye 'Esperando Aprobación', 'Entregado' y 'Cancelado' en producción
-- ==============================================================================

ALTER TABLE public.ordenes_servicio DROP CONSTRAINT IF EXISTS ordenes_servicio_estado_check;
ALTER TABLE public.ordenes_servicio ADD CONSTRAINT ordenes_servicio_estado_check
  CHECK (estado = ANY (ARRAY[
    'Citas del Día'::text,
    'En Inspección'::text,
    'Esperando Aprobación'::text,
    'En Rampa'::text,
    'Listo para Entrega'::text,
    'Entregado'::text,
    'Cancelado'::text
  ]));
