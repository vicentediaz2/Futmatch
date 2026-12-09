import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';

// Tipo de dato para la interfaz
interface Jugador {
  id: string | number;
  nombre: string;
  posicion: string;
  habilidad: number;
  reputacion: string;
  tasaAsistencia?: number;
  partidosJugados?: number;
  partidosGanados?: number;
  racha?: number;
  estado: string;
}

interface ComentarioJugador {
  id_evaluacion: number;
  estrellas: number;
  comentario: string;
  fecha_creacion: string;
}

export function JugadoresPage() {
  const [jugadores, setJugadores] = useState<Jugador[]>([]);
  const [cargando, setCargando] = useState(true);
  
  // Estados para filtros
  const [filtroPosicion, setFiltroPosicion] = useState('Todos');
  const [busqueda, setBusqueda] = useState('');
  const [invitados, setInvitados] = useState<Set<string | number>>(new Set());

  // Estado para Modal de Perfil de Jugador
  const [jugadorSeleccionado, setJugadorSeleccionado] = useState<Jugador | null>(null);
  const [comentariosPerfil, setComentariosPerfil] = useState<ComentarioJugador[]>([]);
  const [cargandoComentarios, setCargandoComentarios] = useState(false);

  useEffect(() => {
    async function fetchJugadores() {
      try {
        // Consultamos la tabla perfil vinculada con metricas_jugador
        const { data, error } = await supabase
          .from('perfil')
          .select('id_perfil, nombre_usuario, posicion, nivel, partidosjugados, partidosganados, racha, metricas_jugador(reputacion_bayesiana, tasa_asistencia)')
          .order('id_perfil', { ascending: false });
        
        if (error) throw error;

        // Mapeamos los datos reales desde Supabase
        const jugadoresMapeados: Jugador[] = (data || []).map((p: any) => {
          let pos = p.posicion || 'Delantero';
          if (pos === 'Mediocampista') pos = 'Medio';

          let rep = 5.0;
          let asistencia = 95;

          if (p.metricas_jugador) {
            if (Array.isArray(p.metricas_jugador) && p.metricas_jugador.length > 0) {
              rep = Number(p.metricas_jugador[0].reputacion_bayesiana) || 5.0;
              asistencia = Number(p.metricas_jugador[0].tasa_asistencia) || 95;
            } else if (typeof p.metricas_jugador === 'object') {
              rep = Number(p.metricas_jugador.reputacion_bayesiana) || 5.0;
              asistencia = Number(p.metricas_jugador.tasa_asistencia) || 95;
            }
          }

          return {
            id: p.id_perfil,
            nombre: p.nombre_usuario || 'Jugador Anónimo',
            posicion: pos,
            habilidad: Math.round(Number(p.nivel)) || 75,
            reputacion: rep.toFixed(1),
            tasaAsistencia: asistencia,
            partidosJugados: Number(p.partidosjugados) || 0,
            partidosGanados: Number(p.partidosganados) || 0,
            racha: Number(p.racha) || 0,
            estado: 'libre'
          };
        });

        setJugadores(jugadoresMapeados);
      } catch (err) {
        console.error('Error al cargar jugadores reales desde la base de datos:', err);
      } finally {
        setCargando(false);
      }
    }

    fetchJugadores();
  }, []);

  // Abrir modal de perfil y cargar sus comentarios de la BD
  const abrirPerfilJugador = async (jugador: Jugador) => {
    setJugadorSeleccionado(jugador);
    setCargandoComentarios(true);
    setComentariosPerfil([]);

    try {
      const { data, error } = await supabase
        .from('evaluaciones_partido')
        .select('id_evaluacion, estrellas, comentario, fecha_creacion')
        .eq('id_evaluado', jugador.id)
        .neq('comentario', '')
        .order('id_evaluacion', { ascending: false });

      if (!error && data) {
        setComentariosPerfil(data as ComentarioJugador[]);
      }
    } catch (err) {
      console.warn('Error al cargar comentarios del perfil:', err);
    } finally {
      setCargandoComentarios(false);
    }
  };

  // Lógica de filtrado
  const jugadoresFiltrados = jugadores.filter(j => {
    const textoBuscar = busqueda.toLowerCase().trim();
    const coincideTexto = !textoBuscar || (j.nombre || '').toLowerCase().includes(textoBuscar);

    const pos = (j.posicion || '').toLowerCase();
    const fPos = filtroPosicion.toLowerCase();
    const coincidePos =
      filtroPosicion === 'Todos' ||
      pos === fPos ||
      (filtroPosicion === 'Medio' && (pos === 'medio' || pos === 'mediocampista'));

    return coincidePos && coincideTexto;
  });

  const handleInvitar = (id: string | number) => {
    const nuevosInvitados = new Set(invitados);
    nuevosInvitados.add(id);
    setInvitados(nuevosInvitados);
    alert('Invitación enviada exitosamente.');
  };

  return (
    <section className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-col gap-0.5">
        <h1 className="text-xl font-bold tracking-tight text-zinc-900">Bolsa de Jugadores</h1>
        <p className="text-xs text-zinc-500">
          Encuentra futbolistas disponibles en la comunidad ({jugadores.length} registrados)
        </p>
      </div>

      {/* Buscador */}
      <div className="relative">
        <input
          type="text"
          placeholder="Buscar por nombre o apellido..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          className="w-full rounded-xl border border-zinc-200 bg-white py-3 pr-4 pl-10 text-xs text-zinc-900 outline-none transition-all placeholder:text-zinc-400 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
        />
        <svg className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
      </div>

      {/* Filtros de Posición */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
        {['Todos', 'Delantero', 'Medio', 'Defensa', 'Portero'].map(pos => (
          <button
            key={pos}
            onClick={() => setFiltroPosicion(pos)}
            className={`whitespace-nowrap rounded-lg px-4 py-2 text-[10px] font-bold uppercase tracking-wider transition-all ${
              filtroPosicion === pos
                ? 'bg-zinc-950 text-white shadow-xs'
                : 'border border-zinc-200 bg-white text-zinc-500 hover:bg-zinc-50'
            }`}
          >
            {pos}
          </button>
        ))}
      </div>

      {/* Lista de Jugadores */}
      <div className="grid gap-3 sm:grid-cols-2">
        {cargando ? (
          <p className="text-center py-8 text-xs text-zinc-500 col-span-full">Cargando base de datos...</p>
        ) : jugadoresFiltrados.length > 0 ? (
          jugadoresFiltrados.map((jugador) => (
            <div key={jugador.id} className="flex items-center justify-between rounded-2xl border border-zinc-100 bg-white p-4 shadow-sm transition-all hover:border-zinc-300">
              <div 
                onClick={() => abrirPerfilJugador(jugador)}
                className="flex items-center gap-3 cursor-pointer group flex-1"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-zinc-100 font-bold text-zinc-700 text-sm group-hover:bg-zinc-950 group-hover:text-white transition-colors">
                  {jugador.nombre.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 group-hover:text-blue-600 transition-colors">
                    {jugador.nombre}
                  </h3>
                  <div className="mt-0.5 flex items-center gap-2 text-[10px] text-zinc-500">
                    <span className="font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100">
                      {jugador.posicion}
                    </span>
                    <span>•</span>
                    <span className="font-semibold text-zinc-700">
                      Fair Play {jugador.reputacion}
                    </span>
                    <span>•</span>
                    <span className="font-semibold text-zinc-500">OVR {jugador.habilidad}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pl-2">
                <button
                  onClick={() => abrirPerfilJugador(jugador)}
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-bold text-zinc-700 hover:bg-zinc-50 transition-colors"
                >
                  Ver Perfil
                </button>
                <button
                  onClick={() => handleInvitar(jugador.id)}
                  disabled={invitados.has(jugador.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                    invitados.has(jugador.id)
                      ? 'bg-zinc-100 text-zinc-400 cursor-not-allowed'
                      : 'bg-zinc-950 text-white hover:bg-zinc-800 active:scale-95'
                  }`}
                >
                  {invitados.has(jugador.id) ? 'Enviado' : 'Invitar'}
                </button>
              </div>
            </div>
          ))
        ) : (
          <p className="text-center py-8 text-xs text-zinc-500 col-span-full">No se encontraron jugadores que coincidan con la búsqueda.</p>
        )}
      </div>

      {/* ============================================================== */}
      {/* MODAL DE PERFIL DE JUGADOR CON COMENTARIOS Y ESTADÍSTICAS       */}
      {/* ============================================================== */}
      {jugadorSeleccionado && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            {/* Header del Modal */}
            <div className="flex items-start justify-between border-b border-zinc-100 pb-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-zinc-950 text-lg font-bold text-white">
                  {jugadorSeleccionado.nombre.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h2 className="text-base font-bold text-zinc-900">{jugadorSeleccionado.nombre}</h2>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 border border-blue-100">
                      {jugadorSeleccionado.posicion}
                    </span>
                    <span className="text-xs text-zinc-400">•</span>
                    <span className="text-xs font-semibold text-zinc-600">
                      Nivel OVR {jugadorSeleccionado.habilidad}
                    </span>
                  </div>
                </div>
              </div>

              <button
                onClick={() => setJugadorSeleccionado(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              >
                ✕
              </button>
            </div>

            {/* Métricas y Estadísticas */}
            <div className="grid grid-cols-3 gap-2 my-5 text-center">
              <div className="rounded-xl bg-zinc-50 p-3 border border-zinc-100">
                <p className="text-[10px] font-bold uppercase text-zinc-400 tracking-wider">Fair Play</p>
                <p className="text-lg font-black text-zinc-900 mt-0.5">{jugadorSeleccionado.reputacion} / 5.0</p>
                <span className="text-[9px] text-zinc-400">Promedio Bayesiano</span>
              </div>
              <div className="rounded-xl bg-zinc-50 p-3 border border-zinc-100">
                <p className="text-[10px] font-bold uppercase text-zinc-400 tracking-wider">Asistencia</p>
                <p className="text-lg font-black text-zinc-900 mt-0.5">{jugadorSeleccionado.tasaAsistencia || 95}%</p>
                <span className="text-[9px] text-zinc-400">Compromiso</span>
              </div>
              <div className="rounded-xl bg-zinc-50 p-3 border border-zinc-100">
                <p className="text-[10px] font-bold uppercase text-zinc-400 tracking-wider">Historial</p>
                <p className="text-lg font-black text-zinc-900 mt-0.5">{jugadorSeleccionado.partidosJugados || 0}</p>
                <span className="text-[9px] text-zinc-400">Partidos jugados</span>
              </div>
            </div>

            {/* SECCIÓN DE COMENTARIOS DE OTROS JUGADORES */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Comentarios y Valoraciones Recibidas ({comentariosPerfil.length})
              </h3>

              {cargandoComentarios ? (
                <p className="text-xs text-zinc-400 py-4 text-center">Cargando comentarios...</p>
              ) : comentariosPerfil.length > 0 ? (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {comentariosPerfil.map((c) => (
                    <div key={c.id_evaluacion} className="rounded-xl border border-zinc-100 bg-zinc-50/70 p-3 text-xs">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-amber-600">
                          ★ {c.estrellas}.0
                        </span>
                        <span className="text-[10px] text-zinc-400">
                          {c.fecha_creacion ? new Date(c.fecha_creacion).toLocaleDateString() : 'Reciente'}
                        </span>
                      </div>
                      <p className="text-zinc-700 italic">"{c.comentario}"</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/50 p-4 text-center">
                  <p className="text-xs text-zinc-400">Aún no tiene comentarios de compañeros de partido.</p>
                </div>
              )}
            </div>

            {/* Footer del Modal */}
            <div className="mt-6 pt-4 border-t border-zinc-100 flex justify-end gap-2">
              <button
                onClick={() => setJugadorSeleccionado(null)}
                className="rounded-xl border border-zinc-200 px-4 py-2 text-xs font-bold text-zinc-600 hover:bg-zinc-50"
              >
                Cerrar
              </button>
              <button
                onClick={() => {
                  handleInvitar(jugadorSeleccionado.id);
                  setJugadorSeleccionado(null);
                }}
                className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800"
              >
                Invitar al Partido
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
