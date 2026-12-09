import { useState, useEffect } from 'react';
import { balancearEquipos, type JugadorMatchmaking } from '../utils/matchmaking';
import { supabase } from '../lib/supabase';

// Interfaz extendida para incluir posición
interface JugadorConPosicion extends JugadorMatchmaking {
  posicion?: string;
  ratingGlobal?: number;
}

// Lista de respaldo de 22 jugadores por si no hay conexión
const jugadoresRespaldo22: JugadorConPosicion[] = [
  { id_perfil: 1, alias: 'Claudio Bravo', posicion: 'Portero', nivel_habilidad: 88, reputacion_bayesiana: 4.9 },
  { id_perfil: 2, alias: 'Gary Medel', posicion: 'Defensa', nivel_habilidad: 86, reputacion_bayesiana: 4.8 },
  { id_perfil: 3, alias: 'Arturo Vidal', posicion: 'Mediocampista', nivel_habilidad: 90, reputacion_bayesiana: 4.2 },
  { id_perfil: 4, alias: 'Alexis Sanchez', posicion: 'Delantero', nivel_habilidad: 92, reputacion_bayesiana: 4.7 },
  { id_perfil: 5, alias: 'Eduardo Vargas', posicion: 'Delantero', nivel_habilidad: 85, reputacion_bayesiana: 4.0 },
  { id_perfil: 6, alias: 'Charles Aranguiz', posicion: 'Mediocampista', nivel_habilidad: 89, reputacion_bayesiana: 5.0 },
  { id_perfil: 7, alias: 'Mauricio Isla', posicion: 'Defensa', nivel_habilidad: 83, reputacion_bayesiana: 4.4 },
  { id_perfil: 8, alias: 'Jean Beausejour', posicion: 'Defensa', nivel_habilidad: 82, reputacion_bayesiana: 4.6 },
  { id_perfil: 9, alias: 'Jorge Valdivia', posicion: 'Mediocampista', nivel_habilidad: 91, reputacion_bayesiana: 3.8 },
  { id_perfil: 10, alias: 'Gonzalo Jara', posicion: 'Defensa', nivel_habilidad: 81, reputacion_bayesiana: 4.1 },
  { id_perfil: 11, alias: 'Marcelo Diaz', posicion: 'Mediocampista', nivel_habilidad: 87, reputacion_bayesiana: 4.9 },
  { id_perfil: 12, alias: 'Matias Fernandez', posicion: 'Mediocampista', nivel_habilidad: 86, reputacion_bayesiana: 4.8 },
  { id_perfil: 13, alias: 'Esteban Paredes', posicion: 'Delantero', nivel_habilidad: 88, reputacion_bayesiana: 4.9 },
  { id_perfil: 14, alias: 'Humberto Suazo', posicion: 'Delantero', nivel_habilidad: 87, reputacion_bayesiana: 4.7 },
  { id_perfil: 15, alias: 'Jaime Valdes', posicion: 'Mediocampista', nivel_habilidad: 85, reputacion_bayesiana: 4.3 },
  { id_perfil: 16, alias: 'Carlos Carmona', posicion: 'Mediocampista', nivel_habilidad: 82, reputacion_bayesiana: 4.5 },
  { id_perfil: 17, alias: 'Eugenio Mena', posicion: 'Defensa', nivel_habilidad: 83, reputacion_bayesiana: 4.6 },
  { id_perfil: 18, alias: 'Francisco Silva', posicion: 'Mediocampista', nivel_habilidad: 80, reputacion_bayesiana: 4.7 },
  { id_perfil: 19, alias: 'Jose Pedro Fuenzalida', posicion: 'Delantero', nivel_habilidad: 84, reputacion_bayesiana: 4.9 },
  { id_perfil: 20, alias: 'Johnny Herrera', posicion: 'Portero', nivel_habilidad: 85, reputacion_bayesiana: 4.2 },
  { id_perfil: 21, alias: 'Lucas Assadi', posicion: 'Mediocampista', nivel_habilidad: 79, reputacion_bayesiana: 4.4 },
  { id_perfil: 22, alias: 'Dario Osorio', posicion: 'Delantero', nivel_habilidad: 82, reputacion_bayesiana: 4.6 },
];

export function GeneradorEquipos() {
  const [equipoA, setEquipoA] = useState<JugadorConPosicion[]>([]);
  const [equipoB, setEquipoB] = useState<JugadorConPosicion[]>([]);
  const [metricas, setMetricas] = useState<any>(null);
  const [generando, setGenerando] = useState(false);
  const [origenCalculo, setOrigenCalculo] = useState<string | null>(null);
  const [jugadoresBD, setJugadoresBD] = useState<JugadorConPosicion[]>([]);

  // Cargar jugadores reales de la base de datos
  useEffect(() => {
    async function cargarJugadores() {
      try {
        const { data, error } = await supabase
          .from('perfil')
          .select('id_perfil, nombre_usuario, posicion, nivel, metricas_jugador(reputacion_bayesiana)')
          .limit(22);

        if (!error && data && data.length >= 22) {
          const mapeados: JugadorConPosicion[] = data.slice(0, 22).map((p: any) => ({
            id_perfil: p.id_perfil,
            alias: p.nombre_usuario,
            posicion: p.posicion || 'Delantero',
            nivel_habilidad: Number(p.nivel) || 75,
            reputacion_bayesiana: p.metricas_jugador?.[0]?.reputacion_bayesiana ?? (p.metricas_jugador?.reputacion_bayesiana || 4.5),
          }));
          setJugadoresBD(mapeados);
        } else {
          setJugadoresBD(jugadoresRespaldo22);
        }
      } catch {
        setJugadoresBD(jugadoresRespaldo22);
      }
    }

    cargarJugadores();
  }, []);

  const handleBalancear = async () => {
    setGenerando(true);
    setOrigenCalculo(null);

    const listaAUsar = jugadoresBD.length >= 22 ? jugadoresBD.slice(0, 22) : jugadoresRespaldo22;

    try {
      // 1. Invocar el cálculo en la nube (Edge Function de Supabase)
      const { data, error } = await supabase.functions.invoke('matchmaking', {
        body: { jugadores: listaAUsar },
      });

      if (!error && data?.equipoA && data?.equipoB) {
        setEquipoA(data.equipoA);
        setEquipoB(data.equipoB);
        setMetricas(data.metricas);
        setOrigenCalculo('Procesado en Supabase Edge Functions');
      } else {
        throw new Error(error?.message || 'Respuesta vacía');
      }
    } catch (err) {
      console.warn('Fallback a cálculo local:', err);
      const resultado = balancearEquipos(listaAUsar);
      setEquipoA(resultado.equipoA);
      setEquipoB(resultado.equipoB);
      setMetricas(resultado.metricas);
      setOrigenCalculo('Procesado localmente (Algoritmo Greedy)');
    } finally {
      setGenerando(false);
    }
  };

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-100 pb-4 mb-6">
        <div>
          <h2 className="text-base font-bold text-zinc-900 tracking-tight">Motor de Emparejamiento Inteligente</h2>
          <p className="text-xs text-zinc-500">Distribución de 22 jugadores en 2 escuadras de 11 equilibradas</p>
        </div>
        <button
          onClick={handleBalancear}
          disabled={generando}
          className="rounded-xl bg-zinc-950 px-5 py-2.5 text-xs font-bold text-white uppercase tracking-wider transition-all hover:bg-zinc-800 disabled:opacity-50 active:scale-95"
        >
          {generando ? 'Optimizando...' : 'Balancear Equipos'}
        </button>
      </div>

      {metricas && (
        <div className="mb-6 rounded-xl bg-zinc-50 border border-zinc-200 p-4 text-center">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Paridad del Partido</span>
          <p className="text-xl font-black text-zinc-900">{metricas.probabilidadEmpate}</p>
          <p className="text-[10px] text-zinc-500 mt-1">
            Diferencia de rating global: {metricas.diferencia.toFixed(1)} pts • Total: {metricas.jugadoresEquipoA || 11} vs {metricas.jugadoresEquipoB || 11} jugadores
          </p>
          {origenCalculo && (
            <span className="mt-2 inline-block rounded-full bg-zinc-200 px-3 py-0.5 text-[10px] font-bold text-zinc-800">
              {origenCalculo}
            </span>
          )}
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {/* Equipo A */}
        <div className="rounded-xl bg-zinc-50 p-4 border border-zinc-100">
          <div className="mb-3 flex items-center justify-between border-b border-zinc-200 pb-2">
            <h3 className="font-bold text-xs uppercase tracking-wider text-zinc-900">
              EQUIPO 1 (LOCAL) <span className="text-xs text-zinc-400 font-normal ml-1">({metricas?.totalRatingA || 0} pts)</span>
            </h3>
            <span className="rounded bg-zinc-200 px-2 py-0.5 text-[10px] font-bold text-zinc-800">
              {equipoA.length} / 11 Jugadores
            </span>
          </div>
          <ul className="space-y-1.5 max-h-96 overflow-y-auto pr-1">
            {equipoA.length === 0 && <li className="text-center text-xs text-zinc-400 py-6">Presiona el botón para repartir los 22 jugadores...</li>}
            {equipoA.map((j, idx) => (
              <li key={j.id_perfil || idx} className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs shadow-xs border border-zinc-100">
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-100 text-[10px] font-bold text-zinc-600">
                    {idx + 1}
                  </span>
                  <span className="font-bold text-zinc-800">{j.alias}</span>
                  {/* Posición visible */}
                  <span className="rounded bg-blue-50 text-blue-700 px-1.5 py-0.2 text-[9px] font-bold border border-blue-100">
                    {j.posicion || 'Delantero'}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                  <span className="text-zinc-700 font-semibold">Fair Play {Number(j.reputacion_bayesiana).toFixed(1)}</span>
                  <span>•</span>
                  <span>OVR {j.nivel_habilidad}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* Equipo B */}
        <div className="rounded-xl bg-zinc-50 p-4 border border-zinc-100">
          <div className="mb-3 flex items-center justify-between border-b border-zinc-200 pb-2">
            <h3 className="font-bold text-xs uppercase tracking-wider text-zinc-900">
              EQUIPO 2 (VISITA) <span className="text-xs text-zinc-400 font-normal ml-1">({metricas?.totalRatingB || 0} pts)</span>
            </h3>
            <span className="rounded bg-zinc-200 px-2 py-0.5 text-[10px] font-bold text-zinc-800">
              {equipoB.length} / 11 Jugadores
            </span>
          </div>
          <ul className="space-y-1.5 max-h-96 overflow-y-auto pr-1">
            {equipoB.length === 0 && <li className="text-center text-xs text-zinc-400 py-6">Presiona el botón para repartir los 22 jugadores...</li>}
            {equipoB.map((j, idx) => (
              <li key={j.id_perfil || idx} className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs shadow-xs border border-zinc-100">
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-100 text-[10px] font-bold text-zinc-600">
                    {idx + 1}
                  </span>
                  <span className="font-bold text-zinc-800">{j.alias}</span>
                  {/* Posición visible */}
                  <span className="rounded bg-blue-50 text-blue-700 px-1.5 py-0.2 text-[9px] font-bold border border-blue-100">
                    {j.posicion || 'Delantero'}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                  <span className="text-zinc-700 font-semibold">Fair Play {Number(j.reputacion_bayesiana).toFixed(1)}</span>
                  <span>•</span>
                  <span>OVR {j.nivel_habilidad}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
