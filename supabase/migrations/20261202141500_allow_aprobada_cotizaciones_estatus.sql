-- Permitir también 'Aprobada' en cotizaciones.estatus junto a 'Aceptada'
ALTER TABLE public.cotizaciones
  DROP CONSTRAINT IF EXISTS cotizaciones_estatus_check;

ALTER TABLE public.cotizaciones
  ADD CONSTRAINT cotizaciones_estatus_check
  CHECK (
    estatus = ANY (
      ARRAY[
        'Borrador'::text,
        'Enviada'::text,
        'Aceptada'::text,
        'Aprobada'::text,
        'Pagada'::text,
        'Cancelada'::text
      ]
    )
  );
