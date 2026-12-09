export interface JugadorMatchmaking {
  id_perfil: number | string;
  alias: string;
  nivel_habilidad: number;       // Base de habilidad (ej: de 1 a 100)
  reputacion_bayesiana: number;  // Cálculo Bayesiano (1 a 5)
}

/**
 * Motor Algorítmico de Matchmaking
 * Divide una lista de jugadores en dos equipos de fútbol 11 (máximo 22 personas, 11 por equipo)
 * optimizando el equilibrio global mediante una heurística Greedy ponderada.
 */
export function balancearEquipos(jugadores: JugadorMatchmaking[]) {
  const MAX_TOTAL = 22;
  const MAX_POR_EQUIPO = 11;

  // 1. Limitar a un máximo de 22 jugadores convocados (11 por cada equipo)
  const convocados = jugadores.slice(0, MAX_TOTAL);
  const suplentes = jugadores.slice(MAX_TOTAL);

  // 2. Calcular el "Puntaje Efectivo" de cada jugador:
  // 70% habilidad técnica + 30% impacto de reputación/puntualidad
  const jugadoresConPuntaje = convocados.map(jugador => {
    const puntajeReputacion = (jugador.reputacion_bayesiana / 5) * 100;
    const ratingGlobal = (jugador.nivel_habilidad * 0.7) + (puntajeReputacion * 0.3);
    
    return { 
      ...jugador, 
      ratingGlobal 
    };
  });

  // 3. Ordenar jugadores de mayor a menor rating
  jugadoresConPuntaje.sort((a, b) => b.ratingGlobal - a.ratingGlobal);

  const equipoA: typeof jugadoresConPuntaje = [];
  const equipoB: typeof jugadoresConPuntaje = [];
  let sumaRatingA = 0;
  let sumaRatingB = 0;

  // 4. Distribución Greedy con límite estricto de 11 jugadores por equipo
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
      probabilidadEmpate: calcularProbabilidad(sumaRatingA, sumaRatingB),
      jugadoresEquipoA: equipoA.length,
      jugadoresEquipoB: equipoB.length,
      limitePorEquipo: MAX_POR_EQUIPO
    }
  };
}

// Función auxiliar para calcular el porcentaje de equilibrio
function calcularProbabilidad(ratingA: number, ratingB: number): string {
  if (ratingA === 0 && ratingB === 0) return "0%";
  const total = ratingA + ratingB;
  const diff = Math.abs(ratingA - ratingB) / total;
  const balance = (1 - diff) * 100;
  return `${balance.toFixed(1)}% de balance perfecto`;
}
