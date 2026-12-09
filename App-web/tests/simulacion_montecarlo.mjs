import { performance } from 'node:perf_hooks';
import { createClient } from '@supabase/supabase-js';

// Generador pseudoaleatorio determinista (Mulberry32) para reproducibilidad cientifica
function createRng(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function balancearGreedy(jugadores) {
  const MAX_TOTAL = 22;
  const MAX_POR_EQUIPO = 11;
  const convocados = jugadores.slice(0, MAX_TOTAL);

  const jugadoresConPuntaje = convocados.map((j) => {
    const puntajeReputacion = (j.reputacion_bayesiana / 5) * 100;
    const ratingGlobal = (j.nivel_habilidad * 0.7) + (puntajeReputacion * 0.3);
    return { ...j, ratingGlobal };
  });

  jugadoresConPuntaje.sort((a, b) => b.ratingGlobal - a.ratingGlobal);

  const equipoA = [];
  const equipoB = [];
  let sumaA = 0;
  let sumaB = 0;

  for (const j of jugadoresConPuntaje) {
    if (equipoA.length < MAX_POR_EQUIPO && equipoB.length < MAX_POR_EQUIPO) {
      if (sumaA <= sumaB) {
        equipoA.push(j);
        sumaA += j.ratingGlobal;
      } else {
        equipoB.push(j);
        sumaB += j.ratingGlobal;
      }
    } else if (equipoA.length < MAX_POR_EQUIPO) {
      equipoA.push(j);
      sumaA += j.ratingGlobal;
    } else {
      equipoB.push(j);
      sumaB += j.ratingGlobal;
    }
  }

  const promA = sumaA / equipoA.length;
  const promB = sumaB / equipoB.length;
  return {
    promA,
    promB,
    diffProm: Math.abs(promA - promB),
    diffTotal: Math.abs(sumaA - sumaB),
  };
}

function particionAleatoria(jugadores) {
  const convocados = jugadores.slice(0, 22).map((j) => {
    const puntajeReputacion = (j.reputacion_bayesiana / 5) * 100;
    return (j.nivel_habilidad * 0.7) + (puntajeReputacion * 0.3);
  });
  const promA = convocados.slice(0, 11).reduce((a, b) => a + b, 0) / 11;
  const promB = convocados.slice(11, 22).reduce((a, b) => a + b, 0) / 11;
  return Math.abs(promA - promB);
}

function stats(arr) {
  const n = arr.length;
  const mean = arr.reduce((a, b) => a + b, 0) / n;
  const variance = arr.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const stdDev = Math.sqrt(variance);
  const max = Math.max(...arr);
  const min = Math.min(...arr);
  return { mean, variance, stdDev, min, max };
}

async function main() {
  const rng = createRng(202611);
  const N_PARTIDOS = 1000;

  const diffsGreedy = [];
  const diffsRandom = [];
  const tiemposMs = [];

  for (let i = 0; i < N_PARTIDOS; i++) {
    const pool = Array.from({ length: 22 }, (_, k) => ({
      id_perfil: k + 1,
      alias: `Sim_${k + 1}`,
      nivel_habilidad: Math.round(55 + rng() * 40), // 55 - 95
      reputacion_bayesiana: Number((2.5 + rng() * 2.5).toFixed(1)), // 2.5 - 5.0
    }));

    diffsRandom.push(particionAleatoria(pool));

    const t0 = performance.now();
    const res = balancearGreedy(pool);
    const t1 = performance.now();

    diffsGreedy.push(res.diffProm);
    tiemposMs.push(t1 - t0);
  }

  const sGreedy = stats(diffsGreedy);
  const sRandom = stats(diffsRandom);
  const sTime = stats(tiemposMs);

  const bajo1Pt = diffsGreedy.filter((d) => d <= 1.0).length;
  const bajo05Pt = diffsGreedy.filter((d) => d <= 0.5).length;

  console.log('=== SIMULACION MONTE CARLO (1.000 PARTIDOS 11 vs 11) ===');
  console.log(`Asignacion Aleatoria (Baseline):`);
  console.log(`  - Diferencia media OVR: ${sRandom.mean.toFixed(3)} pts`);
  console.log(`  - Varianza: ${sRandom.variance.toFixed(4)} | Desv. Est.: ${sRandom.stdDev.toFixed(3)} | Max: ${sRandom.max.toFixed(2)} pts`);
  console.log(`Algoritmo Greedy Ponderado (Futmatch):`);
  console.log(`  - Diferencia media OVR: ${sGreedy.mean.toFixed(3)} pts`);
  console.log(`  - Varianza: ${sGreedy.variance.toFixed(4)} | Desv. Est.: ${sGreedy.stdDev.toFixed(3)} | Max: ${sGreedy.max.toFixed(2)} pts`);
  console.log(`  - Reduccion de diferencia media vs azar: ${(((sRandom.mean - sGreedy.mean) / sRandom.mean) * 100).toFixed(1)}%`);
  console.log(`  - Reduccion de varianza vs azar: ${(((sRandom.variance - sGreedy.variance) / sRandom.variance) * 100).toFixed(1)}%`);
  console.log(`  - Partidos con delta <= 1.0 pt: ${bajo1Pt}/${N_PARTIDOS} (${((bajo1Pt / N_PARTIDOS) * 100).toFixed(1)}%)`);
  console.log(`  - Partidos con delta <= 0.5 pt: ${bajo05Pt}/${N_PARTIDOS} (${((bajo05Pt / N_PARTIDOS) * 100).toFixed(1)}%)`);
  console.log(`  - Tiempo medio local de ejecucion: ${sTime.mean.toFixed(4)} ms`);

  // Pruebas de escalabilidad (N = 22, 100, 1000, 5000 jugadores)
  console.log('\n=== ANALISIS DE ESCALABILIDAD Y CUELLOS DE BOTELLA (O(N log N)) ===');
  for (const size of [22, 100, 1000, 5000]) {
    const bigPool = Array.from({ length: size }, (_, k) => ({
      id_perfil: k + 1,
      alias: `Scale_${k + 1}`,
      nivel_habilidad: Math.round(55 + rng() * 40),
      reputacion_bayesiana: Number((2.5 + rng() * 2.5).toFixed(1)),
    }));
    const t0 = performance.now();
    // Ordenamiento completo sobre N antes de truncar/seleccionar muestra el costo O(N log N)
    const mapped = bigPool.map((j) => ({
      ...j,
      ratingGlobal: (j.nivel_habilidad * 0.7) + ((j.reputacion_bayesiana / 5) * 100 * 0.3),
    }));
    mapped.sort((a, b) => b.ratingGlobal - a.ratingGlobal);
    balancearGreedy(mapped);
    const t1 = performance.now();
    console.log(`  - Pool N=${size}: ${(t1 - t0).toFixed(3)} ms`);
  }

  // Prueba real contra Supabase (Perfiles + Edge Function en la nube)
  try {
    const supabase = createClient(
      'https://codlmqoqpxlvdoytymye.supabase.co',
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNvZGxtcW9xcHhsdmRveXR5bXllIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI3ODMwMjEsImV4cCI6MjEwODM1OTAyMX0.oiNnYOOu85Guww3EbLDrOmaZwr1jkM3c1txsyBSv7v4'
    );

    const tDb0 = performance.now();
    const { data: perfiles, error: pErr } = await supabase
      .from('perfil')
      .select('id_perfil, nombre_usuario, posicion, nivel, metricas_jugador(reputacion_bayesiana)')
      .limit(22);
    const tDb1 = performance.now();

    const payload = (!pErr && perfiles && perfiles.length >= 22)
      ? perfiles.map((p) => ({
          id_perfil: p.id_perfil,
          alias: p.nombre_usuario,
          posicion: p.posicion,
          nivel_habilidad: Number(p.nivel) || 75,
          reputacion_bayesiana: Array.isArray(p.metricas_jugador)
            ? (p.metricas_jugador[0]?.reputacion_bayesiana ?? 4.5)
            : (p.metricas_jugador?.reputacion_bayesiana ?? 4.5),
        }))
      : Array.from({ length: 22 }, (_, k) => ({
          id_perfil: k + 1,
          alias: `Test_${k + 1}`,
          nivel_habilidad: Math.round(65 + (k % 25)),
          reputacion_bayesiana: Number((3.8 + (k % 12) * 0.1).toFixed(1)),
        }));

    const tEdge0 = performance.now();
    const { data: edgeRes, error: edgeErr } = await supabase.functions.invoke('matchmaking', {
      body: { jugadores: payload },
    });
    const tEdge1 = performance.now();

    console.log('\n=== MEDICION REAL EN ENTORNO CLOUD (SUPABASE) ===');
    console.log(`  - Consulta PostgreSQL (perfiles encontrados: ${perfiles?.length || 0}): ${(tDb1 - tDb0).toFixed(1)} ms`);
    if (!edgeErr && edgeRes) {
      console.log(`  - Invocacion HTTPS Edge Function (Matchmaking 22 jugadores): ${(tEdge1 - tEdge0).toFixed(1)} ms`);
      console.log(`  - Balance logrado: ${edgeRes.metricas?.probabilidadEmpate} (A: ${edgeRes.metricas?.totalRatingA} pts vs B: ${edgeRes.metricas?.totalRatingB} pts)`);
    } else {
      console.log('  - Error Edge Function:', edgeErr?.message);
    }
  } catch (err) {
    console.log('No se pudo conectar a nube:', err.message);
  }
}

main();
