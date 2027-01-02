-- Agregar preferencia por tenant para incluir trabajos pospuestos/diferidos en la Nota de Venta impresa
ALTER TABLE public.tenant_settings
ADD COLUMN IF NOT EXISTS mostrar_diferidos_en_nota boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.tenant_settings.mostrar_diferidos_en_nota IS
  'Si es true, incluye la sección de Trabajos Recomendados/Diferidos como deslinde técnico también en la Nota de Venta impresa (siempre se muestra en Cotización).';
