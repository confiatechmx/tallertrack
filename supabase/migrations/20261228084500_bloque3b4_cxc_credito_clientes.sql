-- Etapa 3B.4 - Cuentas por Cobrar (CxC) MVP a Clientes/Flotillas Locales y Alertas CxP
-- Proyecto TallerTrack (vsgjdnwdgyirgasrwvpq)

ALTER TABLE public.clientes
  ADD COLUMN IF NOT EXISTS credito_habilitado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS limite_credito numeric(12, 2) NOT NULL DEFAULT 0 CHECK (limite_credito >= 0),
  ADD COLUMN IF NOT EXISTS dias_credito integer NOT NULL DEFAULT 15 CHECK (dias_credito >= 0 AND dias_credito <= 180);

CREATE INDEX IF NOT EXISTS idx_clientes_credito_habilitado
  ON public.clientes (empresa_id, credito_habilitado)
  WHERE credito_habilitado = true;
