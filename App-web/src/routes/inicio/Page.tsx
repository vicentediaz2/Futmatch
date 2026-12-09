import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'

export function InicioPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [canchas, setCanchas] = useState<any[]>([])
  const [partidosCercanos, setPartidosCercanos] = useState<any[]>([])
  const [cargando, setCargando] = useState(true)
  const [errorTexto, setErrorTexto] = useState<string | null>(null)

  useEffect(() => {
    async function cargarDatosInicio() {
      try {
        const { data, error } = await supabase
          .from('cancha')
          .select('*')
          .limit(4)
        
        if (error) {
          console.error('Error cargando canchas:', error)
          setErrorTexto(error.message)
        } else if (data) {
          setCanchas(data)
        }

        // Cargar partidos reales programados
        const { data: partidosData } = await supabase
          .from('partidos')
          .select('id_partidos, nombre_partido, tipo_futbol, fecha, hora, convocados_ids, cupos_maximos, tipo_acceso, cancha(nombre)')
          .eq('estado', 'programado')
          .order('id_partidos', { ascending: false })
          .limit(3)

        if (partidosData) {
          setPartidosCercanos(partidosData)
        }
      } catch (err: any) {
        console.error('Excepción al cargar:', err)
        setErrorTexto(err.message || 'Error desconocido de red')
      } finally {
        setCargando(false)
      }
    }
    cargarDatosInicio()
  }, [])

  return (
    <section className="space-y-6">
      {/* Saludo */}
      <div className="flex flex-col gap-0.5">
        <h1 className="text-xl font-bold tracking-tight text-zinc-900">
          Hola, {user?.user_metadata?.alias || 'Jugador'}
        </h1>
        <p className="text-xs text-zinc-500">¿Listo para el partido de hoy?</p>
      </div>

      {/* Canchas cercanas */}
      <div>
        <h2 className="mb-3 text-xs font-bold tracking-wider uppercase text-zinc-400">
          Canchas cercanas a ti
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cargando ? (
            <p className="text-xs text-zinc-500 py-2">Cargando canchas cercanas...</p>
          ) : errorTexto ? (
            <div className="py-2 text-xs">
              <p className="text-red-500 font-bold mb-1">Hubo un error de conexión:</p>
              <p className="text-zinc-500">{errorTexto}</p>
            </div>
          ) : canchas.length > 0 ? (
            canchas.map((cancha) => (
              <div key={cancha.id_cancha || Math.random()} className="rounded-2xl bg-zinc-950 p-5 text-white shadow-sm transition-all hover:bg-zinc-900 sm:p-6">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                  <span className="text-[10px] font-bold tracking-wider uppercase text-zinc-400">
                    Cancha Cercana
                  </span>
                  <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                    Disponible
                  </span>
                </div>
                <div className="mt-4">
                  <h3 className="text-base font-bold tracking-tight">{cancha.nombre || 'Cancha sin nombre'}</h3>
                  <p className="mt-1 text-xs text-zinc-400">{cancha.descripción || 'Ubicación no disponible'}</p>
                </div>
                <div className="mt-6 flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    <span className="text-xs font-semibold text-white">-</span>
                    <span className="text-[10px] text-zinc-500">precio / hr</span>
                  </div>
                  <button className="rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-zinc-950 transition-transform active:scale-95">
                    Ver cancha
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div className="py-2 text-xs">
              <p className="text-orange-500 font-bold mb-1">Conexión exitosa, pero no hay canchas.</p>
              <p className="text-zinc-500">La tabla 'cancha' está vacía o los permisos RLS de Joan no dejan verlas.</p>
            </div>
          )}
        </div>
      </div>

      {/* Accesos rápidos */}
      <div>
        <h2 className="mb-3 text-xs font-bold tracking-wider uppercase text-zinc-400">
          Acciones rápidas
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button 
            onClick={() => navigate('/crear-partido')}
            className="flex flex-col items-start rounded-xl border border-zinc-200 bg-white p-4 text-left transition-all hover:bg-zinc-50 hover:border-zinc-300 active:scale-[0.98] shadow-xs cursor-pointer group"
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-sm font-bold text-zinc-900 group-hover:text-blue-600 transition-colors">Crear Partido</span>
              <span className="text-xs text-blue-600 font-bold">Nuevo →</span>
            </div>
            <span className="mt-1 text-[10px] text-zinc-500 leading-normal">
              Invita a 22 jugadores, genera equipos balanceados y controla el partido en vivo
            </span>
          </button>
          <button 
            onClick={() => navigate('/partidos')}
            className="flex flex-col items-start rounded-xl border border-zinc-200 bg-white p-4 text-left transition-all hover:bg-zinc-50 hover:border-zinc-300 active:scale-[0.98] cursor-pointer"
          >
            <span className="text-sm font-bold text-zinc-900">Unirse a uno</span>
            <span className="mt-1 text-[10px] text-zinc-500 leading-normal">Explora partidos activos que necesitan jugadores</span>
          </button>
        </div>
      </div>

      {/* Actividades sugeridas / Partidos reales */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-bold tracking-wider uppercase text-zinc-400">
            Partidos Programados
          </h2>
          <button
            onClick={() => navigate('/partidos')}
            className="text-[10px] font-bold uppercase tracking-wider text-zinc-900 underline underline-offset-4 hover:text-zinc-600"
          >
            Ver todos ({partidosCercanos.length})
          </button>
        </div>
        <div className="grid gap-x-8 divide-y divide-zinc-100 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
          {partidosCercanos.length > 0 ? (
            partidosCercanos.map((item) => {
              const max = item.cupos_maximos || 22;
              const count = item.convocados_ids?.length || 0;
              const cuposLibres = Math.max(0, max - count);
              const lleno = count >= max;

              return (
                <div
                  key={item.id_partidos}
                  onClick={() => navigate(`/crear-partido?id=${item.id_partidos}`)}
                  className="flex items-center justify-between py-3.5 first:pt-0 last:pb-0 cursor-pointer group hover:bg-zinc-50/50 px-2 rounded-lg transition-colors"
                >
                  <div>
                    <h4 className="text-xs font-bold text-zinc-900 group-hover:text-blue-600 transition-colors">
                      {item.nombre_partido}
                    </h4>
                    <p className="mt-0.5 text-[10px] text-zinc-400">
                      {item.cancha?.nombre || 'Recinto'} • {item.fecha} {item.hora}
                    </p>
                  </div>
                  <span
                    className={`text-[10px] font-bold ${
                      lleno ? 'text-zinc-400' : 'text-emerald-700'
                    }`}
                  >
                    {lleno ? 'Completo' : `${cuposLibres} libres`}
                  </span>
                </div>
              );
            })
          ) : (
            <p className="text-xs text-zinc-400 py-3">No hay partidos próximos activos en este momento.</p>
          )}
        </div>
      </div>
    </section>
  )
}
