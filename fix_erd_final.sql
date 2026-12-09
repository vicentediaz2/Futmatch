-- ============================================================================
-- CORRECCION FINAL DEL MODELO RELACIONAL (ERD) - PUNTO 2 DE LA REVISION
-- Proyecto: codlmqoqpxlvdoytymye.supabase.co
-- Ejecutar en Supabase SQL Editor antes de capturar el nuevo Schema Visualizer
-- ============================================================================

-- 1. Estandarizar nombre de tabla "Solicitud" a minusculas "solicitud"
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'Solicitud'
  ) THEN
    ALTER TABLE public."Solicitud" RENAME TO solicitud;
  END IF;
END $$;

-- 2. Eliminar columna suelta equipo_ganador (text) en partidos y reemplazarla
--    por clave foranea formal hacia participacionequipos(id_participacionequipo)
ALTER TABLE public.partidos
  DROP COLUMN IF EXISTS equipo_ganador,
  DROP COLUMN IF EXISTS id_equipoganador;

ALTER TABLE public.partidos
  ADD COLUMN IF NOT EXISTS id_equipo_ganador bigint NULL;

ALTER TABLE public.partidos
  DROP CONSTRAINT IF EXISTS fk_partidos_equipo_ganador;

ALTER TABLE public.partidos
  ADD CONSTRAINT fk_partidos_equipo_ganador
  FOREIGN KEY (id_equipo_ganador)
  REFERENCES public.participacionequipos(id_participacionequipo)
  ON DELETE SET NULL;
