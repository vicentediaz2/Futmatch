import assert from 'node:assert/strict';

/**
 * Replica exacta del algoritmo implementado en App-web/src/utils/matchmaking.ts
 * y supabase/functions/matchmaking/index.ts
 */
function balancearEquipos(jugadores) {
  const MAX_TOTAL = 22;
  const MAX_POR_EQUIPO = 11;

  const convocados = jugadores.slice(0, MAX_TOTAL);
  const suplentes = jugadores.slice(MAX_TOTAL);

  const jugadoresConPuntaje = convocados.map((jugador) => {
    const puntajeReputacion = (jugador.reputacion_bayesiana / 5) * 100;
    const ratingGlobal = (jugador.nivel_habilidad * 0.7) + (puntajeReputacion * 0.3);
    return { ...jugador, ratingGlobal };
  });

  jugadoresConPuntaje.sort((a, b) => b.ratingGlobal - a.ratingGlobal);

  const equipoA = [];
  const equipoB = [];
  let sumaRatingA = 0;
  let sumaRatingB = 0;

  for (const jugador of jugadoresConPuntaje) {
    const espacioA = equipoA.length < MAX_POR_EQUIPO;
    const espacioB = equipoB.length < MAX_POR_EQUIPO;

    if (espacioA && espacioB) {
      if (sumaRatingA <= sumaRatingB) {
        equipoA.push(jugador);
        sumaRatingA += jugador.ratingGlobal;
      } else {
        equipoB.push(jugador);
        sumaRatingB += jugador.ratingGlobal;
      }
    } else if (espacioA) {
      equipoA.push(jugador);
      sumaRatingA += jugador.ratingGlobal;
    } else if (espacioB) {
      equipoB.push(jugador);
      sumaRatingB += jugador.ratingGlobal;
    }
  }

  const promedioHabilidadA = equipoA.length > 0 ? Number((sumaRatingA / equipoA.length).toFixed(1)) : 0;
  const promedioHabilidadB = equipoB.length > 0 ? Number((sumaRatingB / equipoB.length).toFixed(1)) : 0;
  const diferenciaEquilibrio = Number(Math.abs(promedioHabilidadA - promedioHabilidadB).toFixed(1));

  return {
    equipoA,
    equipoB,
    suplentes,
    metricas: {
      totalRatingA: Math.round(sumaRatingA),
      totalRatingB: Math.round(sumaRatingB),
      promedioHabilidadA,
      promedioHabilidadB,
      diferenciaEquilibrio,
      diferencia: Math.abs(Math.round(sumaRatingA - sumaRatingB)),
      jugadoresEquipoA: equipoA.length,
      jugadoresEquipoB: equipoB.length,
    },
  };
}

/**
 * Replica exacta del calculo de Promedio Bayesiano en SQL (evaluar_jugador)
 * R_b = (C * m + sum(estrellas)) / (C + n), con C = 5.0 y m = 4.0
 */
function calcularReputacionBayesiana(estrellasArray) {
  const C = 5.0;
  const m = 4.0;
  const n = estrellasArray.length;
  const suma = estrellasArray.reduce((acc, v) => acc + v, 0);
  return Number(((C * m + suma) / (C + n)).toFixed(1));
}

/**
 * Replica de penalizacion por inasistencia (penalizar_jugador_falta)
 */
function aplicarPenalizacionFalta(repActual, asistActual) {
  return {
    nueva_reputacion: Math.max(1.0, Number((repActual - 0.8).toFixed(1))),
    nueva_asistencia: Math.max(0.0, Number((asistActual - 10.0).toFixed(1))),
  };
}

let passed = 0;
let total = 0;

function runTest(name, fn) {
  total++;
  try {
    fn();
    passed++;
    console.log(`[PASS] ${name}`);
  } catch (err) {
    console.error(`[FAIL] ${name}:`, err.message);
    process.exitCode = 1;
  }
}

runTest('UT-01: Promedio Bayesiano amortigua voto extremo en jugador novato (cold-start)', () => {
  const rep = calcularReputacionBayesiana([1]);
  assert.equal(rep, 3.5);
});

runTest('UT-02: Promedio Bayesiano converge con multiples evaluaciones positivas (veterano)', () => {
  const votos = Array(20).fill(5);
  const rep = calcularReputacionBayesiana(votos);
  assert.equal(rep, 4.8);
});

runTest('UT-03: Penalizacion por inasistencia respeta limites inferiores (1.0 rep y 0% asist)', () => {
  const p1 = aplicarPenalizacionFalta(4.5, 95.0);
  assert.equal(p1.nueva_reputacion, 3.7);
  assert.equal(p1.nueva_asistencia, 85.0);

  const pFloor = aplicarPenalizacionFalta(1.3, 5.0);
  assert.equal(pFloor.nueva_reputacion, 1.0);
  assert.equal(pFloor.nueva_asistencia, 0.0);
});

runTest('UT-04: Rating efectivo aplica ponderacion exacta 70% habilidad + 30% reputacion', () => {
  const res = balancearEquipos([
    { id_perfil: 1, alias: 'A', nivel_habilidad: 80, reputacion_bayesiana: 4.5 },
    { id_perfil: 2, alias: 'B', nivel_habilidad: 80, reputacion_bayesiana: 4.5 },
  ]);
  assert.equal(res.equipoA[0].ratingGlobal, 83);
  assert.equal(res.metricas.diferenciaEquilibrio, 0);
});

runTest('UT-05: Matchmaking respeta tope estricto 11 vs 11 y deriva excedentes a suplentes', () => {
  const pool26 = Array.from({ length: 26 }, (_, idx) => ({
    id_perfil: idx + 1,
    alias: `Jugador_${idx + 1}`,
    nivel_habilidad: 65 + (idx % 30),
    reputacion_bayesiana: 3.5 + ((idx % 15) * 0.1),
  }));
  const res = balancearEquipos(pool26);
  assert.equal(res.equipoA.length, 11);
  assert.equal(res.equipoB.length, 11);
  assert.equal(res.suplentes.length, 4);
  assert.ok(res.metricas.diferenciaEquilibrio <= 1.0, `Diferencia esperada <= 1.0, recibida ${res.metricas.diferenciaEquilibrio}`);
});

console.log(`\nResumen: ${passed}/${total} pruebas unitarias aprobadas.`);
