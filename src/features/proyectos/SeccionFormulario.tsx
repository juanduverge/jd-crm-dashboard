import { useState } from 'react'
import toast from 'react-hot-toast'
import {
  Archive, Check, ChevronDown, Copy, Download, ExternalLink, FileText, Loader2, Lock, Mic, RefreshCw, Trash2, Undo2,
} from 'lucide-react'
import { Button, Skeleton } from '@/components/ui'
import { Modal } from '@/components/ui/Modal'
import { cn } from '@/lib/utils'
import type { Proyecto } from '@/types'
import {
  URL_FORMULARIO, useAccionFormulario, useFormulario,
  type ArchivoFormulario, type EstadoFormulario, type VozFormulario,
} from './useFormulario'

const ESTADO: Record<EstadoFormulario, { label: string; cls: string }> = {
  sin_datos: { label: 'Esperando datos del servidor', cls: 'badge-neutral' },
  sin_empezar: { label: 'No ha empezado', cls: 'badge-neutral' },
  llenando: { label: 'Llenándolo', cls: 'badge-warn' },
  enviado: { label: 'Enviado', cls: 'badge-ok' },
  cerrado: { label: 'Recopilación cerrada', cls: 'badge-ok' },
  archivado: { label: 'Archivado', cls: 'badge-neutral' },
}

const fecha = (iso?: string | null, conHora = true) =>
  iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleString('es-DO', { day: '2-digit', month: 'short', year: 'numeric', ...(conHora ? { hour: 'numeric', minute: '2-digit' } : {}) }) : '—'
const mb = (b: number) => `${(b / 1e6).toFixed(1)} MB`

/**
 * Pestaña «Formulario»: lo que el cliente respondió en su formulario propio,
 * leído en vivo del servidor de casa. Las fotos se ven aquí pero nunca se
 * copian al CRM; al cerrar, solo el resumen en texto se guarda en el proyecto.
 */
export function SeccionFormulario({ p, guardar }: { p: Proyecto; guardar: (patch: Partial<Proyecto>, ok: string) => Promise<void> }) {
  const { data: v, isLoading, error, refetch, isFetching } = useFormulario(p.id)
  const accion = useAccionFormulario(p.id)
  const [cerrando, setCerrando] = useState(false)
  const [abiertos, setAbiertos] = useState<Record<number, boolean>>({ 0: true })

  if (isLoading) return <div className="space-y-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>

  // Sin servidor (fuera de casa o apagado): al menos el resumen guardado
  if (error || !v) {
    return (
      <div className="space-y-4">
        <p className="rounded-xl border border-border bg-surface-2/60 p-4 text-sm text-muted">
          No se pudo leer el servidor de formularios ({error instanceof Error ? error.message : 'sin respuesta'}).
          {' '}<button className="underline" onClick={() => refetch()}>Reintentar</button>
        </p>
        {p.formularioResumen && <Resumen texto={p.formularioResumen} cerradoEn={p.formularioCerradoEn} />}
      </div>
    )
  }

  if (!v.existe) {
    return (
      <div className="space-y-4">
        {p.formularioResumen
          ? <Resumen texto={p.formularioResumen} cerradoEn={p.formularioCerradoEn} />
          : (
            <div className="rounded-xl border border-dashed border-border p-5 text-sm">
              <p className="font-medium">Este proyecto no tiene formulario todavía.</p>
              <p className="t-hint mt-1">Se crea desde la carpeta <code>JD Formularios</code> con este ID de proyecto:</p>
              <code className="mt-2 block break-all rounded-lg bg-surface-2 p-2 text-xs">
                node nuevo.mjs --nombre "{p.nombre}" --corto nombre --codigo CÓDIGO --proyecto {p.id}
              </code>
            </div>
          )}
      </div>
    )
  }

  const estado = ESTADO[v.estado ?? 'sin_datos']
  const archivado = v.estado === 'archivado'
  const cerrado = v.estado === 'cerrado' || archivado
  const descartes = new Set(v.descartes ?? [])
  const src = (id: string) => URL_FORMULARIO(p.id, `archivo/${id}`)
  const fechaArchivo = v.entrega ? new Date(new Date(`${v.entrega}T12:00:00`).getTime() + (v.diasArchivo ?? 30) * 864e5).toISOString() : null

  const copiar = async () => {
    if (!v.enlace) return
    await navigator.clipboard.writeText(v.enlace)
    toast.success('Enlace copiado: mándaselo al cliente por WhatsApp')
  }

  const cerrar = async () => {
    try {
      const r = await accion.mutateAsync({ ruta: 'cerrar' })
      await guardar({ formularioResumen: r.resumen, formularioCerradoEn: r.cerradoEn }, 'Recopilación cerrada: resumen guardado en el proyecto')
      setCerrando(false)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo cerrar')
    }
  }

  const descartar = (a: ArchivoFormulario) =>
    accion.mutate({ ruta: 'descartar', cuerpo: { id: a.id, descartado: !descartes.has(a.id) } }, {
      onError: (e) => toast.error(e instanceof Error ? e.message : 'No se pudo marcar'),
    })

  const Archivos = ({ lista }: { lista?: ArchivoFormulario[] }) => {
    if (!lista?.length) return null
    if (archivado) return <p className="t-hint mt-1">{lista.length} archivo(s) · en el .zip del archivo</p>
    return (
      <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
        {lista.map((a) => {
          const img = /^image\/(jpeg|png|webp|gif)/.test(a.tipo)
          const fuera = descartes.has(a.id)
          return (
            <figure key={a.id} className={cn('group relative aspect-square overflow-hidden rounded-lg border border-border bg-surface-2', fuera && 'opacity-40')}>
              {a.descargado
                ? img
                  ? <a href={src(a.id)} target="_blank" rel="noopener"><img src={src(a.id)} alt={a.nombre} loading="lazy" className="h-full w-full object-cover" /></a>
                  : <a href={src(a.id)} className="flex h-full flex-col items-center justify-center gap-1 p-2 text-center text-[11px] text-muted"><FileText className="h-5 w-5" /><span className="line-clamp-3 break-all">{a.nombre}</span></a>
                : <span className="flex h-full items-center justify-center text-[11px] text-muted">Descargando…</span>}
              {img && (
                <button
                  onClick={() => descartar(a)}
                  title={fuera ? 'Volver a usarla' : 'No se usa: se borra al archivar'}
                  className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white opacity-0 transition group-hover:opacity-100 focus:opacity-100"
                >
                  {fuera ? <Undo2 className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                </button>
              )}
              {fuera && <figcaption className="absolute inset-x-0 bottom-0 bg-black/70 py-0.5 text-center text-[10px] text-white">No se usa</figcaption>}
            </figure>
          )
        })}
      </div>
    )
  }

  const Voz = ({ voz }: { voz: VozFormulario | null }) => voz && (
    <div className="mt-2 rounded-lg border border-border bg-surface-2/60 p-2.5">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted"><Mic className="h-3.5 w-3.5" /> Nota de voz</p>
      {!archivado && <audio controls preload="none" src={src(voz.id)} className="mt-1.5 h-9 w-full" />}
      <p className="mt-1.5 whitespace-pre-line text-sm">{voz.texto ?? <i className="text-muted">Transcripción pendiente…</i>}</p>
    </div>
  )

  return (
    <div className="space-y-5">
      {/* Cabecera */}
      <div className="rounded-xl border border-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className={estado.cls}>{estado.label}</span>
            {v.estado === 'enviado' && <span className="text-xs text-muted">{fecha(v.enviadoEn)}</span>}
            {v.estado === 'llenando' && <span className="text-xs text-muted">último cambio {fecha(v.actualizado)}</span>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {!cerrado && <Button size="sm" variant="outline" onClick={copiar}><Copy className="h-3.5 w-3.5" /> Copiar enlace</Button>}
            {!cerrado && v.enlace && (
              <a className="btn h-8 border border-border px-3 text-xs hover:bg-surface-2" href={v.enlace} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-3.5 w-3.5" /> Abrir
              </a>
            )}
            {!archivado && (
              <Button size="sm" variant="ghost" onClick={() => accion.mutate({ ruta: 'sincronizar' })} disabled={accion.isPending || isFetching} title="Traer ahora lo último del cliente">
                <RefreshCw className={cn('h-3.5 w-3.5', (accion.isPending || isFetching) && 'animate-spin')} />
              </Button>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-end gap-3">
          <p className="t-num text-3xl leading-none">{v.avance ?? 0}%</p>
          <p className="pb-0.5 text-sm text-muted">{v.respondidas ?? 0} de {v.total ?? 0} preguntas · {v.archivos ?? 0} archivos</p>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div className={cn('h-full rounded-full', v.avance === 100 ? 'bg-emerald-500' : 'bg-primary-400')} style={{ width: `${v.avance ?? 0}%` }} />
        </div>
        {!!v.checklist?.length && (
          <p className="mt-3 text-xs text-muted"><Check className="mr-1 inline h-3.5 w-3.5 text-emerald-500" />Marcado como recibido en Recopilación: {v.checklist.join(' · ')}</p>
        )}

        <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">
          <a className="btn h-8 border border-border px-3 text-xs hover:bg-surface-2" href={URL_FORMULARIO(p.id, 'zip')} download>
            <Download className="h-3.5 w-3.5" /> Descargar todo (.zip)
          </a>
          {!cerrado && (
            <Button size="sm" variant="outline" onClick={() => setCerrando(true)}><Lock className="h-3.5 w-3.5" /> Cerrar recopilación</Button>
          )}
        </div>
        <p className="t-hint mt-2">
          {archivado && v.archivado
            ? <>Archivado el {fecha(v.archivado.archivadoEn, false)}: {v.archivado.guardados} archivos en un .zip ({mb(v.archivado.antes)} → {mb(v.archivado.despues)}), {v.archivado.borrados} borrados.</>
            : fechaArchivo
              ? <><Archive className="mr-1 inline h-3.5 w-3.5" />Proyecto entregado el {fecha(v.entrega, false)}: el {fecha(fechaArchivo, false)} se archiva solo (se borran las fotos marcadas «No se usa» y las notas de voz; lo demás se comprime en un .zip).</>
              : <>Los archivos se quedan en el servidor hasta {v.diasArchivo ?? 30} días después de pasar el proyecto a «Entregado». Pasa el ratón por una foto para marcarla «No se usa».</>}
        </p>
      </div>

      {p.formularioResumen && cerrado && <Resumen texto={p.formularioResumen} cerradoEn={p.formularioCerradoEn} plegado />}

      {/* Respuestas por paso */}
      {(v.pasos ?? []).map((paso, i) => {
        const hechas = paso.preguntas.filter((q) => q.respondida).length
        const abierto = abiertos[i]
        return (
          <section key={paso.titulo} className="rounded-xl border border-border">
            <button className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left" onClick={() => setAbiertos((a) => ({ ...a, [i]: !a[i] }))}>
              <span className="t-card">{i + 1}. {paso.titulo}</span>
              <span className="flex items-center gap-2 text-xs text-muted">
                {hechas}/{paso.preguntas.length}
                <ChevronDown className={cn('h-4 w-4 transition', abierto && 'rotate-180')} />
              </span>
            </button>
            {abierto && (
              <div className="divide-y divide-border border-t border-border">
                {paso.preguntas.map((q) => (
                  <div key={q.id} className="px-4 py-3">
                    <p className="text-xs font-medium text-muted">{q.etiqueta}</p>
                    {q.items
                      ? q.items.length
                        ? q.items.map((it) => (
                          <div key={it.titulo} className="mt-2 rounded-lg border border-border p-3">
                            <p className="text-sm font-semibold">{it.titulo}</p>
                            <dl className="mt-1 grid gap-x-4 gap-y-1 sm:grid-cols-2">
                              {it.campos.filter((c) => c.tipo !== 'archivos' && (c.texto || c.voz) && c.texto !== it.titulo).map((c) => (
                                <div key={c.etiqueta} className="text-sm"><dt className="inline text-muted">{c.etiqueta}: </dt><dd className="inline whitespace-pre-line">{c.texto}</dd><Voz voz={c.voz} /></div>
                              ))}
                            </dl>
                            {it.campos.filter((c) => c.tipo === 'archivos').map((c) => <Archivos key={c.etiqueta} lista={c.archivos} />)}
                          </div>
                        ))
                        : <p className="mt-0.5 text-sm italic text-muted">Ninguno</p>
                      : q.respondida
                        ? <p className="mt-0.5 whitespace-pre-line text-sm">{q.tipo === 'archivos' ? '' : q.texto}</p>
                        : <p className="mt-0.5 text-sm italic text-muted">Sin responder</p>}
                    <Voz voz={q.voz} />
                    <Archivos lista={q.archivos} />
                  </div>
                ))}
              </div>
            )}
          </section>
        )
      })}

      <Modal
        open={cerrando}
        onClose={() => setCerrando(false)}
        title="Cerrar recopilación"
        footer={(
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCerrando(false)} disabled={accion.isPending}>Cancelar</Button>
            <Button onClick={cerrar} disabled={accion.isPending}>
              {accion.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />} Cerrar
            </Button>
          </div>
        )}
      >
        <ul className="list-disc space-y-1.5 pl-5 text-sm">
          <li>El cliente ya no podrá cambiar nada (verá un mensaje de que se cerró).</li>
          <li>El resumen de todas sus respuestas se guarda en este proyecto.</li>
          <li>Se vacía la copia de Cloudflare. <b>Las fotos siguen en el servidor</b> y se archivan solas {v.diasArchivo ?? 30} días después de entregar el proyecto.</li>
        </ul>
      </Modal>
    </div>
  )
}

function Resumen({ texto, cerradoEn, plegado = false }: { texto: string; cerradoEn?: string; plegado?: boolean }) {
  const [ver, setVer] = useState(!plegado)
  return (
    <div className="rounded-xl border border-border p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="t-card">Resumen guardado {cerradoEn ? `· ${fecha(cerradoEn)}` : ''}</p>
        <div className="flex gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => { navigator.clipboard.writeText(texto); toast.success('Resumen copiado') }}><Copy className="h-3.5 w-3.5" /></Button>
          {plegado && <Button size="sm" variant="ghost" onClick={() => setVer(!ver)}>{ver ? 'Ocultar' : 'Ver'}</Button>}
        </div>
      </div>
      {ver && <pre className="mt-3 max-h-[480px] overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2/60 p-3 text-xs leading-relaxed">{texto}</pre>}
    </div>
  )
}
