import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { balancearEquipos, type JugadorMatchmaking } from '../../utils/matchmaking';

interface CanchaBD {
  id_cancha: number;
  nombre: string;
}

interface JugadorBD {
  id_perfil: number;
  nombre_usuario: string;
  alias?: string;
  posicion: string;
  nivel: number;
  reputacion_bayesiana: number;
  tasa_asistencia: number;
}

interface EquipoItem extends JugadorMatchmaking {
  posicion?: string;
  ratingGlobal?: number;
  tasa_asistencia?: number;
}

type FaseCreacion = 'convocatoria' | 'equipos' | 'en_vivo' | 'valoracion';

/** Calcula promedios y diferencia técnica a partir de ambos planteles. */
function normalizarMetricas(eqA: EquipoItem[], eqB: EquipoItem[], metricasBase: any = {}) {
  const calcProm = (eq: EquipoItem[]) => {
    if (!eq.length) return 0;
    const sum = eq.reduce((acc, j) => acc + (j.ratingGlobal ?? j.nivel_habilidad ?? 75), 0);
    return Number((sum / eq.length).toFixed(1));
  };
  const promA = metricasBase?.promedioHabilidadA ?? calcProm(eqA);
  const promB = metricasBase?.promedioHabilidadB ?? calcProm(eqB);
  const diff = metricasBase?.diferenciaEquilibrio ?? Number(Math.abs(promA - promB).toFixed(1));
  return {
    ...metricasBase,
    promedioHabilidadA: promA,
    promedioHabilidadB: promB,
    diferenciaEquilibrio: diff,
  };
}

export function CrearPartidoPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const urlPartidoId = searchParams.get('id');

  // Estados de flujo
  const [fase, setFase] = useState<FaseCreacion>('convocatoria');
  const [cargando, setCargando] = useState(true);
  const [todosJugadores, setTodosJugadores] = useState<JugadorBD[]>([]);
  const [invitados, setInvitados] = useState<JugadorBD[]>([]);

  // Configuración del Partido (Día, hora, cancha y visibilidad)
  const [nombrePartido, setNombrePartido] = useState('Pichanga Fútbol 11');
  const [fechaPartido, setFechaPartido] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  });
  const [horaPartido, setHoraPartido] = useState('20:00');
  const [canchas, setCanchas] = useState<CanchaBD[]>([]);
  const [canchaSeleccionada, setCanchaSeleccionada] = useState<number | null>(null);
  const [tipoAcceso, setTipoAcceso] = useState<'publico' | 'privado'>('publico');
  const [guardandoPartido, setGuardandoPartido] = useState(false);
  const [partidoGuardado, setPartidoGuardado] = useState(false);

  // Filtros de convocatoria
  const [busqueda, setBusqueda] = useState('');
  const [filtroPos, setFiltroPos] = useState('Todos');

  // Equipos generados
  const [equipoA, setEquipoA] = useState<EquipoItem[]>([]);
  const [equipoB, setEquipoB] = useState<EquipoItem[]>([]);
  const [metricasEquipos, setMetricasEquipos] = useState<any>(null);

  // Menú de opciones y expulsión
  const [menuAbiertoId, setMenuAbiertoId] = useState<number | null>(null);
  const [jugadorAExpulsar, setJugadorAExpulsar] = useState<EquipoItem | null>(null);
  const [expulsando, setExpulsando] = useState(false);
  const [mensajeAlerta, setMensajeAlerta] = useState<string | null>(null);

  // Modal para invitar suplente/reemplazo
  const [modalReemplazoAbierto, setModalReemplazoAbierto] = useState(false);
  const [busquedaReemplazo, setBusquedaReemplazo] = useState('');
  const [filtroPosReemplazo, setFiltroPosReemplazo] = useState('Todos');

  // Estado del Partido en Vivo
  const [partidoId, setPartidoId] = useState<number | null>(null);
  const [estadoPartido, setEstadoPartido] = useState<'en_juego' | 'pausado' | 'finalizado'>('en_juego');
  const [segundos, setSegundos] = useState(0);
  const [marcadorA, setMarcadorA] = useState(0);
  const [marcadorB, setMarcadorB] = useState(0);
  const timerRef = useRef<any>(null);

  // Valoración post-partido y comentarios
  const [calificaciones, setCalificaciones] = useState<{ [id_perfil: number]: number }>({});
  const [comentariosTexto, setComentariosTexto] = useState<{ [id_perfil: number]: string }>({});
  const [evaluados, setEvaluados] = useState<{ [id_perfil: number]: boolean }>({});
  const [filtroEquipoVal, setFiltroEquipoVal] = useState<'todos' | 'equipoA' | 'equipoB'>('todos');
  const [enviandoEvalId, setEnviandoEvalId] = useState<number | null>(null);

  // 1. Cargar jugadores reales de Supabase
  useEffect(() => {
    async function cargarBaseJugadores() {
      try {
        const { data, error } = await supabase
          .from('perfil')
          .select('id_perfil, nombre_usuario, posicion, nivel, metricas_jugador(reputacion_bayesiana, tasa_asistencia)')
          .order('id_perfil', { ascending: false });

        if (error) throw error;

        const mapeados: JugadorBD[] = (data || []).map((p: any) => {
          let pos = p.posicion || 'Delantero';
          if (pos === 'Mediocampista') pos = 'Medio';

          let rep = 5.0;
          let asist = 95.0;
          if (p.metricas_jugador) {
            if (Array.isArray(p.metricas_jugador) && p.metricas_jugador.length > 0) {
              rep = Number(p.metricas_jugador[0].reputacion_bayesiana) || 5.0;
              asist = Number(p.metricas_jugador[0].tasa_asistencia) || 95.0;
            } else if (typeof p.metricas_jugador === 'object') {
              rep = Number(p.metricas_jugador.reputacion_bayesiana) || 5.0;
              asist = Number(p.metricas_jugador.tasa_asistencia) || 95.0;
            }
          }

          return {
            id_perfil: p.id_perfil,
            nombre_usuario: p.nombre_usuario || 'Jugador Anónimo',
            alias: p.nombre_usuario || 'Jugador Anónimo',
            posicion: pos,
            nivel: Math.round(Number(p.nivel)) || 75,
            reputacion_bayesiana: Number(rep.toFixed(1)),
            tasa_asistencia: Number(asist.toFixed(1)),
          };
        });

        setTodosJugadores(mapeados);
      } catch (err) {
        console.error('Error cargando jugadores:', err);
      } finally {
        setCargando(false);
      }
    }

    cargarBaseJugadores();
  }, []);

  // 1.1 Cargar canchas desde Supabase
  useEffect(() => {
    async function cargarCanchas() {
      try {
        const { data, error } = await supabase
          .from('cancha')
          .select('id_cancha, nombre')
          .order('id_cancha');
        if (!error && data && data.length > 0) {
          setCanchas(data);
          setCanchaSeleccionada((prev) => prev || data[0].id_cancha);
        }
      } catch (err) {
        console.warn('Error cargando canchas:', err);
      }
    }
    cargarCanchas();
  }, []);

  // 1.2 Cargar partido desde URL (?id=...) si existe
  useEffect(() => {
    async function cargarPartidoUrl() {
      if (!urlPartidoId || todosJugadores.length === 0) return;
      try {
        const { data, error } = await supabase
          .from('partidos')
          .select('*')
          .eq('id_partidos', Number(urlPartidoId))
          .single();

        if (error || !data) return;

        setPartidoId(data.id_partidos);
        setPartidoGuardado(true);
        if (data.nombre_partido) setNombrePartido(data.nombre_partido);
        if (data.fecha) setFechaPartido(data.fecha);
        if (data.hora) setHoraPartido(data.hora);
        if (data.id_cancha) setCanchaSeleccionada(data.id_cancha);
        if (data.tipo_acceso) setTipoAcceso(data.tipo_acceso);

        // Si tiene lista de convocados guardada
        if (data.convocados_ids && Array.isArray(data.convocados_ids) && data.convocados_ids.length > 0) {
          const idSet = new Set(data.convocados_ids);
          const convocados = todosJugadores.filter((j) => idSet.has(j.id_perfil));
          if (convocados.length > 0) {
            setInvitados(convocados);
          }
        }

        // Si ya tiene equipos balanceados
        if (data.jugadores_a?.length && data.jugadores_b?.length) {
          setEquipoA(data.jugadores_a);
          setEquipoB(data.jugadores_b);
          setMetricasEquipos(normalizarMetricas(data.jugadores_a, data.jugadores_b));
          if (data.estado === 'programado') {
            setFase('equipos');
          }
        }

        // Estados en vivo o finalizado
        if (data.estado === 'en_juego' || data.estado === 'pausado') {
          setEstadoPartido(data.estado);
          setSegundos(data.tiempo_segundos || 0);
          setFase('en_vivo');
        } else if (data.estado === 'finalizado') {
          setEstadoPartido('finalizado');
          setFase('valoracion');
        }
      } catch (err) {
        console.warn('Error cargando partido desde URL:', err);
      }
    }

    cargarPartidoUrl();
  }, [urlPartidoId, todosJugadores]);

  // 1.3 Guardar o Publicar partido en Supabase
  const handleGuardarPartido = async () => {
    setGuardandoPartido(true);
    try {
      const payload = {
        nombre_partido: nombrePartido || 'Partido Fútbol 11',
        fecha: fechaPartido,
        hora: horaPartido,
        id_cancha: canchaSeleccionada,
        tipo_acceso: tipoAcceso,
        es_publico: tipoAcceso === 'publico',
        cupos_maximos: 22,
        convocados_ids: invitados.map((j) => j.id_perfil),
        jugadores_a: equipoA,
        jugadores_b: equipoB,
        estado: estadoPartido || 'programado',
        organizador_nombre: 'Tú',
        precio_jugador: '$4.000 /jugador',
        tipo_futbol: 'Fútbol 11',
      };

      if (partidoId) {
        const { error } = await supabase
          .from('partidos')
          .update(payload)
          .eq('id_partidos', partidoId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from('partidos')
          .insert(payload)
          .select()
          .single();
        if (error) throw error;
        if (data) {
          setPartidoId(data.id_partidos);
        }
      }

      setPartidoGuardado(true);
      const etiqueta = tipoAcceso === 'publico' ? 'Público (abierto a la comunidad)' : 'Privado (solo por invitación)';
      setMensajeAlerta(`¡Partido guardado con éxito como ${etiqueta}! Ahora aparece en la sección "Partidos" de otros usuarios.`);
    } catch (err: any) {
      console.error('Error guardando partido:', err);
      alert('Hubo un error al guardar el partido: ' + (err.message || 'Error de conexión'));
    } finally {
      setGuardandoPartido(false);
    }
  };

  // 2. Manejo de convocatoria
  const toggleInvitar = (jugador: JugadorBD) => {
    const yaEsta = invitados.some((j) => j.id_perfil === jugador.id_perfil);
    if (yaEsta) {
      setInvitados(invitados.filter((j) => j.id_perfil !== jugador.id_perfil));
    } else {
      if (invitados.length >= 22) {
        alert('Ya has alcanzado el cupo máximo de 22 jugadores (11 por equipo).');
        return;
      }
      setInvitados([...invitados, jugador]);
    }
  };

  const autoCompletar22 = () => {
    if (todosJugadores.length < 22) {
      setInvitados([...todosJugadores]);
      return;
    }
    setInvitados(todosJugadores.slice(0, 22));
  };

  const limpiarConvocados = () => {
    setInvitados([]);
  };

  // 3. Generar Equipos Balanceados
  const handleGenerarEquipos = async () => {
    if (invitados.length !== 22) {
      alert(`Debes convocar exactamente a 22 jugadores. Tienes ${invitados.length}/22.`);
      return;
    }

    setCargando(true);
    const listaFormateada: any[] = invitados.map((j) => ({
      id_perfil: j.id_perfil,
      alias: j.nombre_usuario,
      posicion: j.posicion,
      nivel_habilidad: j.nivel,
      reputacion_bayesiana: j.reputacion_bayesiana,
    }));

    try {
      const { data, error } = await supabase.functions.invoke('matchmaking', {
        body: { jugadores: listaFormateada },
      });

      if (!error && data?.equipoA && data?.equipoB) {
        setEquipoA(data.equipoA);
        setEquipoB(data.equipoB);
        setMetricasEquipos(normalizarMetricas(data.equipoA, data.equipoB, data.metricas));
      } else {
        throw new Error('Fallback local');
      }
    } catch {
      const res = balancearEquipos(listaFormateada);
      setEquipoA(res.equipoA);
      setEquipoB(res.equipoB);
      setMetricasEquipos(normalizarMetricas(res.equipoA, res.equipoB, res.metricas));
    } finally {
      setCargando(false);
      setFase('equipos');
    }
  };

  // 4. Expulsar a un jugador por faltar (Afecta directamente la BD)
  const ejecutarExpulsion = async () => {
    if (!jugadorAExpulsar) return;
    setExpulsando(true);

    try {
      const { data, error } = await supabase.rpc('penalizar_jugador_falta', {
        target_id_perfil: jugadorAExpulsar.id_perfil,
        partido_id: partidoId || null,
      });

      if (error) {
        console.warn('Error en RPC, aplicando penalización directa:', error);
        await supabase
          .from('metricas_jugador')
          .update({
            reputacion_bayesiana: Math.max(1.0, (jugadorAExpulsar.reputacion_bayesiana || 4.5) - 0.8),
            tasa_asistencia: Math.max(0.0, 75.0),
          })
          .eq('id_perfil', jugadorAExpulsar.id_perfil);
      }

      const nuevaRep = data?.nueva_reputacion ?? (jugadorAExpulsar.reputacion_bayesiana - 0.8).toFixed(1);
      const nuevaAsist = data?.nueva_asistencia ?? '80%';

      // Retirar de la lista de convocados y de los equipos
      const nuevosInvitados = invitados.filter((j) => j.id_perfil !== jugadorAExpulsar.id_perfil);
      const nuevoEqA = equipoA.filter((j) => j.id_perfil !== jugadorAExpulsar.id_perfil);
      const nuevoEqB = equipoB.filter((j) => j.id_perfil !== jugadorAExpulsar.id_perfil);
      setInvitados(nuevosInvitados);
      setEquipoA(nuevoEqA);
      setEquipoB(nuevoEqB);
      setMetricasEquipos(normalizarMetricas(nuevoEqA, nuevoEqB));

      // Actualizar en lista general
      setTodosJugadores((prev) =>
        prev.map((pj) =>
          pj.id_perfil === jugadorAExpulsar.id_perfil
            ? { ...pj, reputacion_bayesiana: Number(nuevaRep), tasa_asistencia: Number(nuevaAsist) }
            : pj
        )
      );

      setMensajeAlerta(
        `${jugadorAExpulsar.alias} fue sancionado por inasistencia (Fair Play: ${nuevaRep}, Asistencia: ${nuevaAsist}%). Se habilitó la opción para convocar un reemplazo.`
      );

      // Abrir de inmediato el modal de reemplazo para que el usuario pueda invitar a otra persona
      setModalReemplazoAbierto(true);
    } catch (err: any) {
      console.error('Error al penalizar jugador:', err);
      alert('Hubo un problema al procesar la sanción: ' + err.message);
    } finally {
      setExpulsando(false);
      setJugadorAExpulsar(null);
      setMenuAbiertoId(null);
    }
  };

  // 5. Convocar a otra persona como reemplazo y rebalancear equipos
  const handleConvocarReemplazo = (jugadorNuevo: JugadorBD) => {
    const nuevaListaConvocados = [...invitados, jugadorNuevo];
    setInvitados(nuevaListaConvocados);

    // Rebalancear automáticamente con los 22 jugadores
    const listaFormateada: any[] = nuevaListaConvocados.map((j) => ({
      id_perfil: j.id_perfil,
      alias: j.nombre_usuario,
      posicion: j.posicion,
      nivel_habilidad: j.nivel,
      reputacion_bayesiana: j.reputacion_bayesiana,
    }));

    const res = balancearEquipos(listaFormateada);
    setEquipoA(res.equipoA);
    setEquipoB(res.equipoB);
    setMetricasEquipos(normalizarMetricas(res.equipoA, res.equipoB, res.metricas));

    setModalReemplazoAbierto(false);
    setMensajeAlerta(`${jugadorNuevo.nombre_usuario} ha sido convocado en reemplazo. Equipos rebalanceados (11 vs 11).`);
  };

  // 6. Iniciar Partido en Vivo
  const handleIniciarPartido = async () => {
    setCargando(true);
    try {
      const payload = {
        nombre_partido: nombrePartido || 'Partido Oficial 11 vs 11',
        fecha: fechaPartido || new Date().toISOString().split('T')[0],
        hora: horaPartido || '20:00',
        id_cancha: canchaSeleccionada,
        tipo_acceso: tipoAcceso,
        es_publico: tipoAcceso === 'publico',
        cupos_maximos: 22,
        convocados_ids: invitados.map((j) => j.id_perfil),
        estado: 'en_juego',
        tiempo_segundos: 0,
        iniciado_at: new Date().toISOString(),
        jugadores_a: equipoA,
        jugadores_b: equipoB,
        organizador_nombre: 'Tú',
        precio_jugador: '$4.000 /jugador',
        tipo_futbol: 'Fútbol 11',
      };

      if (partidoId) {
        await supabase
          .from('partidos')
          .update(payload)
          .eq('id_partidos', partidoId);
      } else {
        const { data, error } = await supabase
          .from('partidos')
          .insert(payload)
          .select()
          .single();

        if (!error && data) {
          setPartidoId(data.id_partidos);
        }
      }
      setPartidoGuardado(true);
    } catch (err) {
      console.warn('Aviso: modo local de partido:', err);
    } finally {
      setCargando(false);
      setEstadoPartido('en_juego');
      setSegundos(0);
      setFase('en_vivo');
    }
  };

  // Timer local
  useEffect(() => {
    if (fase === 'en_vivo' && estadoPartido === 'en_juego') {
      timerRef.current = setInterval(() => {
        setSegundos((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [fase, estadoPartido]);

  // Sincronización multi-dispositivo vía Supabase
  useEffect(() => {
    if (!partidoId || fase !== 'en_vivo') return;

    const interval = setInterval(async () => {
      const { data } = await supabase
        .from('partidos')
        .select('estado, tiempo_segundos')
        .eq('id_partidos', partidoId)
        .single();

      if (data) {
        if (data.estado !== estadoPartido) {
          setEstadoPartido(data.estado);
          if (data.estado === 'finalizado') {
            setFase('valoracion');
          }
        }
        if (Math.abs((data.tiempo_segundos || 0) - segundos) > 3) {
          setSegundos(data.tiempo_segundos || 0);
        }
      }
    }, 2500);

    return () => clearInterval(interval);
  }, [partidoId, fase, estadoPartido, segundos]);

  const togglePausarReanudar = async () => {
    const nuevoEstado = estadoPartido === 'en_juego' ? 'pausado' : 'en_juego';
    setEstadoPartido(nuevoEstado);

    if (partidoId) {
      await supabase
        .from('partidos')
        .update({
          estado: nuevoEstado,
          tiempo_segundos: segundos,
          pausado_at: nuevoEstado === 'pausado' ? new Date().toISOString() : null,
        })
        .eq('id_partidos', partidoId);
    }
  };

  const pararYFinalizarPartido = async () => {
    setEstadoPartido('finalizado');
    if (partidoId) {
      await supabase
        .from('partidos')
        .update({
          estado: 'finalizado',
          tiempo_segundos: segundos,
        })
        .eq('id_partidos', partidoId);
    }
    setFase('valoracion');
  };

  // 7. Valoración de Jugadores y Comentarios Post-Partido
  const handleCalificar = async (jugadorId: number, estrellas: number) => {
    setCalificaciones((prev) => ({ ...prev, [jugadorId]: estrellas }));
    setEnviandoEvalId(jugadorId);

    const comentario = comentariosTexto[jugadorId] || '';

    try {
      await supabase.rpc('evaluar_jugador', {
        p_id_partido: partidoId || 1,
        p_id_evaluador: 28,
        p_id_evaluado: jugadorId,
        p_estrellas: estrellas,
        p_comentario: comentario,
      });

      setEvaluados((prev) => ({ ...prev, [jugadorId]: true }));
    } catch (err) {
      console.warn('Error al guardar evaluación:', err);
      setEvaluados((prev) => ({ ...prev, [jugadorId]: true }));
    } finally {
      setEnviandoEvalId(null);
    }
  };

  const formatTiempo = (totalSeg: number) => {
    const m = Math.floor(totalSeg / 60);
    const s = totalSeg % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Filtrado de convocatoria principal
  const jugadoresFiltrados = todosJugadores.filter((j) => {
    const textoBuscar = busqueda.toLowerCase().trim();
    const coincideTexto = !textoBuscar || (j.nombre_usuario || '').toLowerCase().includes(textoBuscar);

    const pos = (j.posicion || '').toLowerCase();
    const fPos = filtroPos.toLowerCase();
    const coincidePos =
      filtroPos === 'Todos' ||
      pos === fPos ||
      (filtroPos === 'Medio' && (pos === 'medio' || pos === 'mediocampista'));

    return coincidePos && coincideTexto;
  });

  // Lista de suplentes disponibles para reemplazo (jugadores que no están en el partido)
  const suplentesDisponibles = todosJugadores.filter(
    (j) => !invitados.some((inv) => inv.id_perfil === j.id_perfil)
  );

  const suplentesFiltrados = suplentesDisponibles.filter((j) => {
    const texto = busquedaReemplazo.toLowerCase().trim();
    const coincideTexto = !texto || (j.nombre_usuario || '').toLowerCase().includes(texto);
    const pos = (j.posicion || '').toLowerCase();
    const fPos = filtroPosReemplazo.toLowerCase();
    const coincidePos =
      filtroPosReemplazo === 'Todos' ||
      pos === fPos ||
      (filtroPosReemplazo === 'Medio' && (pos === 'medio' || pos === 'mediocampista'));
    return coincidePos && coincideTexto;
  });

  return (
    <section className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Alerta de sanción o confirmación */}
      {mensajeAlerta && (
        <div className="flex items-center justify-between p-4 rounded-xl bg-zinc-100 border border-zinc-200 text-zinc-900 text-xs shadow-xs">
          <span>{mensajeAlerta}</span>
          <button
            onClick={() => setMensajeAlerta(null)}
            className="text-zinc-500 font-bold hover:text-zinc-950 ml-3"
          >
            ✕
          </button>
        </div>
      )}

      {/* HEADER PRINCIPAL */}
      <div className="flex flex-col gap-2 border-b border-zinc-100 pb-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/inicio')}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              title="Volver"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <h1 className="text-xl font-bold tracking-tight text-zinc-900">Organizador de Partido</h1>
          </div>
          <span className="rounded-full bg-zinc-100 px-3 py-1 text-[11px] font-bold text-zinc-800 border border-zinc-200">
            Fútbol 11 vs 11
          </span>
        </div>

        {/* Indicador de fases */}
        <div className="grid grid-cols-4 gap-2 pt-2 text-center text-[10px] font-bold uppercase tracking-wider">
          <div
            onClick={() => setFase('convocatoria')}
            className={`py-2 rounded-lg transition-all cursor-pointer ${
              fase === 'convocatoria'
                ? 'bg-zinc-950 text-white shadow-xs'
                : 'bg-zinc-100 text-zinc-400'
            }`}
          >
            1. Convocatoria
          </div>
          <div
            onClick={() => invitados.length === 22 && setFase('equipos')}
            className={`py-2 rounded-lg transition-all ${
              fase === 'equipos'
                ? 'bg-zinc-950 text-white shadow-xs'
                : 'bg-zinc-100 text-zinc-400'
            }`}
          >
            2. Equipos ({invitados.length}/22)
          </div>
          <div
            className={`py-2 rounded-lg transition-all ${
              fase === 'en_vivo'
                ? 'bg-zinc-950 text-white shadow-xs'
                : 'bg-zinc-100 text-zinc-400'
            }`}
          >
            3. En Vivo
          </div>
          <div
            className={`py-2 rounded-lg transition-all ${
              fase === 'valoracion'
                ? 'bg-zinc-950 text-white shadow-xs'
                : 'bg-zinc-100 text-zinc-400'
            }`}
          >
            4. Valoración
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* FASE 1: CONVOCATORIA (22 JUGADORES)                            */}
      {/* ============================================================== */}
      {fase === 'convocatoria' && (
        <div className="space-y-5">
          {/* TARJETA DE PROGRAMACIÓN, CANCHA Y VISIBILIDAD */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-zinc-900 tracking-tight">
                  Programación y Visibilidad del Partido
                </h2>
                <p className="text-xs text-zinc-500">
                  Fija el día, la hora, el recinto deportivo y define si el encuentro será público o privado
                </p>
              </div>
              <div className="flex items-center gap-2">
                {partidoGuardado && partidoId && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    ID #{partidoId}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleGuardarPartido}
                  disabled={guardandoPartido}
                  className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-bold text-white transition-all hover:bg-zinc-800 disabled:opacity-50 shadow-xs cursor-pointer"
                >
                  {guardandoPartido ? 'Guardando...' : partidoGuardado ? 'Actualizar Partido' : 'Guardar y Publicar'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Nombre del partido */}
              <div className="space-y-1 sm:col-span-2 lg:col-span-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  Nombre del Encuentro
                </label>
                <input
                  type="text"
                  value={nombrePartido}
                  onChange={(e) => setNombrePartido(e.target.value)}
                  placeholder="Ej: Pichanga Nocturna de los Jueves"
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-950 focus:bg-white transition-all"
                />
              </div>

              {/* Día del partido */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  Día del Partido
                </label>
                <input
                  type="date"
                  value={fechaPartido}
                  min={new Date().toISOString().split('T')[0]}
                  onChange={(e) => setFechaPartido(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-950 focus:bg-white transition-all"
                />
              </div>

              {/* Hora */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  Hora del Partido
                </label>
                <input
                  type="time"
                  value={horaPartido}
                  onChange={(e) => setHoraPartido(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-950 focus:bg-white transition-all"
                />
              </div>

              {/* Recinto deportivo / Cancha */}
              <div className="space-y-1 sm:col-span-2 lg:col-span-3">
                <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  Recinto Deportivo / Cancha
                </label>
                <select
                  value={canchaSeleccionada || ''}
                  onChange={(e) => setCanchaSeleccionada(Number(e.target.value))}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-950 focus:bg-white transition-all"
                >
                  {canchas.length === 0 ? (
                    <option value="">Cargando canchas de la base de datos...</option>
                  ) : (
                    canchas.map((c) => (
                      <option key={c.id_cancha} value={c.id_cancha}>
                        {c.nombre}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            {/* SELECCIÓN DE VISIBILIDAD (PÚBLICO VS PRIVADO) */}
            <div className="space-y-1.5 pt-2 border-t border-zinc-100">
              <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Modalidad de Acceso (¿Quiénes pueden unirse?)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Opción Público */}
                <div
                  onClick={() => setTipoAcceso('publico')}
                  className={`cursor-pointer rounded-xl border p-3.5 transition-all ${
                    tipoAcceso === 'publico'
                      ? 'border-zinc-950 bg-zinc-950 text-white shadow-xs'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold tracking-tight">Público (Abierto a la comunidad)</span>
                    <span
                      className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                        tipoAcceso === 'publico'
                          ? 'bg-white text-zinc-950'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      Abierto
                    </span>
                  </div>
                  <p
                    className={`mt-1.5 text-[11px] leading-relaxed ${
                      tipoAcceso === 'publico' ? 'text-zinc-300' : 'text-zinc-500'
                    }`}
                  >
                    El partido aparece visible en la sección "Partidos" de otros usuarios. Cualquier persona puede sumarse a la convocatoria hasta llenar los 22 cupos.
                  </p>
                </div>

                {/* Opción Privado */}
                <div
                  onClick={() => setTipoAcceso('privado')}
                  className={`cursor-pointer rounded-xl border p-3.5 transition-all ${
                    tipoAcceso === 'privado'
                      ? 'border-zinc-950 bg-zinc-950 text-white shadow-xs'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold tracking-tight">Privado (Solo por invitación)</span>
                    <span
                      className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                        tipoAcceso === 'privado'
                          ? 'bg-white text-zinc-950'
                          : 'bg-zinc-100 text-zinc-600 border border-zinc-200'
                      }`}
                    >
                      Cerrado
                    </span>
                  </div>
                  <p
                    className={`mt-1.5 text-[11px] leading-relaxed ${
                      tipoAcceso === 'privado' ? 'text-zinc-300' : 'text-zinc-500'
                    }`}
                  >
                    El encuentro es cerrado y no admite inscripciones abiertas. Solo juegan las 22 personas seleccionadas manualmente en esta lista.
                  </p>
                </div>
              </div>
            </div>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Quórum Requerido
                </span>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span className="text-3xl font-black text-zinc-900">{invitados.length}</span>
                  <span className="text-sm font-semibold text-zinc-400">/ 22 Convocados</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={autoCompletar22}
                  className="rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-bold text-white transition-all hover:bg-zinc-800 active:scale-95"
                >
                  Auto-convocar 22
                </button>
                {invitados.length > 0 && (
                  <button
                    onClick={limpiarConvocados}
                    className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-bold text-zinc-600 transition-all hover:bg-zinc-50"
                  >
                    Vaciar lista
                  </button>
                )}
              </div>
            </div>

            {/* Barra de progreso */}
            <div className="mt-4">
              <div className="h-2 w-full rounded-full bg-zinc-100 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    invitados.length === 22 ? 'bg-zinc-950' : 'bg-blue-600'
                  }`}
                  style={{ width: `${Math.min(100, (invitados.length / 22) * 100)}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-zinc-500">
                {invitados.length === 22 ? (
                  <strong className="text-zinc-900 font-bold">
                    Convocatoria completa: 22 jugadores listos para balancear equipos.
                  </strong>
                ) : (
                  `Faltan ${22 - invitados.length} personas para completar los dos equipos de 11.`
                )}
              </p>
            </div>

            <div className="mt-5 pt-4 border-t border-zinc-100 flex justify-end">
              <button
                onClick={handleGenerarEquipos}
                disabled={invitados.length !== 22 || cargando}
                className="w-full sm:w-auto rounded-xl bg-zinc-950 px-6 py-3 text-xs font-bold text-white uppercase tracking-wider transition-all hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed shadow-xs"
              >
                {cargando ? 'Generando Equipos...' : 'Crear Equipos Balanceados (11 vs 11)'}
              </button>
            </div>
          </div>

          {/* Buscador y Filtros */}
          <div className="space-y-3">
            <div className="relative">
              <input
                type="text"
                placeholder="Buscar jugador por nombre..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="w-full rounded-xl border border-zinc-200 bg-white py-3 pr-4 pl-10 text-xs text-zinc-900 outline-none transition-all placeholder:text-zinc-400 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
              />
              <svg className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <circle cx="11" cy="11" r="8" strokeWidth="2" />
                <path d="m21 21-4.3-4.3" strokeWidth="2" />
              </svg>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
              {['Todos', 'Delantero', 'Medio', 'Defensa', 'Portero'].map((pos) => (
                <button
                  key={pos}
                  onClick={() => setFiltroPos(pos)}
                  className={`whitespace-nowrap rounded-lg px-4 py-2 text-[10px] font-bold uppercase tracking-wider transition-all ${
                    filtroPos === pos
                      ? 'bg-zinc-950 text-white'
                      : 'border border-zinc-200 bg-white text-zinc-500 hover:bg-zinc-50'
                  }`}
                >
                  {pos}
                </button>
              ))}
            </div>
          </div>

          {/* Lista de Jugadores Disponibles */}
          <div className="grid gap-3 sm:grid-cols-2">
            {cargando ? (
              <p className="text-center py-10 text-xs text-zinc-400 col-span-full">Cargando base de datos...</p>
            ) : (
              jugadoresFiltrados.map((j) => {
                const convocado = invitados.some((inv) => inv.id_perfil === j.id_perfil);
                return (
                  <div
                    key={j.id_perfil}
                    className={`flex items-center justify-between rounded-xl border p-3.5 transition-all ${
                      convocado
                        ? 'border-zinc-900 bg-zinc-50'
                        : 'border-zinc-200 bg-white hover:border-zinc-300'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 font-bold text-zinc-700">
                        {j.nombre_usuario.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-zinc-900">{j.nombre_usuario}</h4>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-zinc-500">
                          <span className="font-semibold text-blue-700 bg-blue-50 px-1 rounded border border-blue-100">
                            {j.posicion}
                          </span>
                          <span>•</span>
                          <span className="font-semibold text-zinc-700">Fair Play {j.reputacion_bayesiana}</span>
                          <span>•</span>
                          <span className="font-semibold text-zinc-500">OVR {j.nivel}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => toggleInvitar(j)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                        convocado
                          ? 'bg-zinc-950 text-white hover:bg-red-700'
                          : 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50'
                      }`}
                    >
                      {convocado ? 'Convocado' : 'Invitar'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* FASE 2: EQUIPOS BALANCEADOS (CON POSICIONES Y REEMPLAZO)       */}
      {/* ============================================================== */}
      {fase === 'equipos' && (
        <div className="space-y-6">
          {/* Banner de alerta si falta un jugador tras expulsión */}
          {invitados.length < 22 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
              <div>
                <p className="font-bold">Convocatoria incompleta ({invitados.length} de 22 jugadores)</p>
                <p className="text-[11px] text-amber-700 mt-0.5">
                  Falta {22 - invitados.length} persona para restablecer los 2 equipos de 11 e iniciar el partido.
                </p>
              </div>
              <button
                onClick={() => setModalReemplazoAbierto(true)}
                className="rounded-lg bg-zinc-950 text-white px-4 py-2 font-bold text-xs hover:bg-zinc-800 transition-colors shrink-0"
              >
                + Invitar Jugador de Reemplazo
              </button>
            </div>
          )}

          {/* Métricas del Algoritmo */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Algoritmo Greedy + Reputación Bayesiana
                </span>
                <h3 className="text-base font-bold text-zinc-900">Equipos 11 vs 11 Balanceados</h3>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setModalReemplazoAbierto(true)}
                  className="text-xs font-bold text-blue-600 hover:underline"
                >
                  + Suplente
                </button>
                <button
                  onClick={() => setFase('convocatoria')}
                  className="text-xs text-zinc-700 font-bold hover:underline"
                >
                  ← Modificar Convocatoria
                </button>
              </div>
            </div>

            {metricasEquipos && (
              <div className="grid grid-cols-3 gap-4 pt-4 text-center">
                <div className="p-2.5 rounded-xl bg-zinc-50">
                  <span className="text-[10px] font-medium text-zinc-500">OVR Equipo Local</span>
                  <p className="text-base font-black text-zinc-900">{metricasEquipos.promedioHabilidadA}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-zinc-100 border border-zinc-200">
                  <span className="text-[10px] font-bold text-zinc-600">Diferencia Técnica</span>
                  <p className="text-base font-black text-zinc-900">{metricasEquipos.diferenciaEquilibrio} pts</p>
                </div>
                <div className="p-2.5 rounded-xl bg-zinc-50">
                  <span className="text-[10px] font-medium text-zinc-500">OVR Equipo Visita</span>
                  <p className="text-base font-black text-zinc-900">{metricasEquipos.promedioHabilidadB}</p>
                </div>
              </div>
            )}
          </div>

          {/* Listado de Equipos con Posiciones y Casilla de Reemplazo */}
          <div className="grid gap-6 md:grid-cols-2">
            {/* EQUIPO A */}
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                  <h3 className="text-sm font-bold text-zinc-900">Equipo 1 (Local)</h3>
                </div>
                <span className="text-xs font-bold text-zinc-500">{equipoA.length} / 11 Jugadores</span>
              </div>

              <div className="divide-y divide-zinc-100 mt-2">
                {equipoA.map((j, idx) => (
                  <div key={j.id_perfil} className="relative flex items-center justify-between py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-mono font-bold text-zinc-400 w-4">{idx + 1}</span>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-bold text-zinc-900">{j.alias}</p>
                          <span className="rounded bg-blue-50 text-blue-700 px-1.5 py-0.5 font-bold text-[9px] border border-blue-100">
                            {j.posicion || 'Delantero'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 mt-0.5">
                          <span>Fair Play {j.reputacion_bayesiana}</span>
                          <span>•</span>
                          <span>OVR {j.nivel_habilidad}</span>
                        </div>
                      </div>
                    </div>

                    {/* BOTÓN DE 3 PUNTITOS (...) */}
                    <div className="relative">
                      <button
                        onClick={() => setMenuAbiertoId(menuAbiertoId === Number(j.id_perfil) ? null : Number(j.id_perfil))}
                        className="rounded-lg px-2 py-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 font-bold"
                        title="Opciones"
                      >
                        •••
                      </button>

                      {menuAbiertoId === Number(j.id_perfil) && (
                        <div className="absolute right-0 top-8 z-30 w-52 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg">
                          <button
                            onClick={() => {
                              setJugadorAExpulsar(j);
                              setMenuAbiertoId(null);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-bold text-red-600 hover:bg-red-50"
                          >
                            Expulsar por inasistencia
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {/* Ranura vacante si falta alguien en Equipo A */}
                {equipoA.length < 11 && (
                  <div
                    onClick={() => setModalReemplazoAbierto(true)}
                    className="py-3 mt-2 flex items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 hover:bg-zinc-100 hover:border-zinc-950 cursor-pointer text-xs font-bold text-zinc-600 transition-all"
                  >
                    + Invitar Jugador de Reemplazo (Vacante 11)
                  </div>
                )}
              </div>
            </div>

            {/* EQUIPO B */}
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-zinc-800" />
                  <h3 className="text-sm font-bold text-zinc-900">Equipo 2 (Visita)</h3>
                </div>
                <span className="text-xs font-bold text-zinc-500">{equipoB.length} / 11 Jugadores</span>
              </div>

              <div className="divide-y divide-zinc-100 mt-2">
                {equipoB.map((j, idx) => (
                  <div key={j.id_perfil} className="relative flex items-center justify-between py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-mono font-bold text-zinc-400 w-4">{idx + 1}</span>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-bold text-zinc-900">{j.alias}</p>
                          <span className="rounded bg-blue-50 text-blue-700 px-1.5 py-0.5 font-bold text-[9px] border border-blue-100">
                            {j.posicion || 'Delantero'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 mt-0.5">
                          <span>Fair Play {j.reputacion_bayesiana}</span>
                          <span>•</span>
                          <span>OVR {j.nivel_habilidad}</span>
                        </div>
                      </div>
                    </div>

                    {/* BOTÓN DE 3 PUNTITOS (...) */}
                    <div className="relative">
                      <button
                        onClick={() => setMenuAbiertoId(menuAbiertoId === Number(j.id_perfil) ? null : Number(j.id_perfil))}
                        className="rounded-lg px-2 py-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 font-bold"
                        title="Opciones"
                      >
                        •••
                      </button>

                      {menuAbiertoId === Number(j.id_perfil) && (
                        <div className="absolute right-0 top-8 z-30 w-52 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg">
                          <button
                            onClick={() => {
                              setJugadorAExpulsar(j);
                              setMenuAbiertoId(null);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-bold text-red-600 hover:bg-red-50"
                          >
                            Expulsar por inasistencia
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {/* Ranura vacante si falta alguien en Equipo B */}
                {equipoB.length < 11 && (
                  <div
                    onClick={() => setModalReemplazoAbierto(true)}
                    className="py-3 mt-2 flex items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 hover:bg-zinc-100 hover:border-zinc-950 cursor-pointer text-xs font-bold text-zinc-600 transition-all"
                  >
                    + Invitar Jugador de Reemplazo (Vacante 11)
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Iniciar Partido */}
          <div className="flex justify-end pt-2">
            <button
              onClick={handleIniciarPartido}
              disabled={equipoA.length !== 11 || equipoB.length !== 11 || cargando}
              className="w-full sm:w-auto rounded-xl bg-zinc-950 px-8 py-3.5 text-xs font-bold text-white uppercase tracking-wider transition-all hover:bg-zinc-800 active:scale-95 shadow-xs disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Iniciar Partido Oficial
            </button>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* FASE 3: PARTIDO EN VIVO                                        */}
      {/* ============================================================== */}
      {fase === 'en_vivo' && (
        <div className="space-y-6">
          <div className="rounded-3xl bg-zinc-950 text-white p-8 shadow-xl text-center relative overflow-hidden">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
              <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                Encuentro Oficial 11 vs 11
              </span>
              <div className="flex items-center gap-2">
                <span
                  className={`inline-block w-2.5 h-2.5 rounded-full ${
                    estadoPartido === 'en_juego' ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                  {estadoPartido === 'en_juego' ? 'En Juego' : 'Pausado'}
                </span>
              </div>
            </div>

            {/* Marcador */}
            <div className="py-8 flex items-center justify-center gap-8 sm:gap-16">
              <div className="flex flex-col items-center">
                <span className="text-xs font-bold uppercase text-zinc-400 mb-1">Equipo 1</span>
                <span className="text-4xl sm:text-6xl font-black">{marcadorA}</span>
                <div className="flex gap-1 mt-2">
                  <button
                    onClick={() => setMarcadorA((m) => Math.max(0, m - 1))}
                    className="w-7 h-7 rounded bg-zinc-800 text-xs font-bold hover:bg-zinc-700"
                  >
                    -
                  </button>
                  <button
                    onClick={() => setMarcadorA((m) => m + 1)}
                    className="w-7 h-7 rounded bg-zinc-800 text-xs font-bold hover:bg-zinc-700"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="flex flex-col items-center">
                <span className="text-5xl sm:text-7xl font-mono font-black text-white tracking-wider">
                  {formatTiempo(segundos)}
                </span>
                <span className="text-[10px] uppercase tracking-widest text-zinc-500 mt-2">
                  Tiempo Transcurrido
                </span>
              </div>

              <div className="flex flex-col items-center">
                <span className="text-xs font-bold uppercase text-zinc-400 mb-1">Equipo 2</span>
                <span className="text-4xl sm:text-6xl font-black">{marcadorB}</span>
                <div className="flex gap-1 mt-2">
                  <button
                    onClick={() => setMarcadorB((m) => Math.max(0, m - 1))}
                    className="w-7 h-7 rounded bg-zinc-800 text-xs font-bold hover:bg-zinc-700"
                  >
                    -
                  </button>
                  <button
                    onClick={() => setMarcadorB((m) => m + 1)}
                    className="w-7 h-7 rounded bg-zinc-800 text-xs font-bold hover:bg-zinc-700"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* Controles del Partido */}
            <div className="pt-6 border-t border-zinc-800 flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={togglePausarReanudar}
                className={`rounded-xl px-6 py-3 text-xs font-bold uppercase tracking-wider transition-all active:scale-95 ${
                  estadoPartido === 'en_juego'
                    ? 'bg-zinc-800 text-white hover:bg-zinc-700'
                    : 'bg-white text-zinc-950 hover:bg-zinc-200'
                }`}
              >
                {estadoPartido === 'en_juego' ? 'Pausar Partido' : 'Reanudar Partido'}
              </button>

              <button
                onClick={pararYFinalizarPartido}
                className="rounded-xl bg-red-600 px-6 py-3 text-xs font-bold uppercase tracking-wider text-white transition-all hover:bg-red-700 active:scale-95"
              >
                Parar y Finalizar Partido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* FASE 4: VALORACIÓN POST-PARTIDO CON COMENTARIOS                 */}
      {/* ============================================================== */}
      {fase === 'valoracion' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 pb-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Encuentro Concluido
                </span>
                <h2 className="text-lg font-bold text-zinc-900">Evaluación y Comentarios</h2>
                <p className="text-xs text-zinc-500">
                  Califica a los jugadores y deja un comentario que se publicará en sus perfiles.
                </p>
              </div>
              <button
                onClick={() => navigate('/inicio')}
                className="rounded-xl bg-zinc-950 px-4 py-2.5 text-xs font-bold text-white uppercase tracking-wider hover:bg-zinc-800"
              >
                Concluir y Volver
              </button>
            </div>

            {/* Filtro de Equipos */}
            <div className="flex gap-2 pt-4">
              <button
                onClick={() => setFiltroEquipoVal('todos')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  filtroEquipoVal === 'todos' ? 'bg-zinc-950 text-white' : 'bg-zinc-100 text-zinc-600'
                }`}
              >
                Todos (22)
              </button>
              <button
                onClick={() => setFiltroEquipoVal('equipoA')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  filtroEquipoVal === 'equipoA' ? 'bg-zinc-950 text-white' : 'bg-zinc-100 text-zinc-600'
                }`}
              >
                Equipo 1 ({equipoA.length})
              </button>
              <button
                onClick={() => setFiltroEquipoVal('equipoB')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  filtroEquipoVal === 'equipoB' ? 'bg-zinc-950 text-white' : 'bg-zinc-100 text-zinc-600'
                }`}
              >
                Equipo 2 ({equipoB.length})
              </button>
            </div>

            {/* Lista de Calificación con Campo de Comentarios */}
            <div className="grid gap-4 pt-4 sm:grid-cols-2">
              {[
                ...(filtroEquipoVal === 'equipoB' ? [] : equipoA.map((j) => ({ ...j, equipoNombre: 'Equipo 1' }))),
                ...(filtroEquipoVal === 'equipoA' ? [] : equipoB.map((j) => ({ ...j, equipoNombre: 'Equipo 2' }))),
              ].map((j) => {
                const yaEvaluado = evaluados[Number(j.id_perfil)];
                const rating = calificaciones[Number(j.id_perfil)] || 0;
                const comentarioActual = comentariosTexto[Number(j.id_perfil)] || '';

                return (
                  <div
                    key={j.id_perfil}
                    className={`rounded-xl border p-4 transition-all ${
                      yaEvaluado ? 'border-zinc-300 bg-zinc-50/70' : 'border-zinc-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-100 font-bold text-zinc-700 text-xs">
                          {j.alias.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <h4 className="text-xs font-bold text-zinc-900">{j.alias}</h4>
                            <span className="text-[9px] bg-blue-50 text-blue-700 px-1 rounded border border-blue-100 font-semibold">
                              {j.posicion || 'Delantero'}
                            </span>
                          </div>
                          <span className="text-[10px] text-zinc-400">{j.equipoNombre}</span>
                        </div>
                      </div>

                      {yaEvaluado ? (
                        <span className="rounded-full bg-zinc-950 px-2.5 py-0.5 text-[10px] font-bold text-white">
                          Guardado en Perfil
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-zinc-400">Pendiente</span>
                      )}
                    </div>

                    {/* Estrellas 1 a 5 */}
                    <div className="mt-3 flex items-center justify-between border-t border-zinc-100 pt-2.5">
                      <div className="flex gap-1 text-xl">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            onClick={() => setCalificaciones((prev) => ({ ...prev, [Number(j.id_perfil)]: star }))}
                            className={`transition-colors ${
                              rating >= star ? 'text-amber-500' : 'text-zinc-200 hover:text-amber-300'
                            }`}
                          >
                            ★
                          </button>
                        ))}
                      </div>

                      <span className="text-xs font-bold text-zinc-700">
                        {rating > 0 ? `${rating}.0 estrellas` : 'Puntaje'}
                      </span>
                    </div>

                    {/* CAMPO DE COMENTARIO */}
                    <div className="mt-3 space-y-2">
                      <input
                        type="text"
                        placeholder="Escribe un comentario sobre su desempeño..."
                        value={comentarioActual}
                        disabled={yaEvaluado}
                        onChange={(e) =>
                          setComentariosTexto({
                            ...comentariosTexto,
                            [Number(j.id_perfil)]: e.target.value,
                          })
                        }
                        className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 outline-none focus:border-zinc-950 focus:bg-white disabled:opacity-60"
                      />

                      <button
                        onClick={() => handleCalificar(Number(j.id_perfil), rating || 5)}
                        disabled={yaEvaluado || enviandoEvalId === Number(j.id_perfil)}
                        className="w-full rounded-lg bg-zinc-950 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                      >
                        {yaEvaluado ? 'Valoración enviada' : 'Guardar Valoración y Comentario'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL DE CONFIRMACIÓN: EXPULSIÓN                               */}
      {/* ============================================================== */}
      {jugadorAExpulsar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-zinc-900">¿Expulsar por inasistencia al partido?</h3>

            <p className="mt-3 text-xs text-zinc-600 leading-relaxed">
              Vas a expulsar a <strong className="text-zinc-900">{jugadorAExpulsar.alias}</strong> por no
              presentarse a la convocatoria.
            </p>

            <div className="mt-3 p-3 rounded-xl bg-zinc-50 border border-zinc-200 text-[11px] text-zinc-800 space-y-1">
              <p className="font-bold">Penalización en la base de datos:</p>
              <ul className="list-disc pl-4 space-y-0.5 text-zinc-600">
                <li>Reducción de 0.8 puntos en Reputación Bayesiana.</li>
                <li>Disminución de 10% en Tasa de Asistencia.</li>
                <li>Pérdida de racha positiva.</li>
                <li>Podrás invitar a otro jugador inmediatamente como reemplazo.</li>
              </ul>
            </div>

            <div className="mt-6 flex gap-2 justify-end">
              <button
                onClick={() => setJugadorAExpulsar(null)}
                disabled={expulsando}
                className="rounded-xl border border-zinc-200 px-4 py-2 text-xs font-bold text-zinc-600 hover:bg-zinc-50"
              >
                Cancelar
              </button>
              <button
                onClick={ejecutarExpulsion}
                disabled={expulsando}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 transition-colors"
              >
                {expulsando ? 'Penalizando...' : 'Confirmar Expulsión'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: INVITAR JUGADOR DE REEMPLAZO                            */}
      {/* ============================================================== */}
      {modalReemplazoAbierto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between border-b border-zinc-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-zinc-900">Invitar Jugador de Reemplazo</h3>
                <p className="text-xs text-zinc-500">
                  Selecciona a un sustituto disponible para completar los 22 jugadores ({suplentesDisponibles.length} disponibles)
                </p>
              </div>
              <button
                onClick={() => setModalReemplazoAbierto(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              >
                ✕
              </button>
            </div>

            {/* Buscador y filtro por posición */}
            <div className="pt-3 pb-2 space-y-2">
              <input
                type="text"
                placeholder="Buscar suplente por nombre..."
                value={busquedaReemplazo}
                onChange={(e) => setBusquedaReemplazo(e.target.value)}
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 p-2.5 text-xs outline-none focus:border-zinc-950 focus:bg-white"
              />
              <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                {['Todos', 'Delantero', 'Medio', 'Defensa', 'Portero'].map((pos) => (
                  <button
                    key={pos}
                    onClick={() => setFiltroPosReemplazo(pos)}
                    className={`rounded-lg px-3 py-1 text-[10px] font-bold uppercase transition-colors ${
                      filtroPosReemplazo === pos ? 'bg-zinc-950 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                    }`}
                  >
                    {pos}
                  </button>
                ))}
              </div>
            </div>

            {/* Lista de Suplentes Disponibles */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 pt-2 max-h-72">
              {suplentesFiltrados.length > 0 ? (
                suplentesFiltrados.map((suplente) => (
                  <div
                    key={suplente.id_perfil}
                    className="flex items-center justify-between p-3 rounded-xl border border-zinc-100 bg-white hover:border-zinc-300 shadow-2xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-full bg-zinc-100 font-bold text-xs flex items-center justify-center text-zinc-700">
                        {suplente.nombre_usuario.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-zinc-900">{suplente.nombre_usuario}</h4>
                        <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 mt-0.5">
                          <span className="font-semibold text-blue-700 bg-blue-50 px-1 rounded border border-blue-100">
                            {suplente.posicion}
                          </span>
                          <span>•</span>
                          <span>Fair Play {suplente.reputacion_bayesiana}</span>
                          <span>•</span>
                          <span>OVR {suplente.nivel}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleConvocarReemplazo(suplente)}
                      className="rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 transition-colors"
                    >
                      + Convocar
                    </button>
                  </div>
                ))
              ) : (
                <p className="text-center py-8 text-xs text-zinc-400">No se encontraron suplentes disponibles.</p>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-zinc-100 flex justify-end">
              <button
                onClick={() => setModalReemplazoAbierto(false)}
                className="rounded-xl border border-zinc-200 px-4 py-2 text-xs font-bold text-zinc-600 hover:bg-zinc-50"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
