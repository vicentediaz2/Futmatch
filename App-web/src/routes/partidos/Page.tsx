import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { FormularioEvaluacion } from '../../components/FormularioEvaluacion';

interface CanchaInfo {
  id_cancha: number;
  nombre: string;
}

interface PartidoItem {
  id_partidos: number;
  fecha: string;
  hora: string;
  estado: string;
  nombre_partido: string;
  tipo_acceso: 'publico' | 'privado';
  es_publico: boolean;
  organizador_nombre: string;
  organizador_id?: number;
  precio_jugador: string;
  tipo_futbol: string;
  cupos_maximos: number;
  convocados_ids: number[];
  id_cancha: number;
  cancha?: CanchaInfo;
}

export function PartidosPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [activeTab, setActiveTab] = useState<'upcoming' | 'past'>('upcoming');
  const [filtroAcceso, setFiltroAcceso] = useState<'todos' | 'publicos' | 'privados'>('todos');
  const [partidos, setPartidos] = useState<PartidoItem[]>([]);
  const [cargando, setCargando] = useState(true);
  const [uniendoseId, setUniendoseId] = useState<number | null>(null);
  const [mensajeAlerta, setMensajeAlerta] = useState<string | null>(null);

  // Cargar partidos de Supabase
  const cargarPartidos = async () => {
    setCargando(true);
    try {
      const { data, error } = await supabase
        .from('partidos')
        .select(`
          id_partidos,
          fecha,
          hora,
          estado,
          nombre_partido,
          tipo_acceso,
          es_publico,
          organizador_nombre,
          organizador_id,
          precio_jugador,
          tipo_futbol,
          cupos_maximos,
          convocados_ids,
          id_cancha,
          cancha (
            id_cancha,
            nombre
          )
        `)
        .order('id_partidos', { ascending: false });

      if (error) throw error;

      const formateados: PartidoItem[] = (data || []).map((item: any) => ({
        id_partidos: item.id_partidos,
        fecha: item.fecha || '',
        hora: item.hora || '20:00',
        estado: item.estado || 'programado',
        nombre_partido: item.nombre_partido || 'Partido Fútbol 11',
        tipo_acceso: item.tipo_acceso || (item.es_publico ? 'publico' : 'privado'),
        es_publico: item.es_publico ?? (item.tipo_acceso === 'publico'),
        organizador_nombre: item.organizador_nombre || 'Organizador',
        organizador_id: item.organizador_id,
        precio_jugador: item.precio_jugador || '$4.000 /jugador',
        tipo_futbol: item.tipo_futbol || 'Fútbol 11',
        cupos_maximos: item.cupos_maximos || 22,
        convocados_ids: Array.isArray(item.convocados_ids) ? item.convocados_ids : [],
        id_cancha: item.id_cancha,
        cancha: item.cancha,
      }));

      setPartidos(formateados);
    } catch (err) {
      console.error('Error al cargar partidos de la base de datos:', err);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargarPartidos();
  }, []);

  // Formato chileno legible de fecha y hora
  const formatearFechaHora = (fechaStr: string, horaStr?: string) => {
    if (!fechaStr) return horaStr ? `${horaStr} hrs` : 'Por definir';
    try {
      const partes = fechaStr.split('-').map(Number);
      if (partes.length < 3) return `${fechaStr} ${horaStr || ''}`;

      const [anio, mes, dia] = partes;
      const fecha = new Date(anio, mes - 1, dia);

      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);

      const maniana = new Date(hoy);
      maniana.setDate(maniana.getDate() + 1);

      const fechaComp = new Date(anio, mes - 1, dia);
      fechaComp.setHours(0, 0, 0, 0);

      const horaTxt = horaStr ? ` • ${horaStr} hrs` : '';

      if (fechaComp.getTime() === hoy.getTime()) {
        return `Hoy${horaTxt}`;
      }
      if (fechaComp.getTime() === maniana.getTime()) {
        return `Mañana${horaTxt}`;
      }

      const diasSemana = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
      const meses = [
        'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
        'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
      ];

      return `${diasSemana[fecha.getDay()]} ${dia} de ${meses[mes - 1]}${horaTxt}`;
    } catch {
      return `${fechaStr} ${horaStr || ''}`;
    }
  };

  // Función para sumarse a un partido público abierto
  const handleUnirseAlPartido = async (partido: PartidoItem) => {
    setUniendoseId(partido.id_partidos);
    try {
      const cuposMax = partido.cupos_maximos || 22;
      const convocadosActuales = [...(partido.convocados_ids || [])];

      if (convocadosActuales.length >= cuposMax) {
        alert('Este partido ya completó el cupo máximo de 22 jugadores.');
        return;
      }

      // Obtener el ID del perfil actual
      let perfilIdParaUnirse = 28; // ID por defecto de usuario
      if (user) {
        const { data: perfil } = await supabase
          .from('perfil')
          .select('id_perfil')
          .eq('id_usuario', user.id)
          .single();
        if (perfil) {
          perfilIdParaUnirse = perfil.id_perfil;
        }
      }

      // Si ya está convocado
      if (convocadosActuales.includes(perfilIdParaUnirse)) {
        alert('Ya estás convocado en este partido.');
        return;
      }

      // Sumar al jugador a la lista de convocados
      const nuevosConvocados = [...convocadosActuales, perfilIdParaUnirse];

      const { error } = await supabase
        .from('partidos')
        .update({ convocados_ids: nuevosConvocados })
        .eq('id_partidos', partido.id_partidos);

      if (error) throw error;

      // Actualizar estado en memoria
      setPartidos((prev) =>
        prev.map((p) =>
          p.id_partidos === partido.id_partidos
            ? { ...p, convocados_ids: nuevosConvocados }
            : p
        )
      );

      setMensajeAlerta(
        `¡Te has unido exitosamente al partido "${partido.nombre_partido}"! Cupos ocupados: ${nuevosConvocados.length}/${cuposMax}.`
      );
    } catch (err: any) {
      console.error('Error al unirse al partido:', err);
      alert('Hubo un problema al inscribirse: ' + (err.message || 'Error de conexión'));
    } finally {
      setUniendoseId(null);
    }
  };

  // Filtrado de partidos
  const proximos = partidos.filter((p) => p.estado !== 'finalizado');
  const pasados = partidos.filter((p) => p.estado === 'finalizado');

  const proximosFiltrados = proximos.filter((p) => {
    if (filtroAcceso === 'publicos') return p.es_publico || p.tipo_acceso === 'publico';
    if (filtroAcceso === 'privados') return !p.es_publico || p.tipo_acceso === 'privado';
    return true;
  });

  return (
    <section className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Alerta de confirmación */}
      {mensajeAlerta && (
        <div className="flex items-center justify-between p-4 rounded-xl bg-zinc-950 text-white text-xs shadow-xs">
          <span>{mensajeAlerta}</span>
          <button
            onClick={() => setMensajeAlerta(null)}
            className="text-zinc-400 font-bold hover:text-white ml-3"
          >
            ✕
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-0.5">
          <h1 className="text-xl font-bold tracking-tight text-zinc-900">Partidos</h1>
          <p className="text-xs text-zinc-500">
            Explora convocatorias abiertas para unirte o crea tu propio encuentro
          </p>
        </div>
        <button
          onClick={() => navigate('/crear-partido')}
          className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-bold text-white uppercase tracking-wider hover:bg-zinc-800 transition-colors shadow-xs"
        >
          Crear Partido
        </button>
      </div>

      {/* Tabs principales */}
      <div className="flex border-b border-zinc-100">
        <button
          onClick={() => setActiveTab('upcoming')}
          className={`flex-1 pb-3 text-xs font-bold uppercase tracking-wider transition-all border-b-2 ${
            activeTab === 'upcoming'
              ? 'border-zinc-950 text-zinc-950'
              : 'border-transparent text-zinc-400 hover:text-zinc-600'
          }`}
        >
          Próximos ({proximos.length})
        </button>
        <button
          onClick={() => setActiveTab('past')}
          className={`flex-1 pb-3 text-xs font-bold uppercase tracking-wider transition-all border-b-2 ${
            activeTab === 'past'
              ? 'border-zinc-950 text-zinc-950'
              : 'border-transparent text-zinc-400 hover:text-zinc-600'
          }`}
        >
          Pasados ({pasados.length})
        </button>
      </div>

      {/* Subfiltros para Próximos */}
      {activeTab === 'upcoming' && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            onClick={() => setFiltroAcceso('todos')}
            className={`rounded-lg px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-all ${
              filtroAcceso === 'todos'
                ? 'bg-zinc-950 text-white'
                : 'border border-zinc-200 bg-white text-zinc-500 hover:bg-zinc-50'
            }`}
          >
            Todos ({proximos.length})
          </button>
          <button
            onClick={() => setFiltroAcceso('publicos')}
            className={`rounded-lg px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-all ${
              filtroAcceso === 'publicos'
                ? 'bg-emerald-800 text-white'
                : 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            }`}
          >
            Públicos (Abiertos) ({proximos.filter((p) => p.es_publico || p.tipo_acceso === 'publico').length})
          </button>
          <button
            onClick={() => setFiltroAcceso('privados')}
            className={`rounded-lg px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-all ${
              filtroAcceso === 'privados'
                ? 'bg-zinc-800 text-white'
                : 'border border-zinc-200 bg-white text-zinc-500 hover:bg-zinc-50'
            }`}
          >
            Privados (Solo Invitación) ({proximos.filter((p) => !p.es_publico || p.tipo_acceso === 'privado').length})
          </button>
        </div>
      )}

      {/* Lista de partidos */}
      {cargando ? (
        <div className="py-16 text-center">
          <p className="text-xs text-zinc-400 animate-pulse font-medium">
            Cargando partidos desde la base de datos...
          </p>
        </div>
      ) : activeTab === 'upcoming' ? (
        proximosFiltrados.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2">
            {proximosFiltrados.map((match) => {
              const cuposMax = match.cupos_maximos || 22;
              const convocadosNum = match.convocados_ids.length;
              const cuposLibres = Math.max(0, cuposMax - convocadosNum);
              const estaLleno = convocadosNum >= cuposMax;
              const esPublico = match.es_publico || match.tipo_acceso === 'publico';

              return (
                <div
                  key={match.id_partidos}
                  className="group relative rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs transition-all hover:border-zinc-300 hover:shadow-sm flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    {/* Header de la tarjeta */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {esPublico ? (
                          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-800">
                            Público • Abierto
                          </span>
                        ) : (
                          <span className="rounded-full bg-zinc-100 border border-zinc-200 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-zinc-600">
                            Privado • Solo Invitación
                          </span>
                        )}
                        <span className="text-[10px] text-zinc-400 font-medium">
                          ID #{match.id_partidos}
                        </span>
                      </div>
                      <span className="text-xs font-semibold text-zinc-900">
                        {match.precio_jugador}
                      </span>
                    </div>

                    {/* Información del Partido */}
                    <div>
                      <h3 className="text-base font-bold text-zinc-900 group-hover:text-zinc-950 tracking-tight">
                        {match.nombre_partido}
                      </h3>
                      <p className="text-xs font-medium text-zinc-600 mt-0.5">
                        {match.cancha?.nombre || 'Recinto por confirmar'}
                      </p>
                      <p className="text-xs text-zinc-500 mt-1 font-medium">
                        {formatearFechaHora(match.fecha, match.hora)}
                      </p>
                      <p className="text-[10px] text-zinc-400 mt-0.5">
                        {match.tipo_futbol} • Organizado por {match.organizador_nombre}
                      </p>
                    </div>

                    {/* Estado de convocatoria */}
                    <div className="rounded-xl bg-zinc-50 p-3 border border-zinc-100 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-600 font-medium">Convocatoria:</span>
                        <span className="font-bold text-zinc-900">
                          {convocadosNum} / {cuposMax} jugadores
                        </span>
                      </div>

                      {/* Barra de progreso */}
                      <div className="h-1.5 w-full rounded-full bg-zinc-200 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            estaLleno ? 'bg-zinc-950' : esPublico ? 'bg-emerald-600' : 'bg-zinc-600'
                          }`}
                          style={{ width: `${Math.min(100, (convocadosNum / cuposMax) * 100)}%` }}
                        />
                      </div>

                      <p className="text-[11px] text-zinc-500 font-medium">
                        {estaLleno ? (
                          <span className="text-zinc-900 font-bold">Cupo completo (22/22)</span>
                        ) : esPublico ? (
                          <span className="text-emerald-700 font-bold">
                            Quedan {cuposLibres} cupos libres para unirse
                          </span>
                        ) : (
                          <span>Convocatoria privada en curso ({convocadosNum} invitados)</span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Botones de acción */}
                  <div className="mt-5 pt-3 border-t border-zinc-100 flex items-center justify-between gap-2">
                    {esPublico && !estaLleno ? (
                      <button
                        onClick={() => handleUnirseAlPartido(match)}
                        disabled={uniendoseId === match.id_partidos}
                        className="rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-bold text-white transition-all hover:bg-emerald-900 active:scale-95 disabled:opacity-50 cursor-pointer shadow-xs"
                      >
                        {uniendoseId === match.id_partidos ? 'Uniéndose...' : 'Unirme al Partido'}
                      </button>
                    ) : (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        {estaLleno ? 'Convocatoria Llena' : 'Solo por Invitación'}
                      </span>
                    )}

                    <button
                      onClick={() => navigate(`/crear-partido?id=${match.id_partidos}`)}
                      className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-bold text-zinc-800 transition-all hover:bg-zinc-50 hover:border-zinc-300 active:scale-95 cursor-pointer shadow-xs"
                    >
                      Ver Convocatoria
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-16 text-center border border-dashed border-zinc-200 rounded-2xl p-8 bg-zinc-50/50">
            <h3 className="text-sm font-bold text-zinc-800">No hay partidos programados</h3>
            <p className="mt-1 text-xs text-zinc-500">
              Sé el primero en organizar un encuentro para tu comunidad.
            </p>
            <button
              onClick={() => navigate('/crear-partido')}
              className="mt-4 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-bold text-white uppercase tracking-wider hover:bg-zinc-800 transition-colors shadow-xs"
            >
              Crear Nuevo Partido
            </button>
          </div>
        )
      ) : pasados.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {pasados.map((match) => (
            <div
              key={match.id_partidos}
              className="rounded-2xl border border-zinc-200 bg-zinc-50/50 p-5 shadow-xs space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  {match.tipo_futbol} • Partido Concluido
                </span>
                <span className="text-[10px] font-medium text-zinc-400">
                  {formatearFechaHora(match.fecha, match.hora)}
                </span>
              </div>

              <div>
                <h3 className="text-sm font-bold text-zinc-800">{match.nombre_partido}</h3>
                <p className="text-xs text-zinc-500">{match.cancha?.nombre || 'Recinto no especificado'}</p>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-zinc-200/50 pt-2.5">
                <span className="text-xs font-semibold text-zinc-900">Estado: Finalizado</span>
                <span className="text-[10px] text-zinc-500 font-semibold">22/22 Participantes</span>
              </div>

              {/* Formulario de Evaluación Fair Play */}
              <div className="mt-4 pt-3 border-t border-zinc-200">
                <FormularioEvaluacion
                  idPartido={match.id_partidos}
                  idEvaluador={28}
                  idEvaluado={21}
                  nombreEvaluado="Jugador del Partido"
                />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="py-16 text-center border border-dashed border-zinc-200 rounded-2xl p-8 bg-zinc-50/50">
          <p className="text-xs text-zinc-400">No hay partidos anteriores en el registro histórico.</p>
        </div>
      )}
    </section>
  );
}