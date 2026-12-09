-- ============================================================================
-- SCRIPT MAESTRO DE MIGRACION Y CONSISTENCIA PARA BASE DE DATOS DE RESPALDO
-- Proyecto destino: codlmqoqpxlvdoytymye.supabase.co
-- Ejecutar completo una sola vez en Supabase SQL Editor
-- ============================================================================

-- 1. CONSISTENCIA DEL MODELO DE DATOS (Observacion 6 del Profesor Informante)
ALTER TABLE public.evaluaciones_partido
  ADD COLUMN IF NOT EXISTS comentario text DEFAULT '';

ALTER TABLE public."Solicitud"
  DROP COLUMN IF EXISTS fecha;
ALTER TABLE public."Solicitud"
  ADD COLUMN fecha date NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS hora time without time zone DEFAULT '20:00:00';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'ubicacion'
      AND column_name = 'coord_1' AND data_type IN ('character varying', 'text')
  ) THEN
    ALTER TABLE public.ubicacion
      ALTER COLUMN coord_1 TYPE double precision USING NULLIF(trim(coord_1), '')::double precision,
      ALTER COLUMN coord_2 TYPE double precision USING NULLIF(trim(coord_2), '')::double precision;
  END IF;
END $$;

-- 2. AMPLIAR TABLA PARTIDOS Y LIMPIAR RESTRICCIONES LEGACY
ALTER TABLE public.partidos DROP CONSTRAINT IF EXISTS partidos_id_partidos_fkey;
ALTER TABLE public.partidos DROP CONSTRAINT IF EXISTS partidos_id_cancha_key;
ALTER TABLE public.partidos DROP CONSTRAINT IF EXISTS partidos_id_equipoganador_key;
ALTER TABLE public.partidos ALTER COLUMN id_cancha DROP NOT NULL;
ALTER TABLE public.partidos ALTER COLUMN id_cancha SET DEFAULT 9;
ALTER TABLE public.partidos DROP COLUMN IF EXISTS id_equipoganador;

ALTER TABLE public.partidos
  ADD COLUMN IF NOT EXISTS equipo_ganador text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS estado text DEFAULT 'programado',
  ADD COLUMN IF NOT EXISTS tiempo_segundos integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS iniciado_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS pausado_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS jugadores_a jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS jugadores_b jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS nombre_partido text DEFAULT 'Pichanga 11 vs 11',
  ADD COLUMN IF NOT EXISTS hora text DEFAULT '20:00',
  ADD COLUMN IF NOT EXISTS es_publico boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS tipo_acceso text DEFAULT 'publico',
  ADD COLUMN IF NOT EXISTS organizador_nombre text DEFAULT 'Tú',
  ADD COLUMN IF NOT EXISTS organizador_id bigint DEFAULT 27,
  ADD COLUMN IF NOT EXISTS precio_jugador text DEFAULT '$4.000 /jugador',
  ADD COLUMN IF NOT EXISTS tipo_futbol text DEFAULT 'Fútbol 11',
  ADD COLUMN IF NOT EXISTS cupos_maximos integer DEFAULT 22,
  ADD COLUMN IF NOT EXISTS convocados_ids bigint[] DEFAULT '{}'::bigint[];

-- 3. POLITICAS RLS COMPLETAS (Observaciones 3 y 13)
ALTER TABLE public.perfil ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Ver perfil de los jugadores" ON public.perfil;
CREATE POLICY "Ver perfil de los jugadores" ON public.perfil
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Actualizar propio perfil" ON public.perfil;
CREATE POLICY "Actualizar propio perfil" ON public.perfil
  FOR UPDATE TO authenticated USING (auth.uid() = id_usuario);

ALTER TABLE public.metricas_jugador ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso total metricas_jugador" ON public.metricas_jugador;
CREATE POLICY "Acceso total metricas_jugador" ON public.metricas_jugador
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.evaluaciones_partido ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso total evaluaciones" ON public.evaluaciones_partido;
CREATE POLICY "Acceso total evaluaciones" ON public.evaluaciones_partido
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.partidos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acceso total partidos" ON public.partidos;
CREATE POLICY "Acceso total partidos" ON public.partidos
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.cancha ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Permitir ver canchas" ON public.cancha;
CREATE POLICY "Permitir ver canchas" ON public.cancha
  FOR SELECT TO anon, authenticated USING (true);

-- 4. PROCEDIMIENTOS ALMACENADOS (Promedio Bayesiano C=5, m=4.0 y Sancion por Falta)
CREATE OR REPLACE FUNCTION public.penalizar_jugador_falta(
  target_id_perfil bigint,
  partido_id bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_nueva_rep numeric;
  v_nueva_asist numeric;
BEGIN
  UPDATE public.metricas_jugador
  SET 
    reputacion_bayesiana = GREATEST(1.0, ROUND((reputacion_bayesiana - 0.8)::numeric, 1)),
    tasa_asistencia = GREATEST(0.0, ROUND((tasa_asistencia - 10.0)::numeric, 1)),
    total_evaluaciones = total_evaluaciones + 1
  WHERE id_perfil = target_id_perfil
  RETURNING reputacion_bayesiana, tasa_asistencia INTO v_nueva_rep, v_nueva_asist;

  UPDATE public.perfil
  SET racha = 0
  WHERE id_perfil = target_id_perfil;

  RETURN jsonb_build_object(
    'success', true,
    'id_perfil', target_id_perfil,
    'nueva_reputacion', v_nueva_rep,
    'nueva_asistencia', v_nueva_asist
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.penalizar_jugador_falta(bigint, bigint) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.evaluar_jugador(
  p_id_partido bigint,
  p_id_evaluador bigint,
  p_id_evaluado bigint,
  p_estrellas integer,
  p_comentario text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_nueva_rep numeric;
  v_total_eval integer;
  v_c constant numeric := 5.0;
  v_m constant numeric := 4.0;
BEGIN
  INSERT INTO public.evaluaciones_partido (id_partido, id_evaluador, id_evaluado, estrellas, comentario)
  VALUES (p_id_partido, p_id_evaluador, p_id_evaluado, p_estrellas, COALESCE(p_comentario, ''));

  SELECT 
    COUNT(*),
    ROUND(((v_c * v_m + COALESCE(SUM(estrellas), 0)) / (v_c + COUNT(*)))::numeric, 1)
  INTO v_total_eval, v_nueva_rep
  FROM public.evaluaciones_partido
  WHERE id_evaluado = p_id_evaluado;

  UPDATE public.metricas_jugador
  SET 
    reputacion_bayesiana = v_nueva_rep,
    total_evaluaciones = v_total_eval
  WHERE id_perfil = p_id_evaluado;

  RETURN jsonb_build_object(
    'success', true,
    'nueva_reputacion', v_nueva_rep,
    'total_evaluaciones', v_total_eval
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.evaluar_jugador(bigint, bigint, bigint, integer, text) TO anon, authenticated;

-- 4.5. SINCRONIZAR SECUENCIAS DE AUTOINCREMENTO (evita ERROR 23505 duplicate key)
SELECT setval(pg_get_serial_sequence('public.perfil', 'id_perfil'), COALESCE((SELECT MAX(id_perfil) FROM public.perfil), 1), EXISTS(SELECT 1 FROM public.perfil));
SELECT setval(pg_get_serial_sequence('public.partidos', 'id_partidos'), COALESCE((SELECT MAX(id_partidos) FROM public.partidos), 1), EXISTS(SELECT 1 FROM public.partidos));
SELECT setval(pg_get_serial_sequence('public.evaluaciones_partido', 'id_evaluacion'), COALESCE((SELECT MAX(id_evaluacion) FROM public.evaluaciones_partido), 1), EXISTS(SELECT 1 FROM public.evaluaciones_partido));
SELECT setval(pg_get_serial_sequence('public.cancha', 'id_cancha'), COALESCE((SELECT MAX(id_cancha) FROM public.cancha), 1), EXISTS(SELECT 1 FROM public.cancha));
SELECT setval(pg_get_serial_sequence('public.ubicacion', 'id_ubi'), COALESCE((SELECT MAX(id_ubi) FROM public.ubicacion), 1), EXISTS(SELECT 1 FROM public.ubicacion));

-- 5. POBLAR LOS 40 JUGADORES Y METRICAS (sin duplicar si ya existen)
DO $$
DECLARE
  nombres text[] := ARRAY[
    'Claudio Bravo', 'Gary Medel', 'Arturo Vidal', 'Alexis Sanchez', 'Eduardo Vargas',
    'Charles Aranguiz', 'Mauricio Isla', 'Jean Beausejour', 'Jorge Valdivia', 'Gonzalo Jara',
    'Marcelo Diaz', 'Matias Fernandez', 'Esteban Paredes', 'Humberto Suazo', 'Jaime Valdes',
    'Carlos Carmona', 'Eugenio Mena', 'Francisco Silva', 'Jose Pedro Fuenzalida', 'Johnny Herrera',
    'Matias Rodriguez', 'Lucas Assadi', 'Dario Osorio', 'Alexander Aravena', 'Marcelino Nunez',
    'Vicente Pizarro', 'Brayan Cortes', 'Gabriel Suazo', 'Erick Pulgar', 'Victor Mendez',
    'Diego Valdes', 'Benjamin Kuscevic', 'Paulo Diaz', 'Guillermo Maripan', 'Felipe Loyola',
    'Maximiliano Guerrero', 'Lucas Cepeda', 'Luciano Cabral', 'Bruno Barticciotto', 'Rodrigo Echeverria'
  ];
  posiciones text[] := ARRAY['Portero', 'Defensa', 'Mediocampista', 'Delantero'];
  pos_index int;
  nuevo_id bigint;
  i int;
  nombre_actual text;
  rep numeric;
  nivel_val numeric;
BEGIN
  FOR i IN 1..40 LOOP
    nombre_actual := nombres[i];
    IF NOT EXISTS (SELECT 1 FROM public.perfil WHERE nombre_usuario = nombre_actual) THEN
      pos_index := ((i - 1) % 4) + 1;
      nivel_val := floor(random() * 30 + 65);
      rep := round((random() * 1.8 + 3.2)::numeric, 1);

      INSERT INTO public.perfil (nombre_usuario, posicion, nivel, experiencia, racha, partidosjugados, partidosganados, edad)
      VALUES (
        nombre_actual,
        posiciones[pos_index],
        nivel_val,
        (nivel_val * 10)::bigint,
        floor(random() * 6)::numeric,
        floor(random() * 25 + 5)::numeric,
        floor(random() * 15 + 3)::numeric,
        floor(random() * 18 + 19)::int
      )
      RETURNING id_perfil INTO nuevo_id;

      INSERT INTO public.metricas_jugador (id_perfil, trueskill_mu, trueskill_sigma, reputacion_bayesiana, tasa_asistencia, total_evaluaciones)
      VALUES (
        nuevo_id,
        nivel_val::double precision,
        round((random() * 3 + 5)::numeric, 2)::double precision,
        rep::double precision,
        round((random() * 15 + 85)::numeric, 1)::double precision,
        floor(random() * 20 + 5)::int
      )
      ON CONFLICT (id_perfil) DO NOTHING;
    END IF;
  END LOOP;
END $$;

-- 6. INSERTAR PARTIDOS DE EJEMPLO Y COMENTARIOS INICIALES
DO $$
DECLARE
  ids_22 bigint[];
  v_id_eval1 bigint;
  v_id_eval2 bigint;
  v_id_partido bigint;
BEGIN
  SELECT ARRAY(SELECT id_perfil FROM public.perfil ORDER BY id_perfil LIMIT 22) INTO ids_22;
  SELECT id_perfil INTO v_id_eval1 FROM public.perfil ORDER BY id_perfil LIMIT 1;
  SELECT id_perfil INTO v_id_eval2 FROM public.perfil ORDER BY id_perfil DESC LIMIT 1;

  IF NOT EXISTS (SELECT 1 FROM public.partidos WHERE nombre_partido = 'Partido Inaugural 11 vs 11') THEN
    INSERT INTO public.partidos (id_cancha, fecha, hora, estado, nombre_partido, tipo_acceso, es_publico, organizador_nombre, convocados_ids)
    VALUES (9, CURRENT_DATE - INTERVAL '2 days', '20:00', 'finalizado', 'Partido Inaugural 11 vs 11', 'publico', true, 'Tú', ids_22)
    RETURNING id_partidos INTO v_id_partido;

    IF v_id_eval1 IS NOT NULL AND v_id_eval2 IS NOT NULL THEN
      INSERT INTO public.evaluaciones_partido (id_partido, id_evaluador, id_evaluado, estrellas, comentario)
      VALUES
        (v_id_partido, v_id_eval1, v_id_eval2, 5, 'Excelente defensa, muy ordenado y con gran sentido del Fair Play.'),
        (v_id_partido, v_id_eval2, v_id_eval1, 5, 'Gran definición y compañerismo en ataque.');
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.partidos WHERE nombre_partido = 'Pichanga Nocturna de Viernes') THEN
    INSERT INTO public.partidos (id_cancha, fecha, hora, estado, nombre_partido, tipo_acceso, es_publico, organizador_nombre, precio_jugador, tipo_futbol, convocados_ids)
    VALUES
      (10, CURRENT_DATE + INTERVAL '1 day', '20:30', 'programado', 'Pichanga Nocturna de Viernes', 'publico', true, 'Claudio Bravo', '$4.500 /jugador', 'Fútbol 11', ids_22[1:18]),
      (12, CURRENT_DATE + INTERVAL '2 days', '10:00', 'programado', 'Desafío Fin de Semana', 'publico', true, 'Arturo Vidal', '$3.500 /jugador', 'Fútbol 11', ids_22[1:14]),
      (13, CURRENT_DATE + INTERVAL '3 days', '18:00', 'programado', 'Amistoso Cerrado', 'privado', false, 'Gary Medel', '$4.000 /jugador', 'Fútbol 11', ids_22);
  END IF;
END $$;
