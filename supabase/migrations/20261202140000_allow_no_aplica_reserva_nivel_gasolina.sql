-- Permitir 'No Aplica' y 'Reserva' (además de NULL) en ordenes_servicio.nivel_gasolina
ALTER TABLE public.ordenes_servicio
  DROP CONSTRAINT IF EXISTS ordenes_servicio_nivel_gasolina_check;

ALTER TABLE public.ordenes_servicio
  ADD CONSTRAINT ordenes_servicio_nivel_gasolina_check
  CHECK (
    nivel_gasolina IS NULL
    OR nivel_gasolina = ANY (
      ARRAY[
        'No Aplica'::text,
        'Vacío'::text,
        'Reserva'::text,
        '1/4'::text,
        '1/2'::text,
        '3/4'::text,
        'Lleno'::text
      ]
    )
  );
