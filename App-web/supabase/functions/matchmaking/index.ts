import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { jugadores } = await req.json()

    if (!jugadores || !Array.isArray(jugadores)) {
      return new Response(
        JSON.stringify({ error: 'La lista de jugadores es requerida' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const MAX_TOTAL = 22
    const MAX_POR_EQUIPO = 11

    // 1. Limitar a máximo 22 personas (11 por equipo)
    const convocados = jugadores.slice(0, MAX_TOTAL)
    const suplentes = jugadores.slice(MAX_TOTAL)

    // 2. Calcular el puntaje ponderado (70% habilidad, 30% reputación bayesiana)
    const jugadoresConPuntaje = convocados.map((j: any) => {
      const puntajeReputacion = ((j.reputacion_bayesiana || 5) / 5) * 100
      const ratingGlobal = ((j.nivel_habilidad || 50) * 0.7) + (puntajeReputacion * 0.3)
      return { ...j, ratingGlobal }
    })

    // 3. Ordenar de mayor a menor rating
    jugadoresConPuntaje.sort((a: any, b: any) => b.ratingGlobal - a.ratingGlobal)

    const equipoA: any[] = []
    const equipoB: any[] = []
    let sumaRatingA = 0
    let sumaRatingB = 0

    // 4. Distribución Greedy con tope de 11 por equipo
    for (const jugador of jugadoresConPuntaje) {
      const espacioA = equipoA.length < MAX_POR_EQUIPO
      const espacioB = equipoB.length < MAX_POR_EQUIPO

      if (espacioA && espacioB) {
        if (sumaRatingA <= sumaRatingB) {
          equipoA.push(jugador)
          sumaRatingA += jugador.ratingGlobal
        } else {
          equipoB.push(jugador)
          sumaRatingB += jugador.ratingGlobal
        }
      } else if (espacioA) {
        equipoA.push(jugador)
        sumaRatingA += jugador.ratingGlobal
      } else if (espacioB) {
        equipoB.push(jugador)
        sumaRatingB += jugador.ratingGlobal
      }
    }

    const total = sumaRatingA + sumaRatingB
    const diff = total > 0 ? Math.abs(sumaRatingA - sumaRatingB) / total : 0
    const probabilidadEmpate = `${((1 - diff) * 100).toFixed(1)}% de balance perfecto`
    const promedioHabilidadA = equipoA.length > 0 ? Number((sumaRatingA / equipoA.length).toFixed(1)) : 0
    const promedioHabilidadB = equipoB.length > 0 ? Number((sumaRatingB / equipoB.length).toFixed(1)) : 0
    const diferenciaEquilibrio = Number(Math.abs(promedioHabilidadA - promedioHabilidadB).toFixed(1))

    return new Response(
      JSON.stringify({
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
          probabilidadEmpate,
          jugadoresEquipoA: equipoA.length,
          jugadoresEquipoB: equipoB.length,
          limitePorEquipo: MAX_POR_EQUIPO,
        }
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error: any) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
