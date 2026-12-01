import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Download, ExternalLink, FileText, Link2, Loader2, Paperclip, Plus, Trash2, X } from 'lucide-react'
import { Button, Input, Skeleton } from '@/components/ui'
import { today } from '@/lib/followUps'
import { formatCurrency } from '@/lib/utils'
import { propuestasService, type Propuesta } from '@/services/propuestasService'

/**
 * Las propuestas enviadas a un lead (0079): el archivo (PDF, el HTML del
 * diseño, una imagen…) y/o el enlace a la página de la propuesta.
 *
 * Se usa en la ficha del lead y en el proyecto, con el mismo lead_id: lo que
 * se sube antes de cerrar sigue ahí después de ganar.
 */

const conHttp = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`)

function pesoLegible(b?: number) {
  if (!b) return ''
  return b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`
}

const fechaCorta = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })

export function PropuestasLead({ leadId, moneda = 'USD' }: { leadId: string; moneda?: string }) {
  const qc = useQueryClient()
  const clave = ['propuestas', leadId]
  const { data: propuestas = [], isLoading } = useQuery({
    queryKey: clave,
    queryFn: () => propuestasService.list(leadId),
  })
  const [abierto, setAbierto] = useState(false)

  const eliminar = useMutation({
    mutationFn: propuestasService.eliminar,
    onSuccess: () => { qc.invalidateQueries({ queryKey: clave }); toast.success('Propuesta quitada') },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'No se pudo quitar'),
  })

  // La ventana se abre en el mismo clic y luego se le pone la dirección: si se
  // abre después del await, el móvil la bloquea como ventana emergente.
  const abrirArchivo = async (p: Propuesta, descargar: boolean) => {
    if (!p.archivoPath) return
    const ventana = descargar ? null : window.open('', '_blank')
    try {
      const url = await propuestasService.enlaceArchivo(p.archivoPath, descargar ? p.archivoNombre ?? 'propuesta' : undefined)
      if (ventana) ventana.location.href = url
      else window.location.href = url
    } catch (e) {
      ventana?.close()
      toast.error(e instanceof Error ? e.message : 'No se pudo abrir el archivo')
    }
  }

  if (isLoading) return <Skeleton className="h-20 w-full" />

  return (
    <div className="space-y-2">
      {propuestas.length === 0 && !abierto && (
        <p className="text-sm text-muted">Aún no hay propuestas guardadas.</p>
      )}

      {propuestas.map((p) => (
        <div key={p.id} className="rounded-xl border border-border p-3">
          <div className="flex items-start gap-2">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-primary-500" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium" title={p.titulo}>{p.titulo}</p>
              <p className="text-xs text-muted">
                Enviada el {fechaCorta(p.enviadaEn)}
                {p.monto !== undefined && <> · {formatCurrency(p.monto, moneda)}</>}
              </p>
              {p.notas && <p className="mt-1 whitespace-pre-line text-xs text-muted">{p.notas}</p>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {p.archivoPath && (
                  <>
                    <Button size="sm" variant="outline" onClick={() => abrirArchivo(p, false)} title={p.archivoNombre}>
                      <Paperclip className="h-3.5 w-3.5" /> Ver archivo
                      {p.archivoBytes ? <span className="text-muted">({pesoLegible(p.archivoBytes)})</span> : null}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => abrirArchivo(p, true)} title="Descargar">
                      <Download className="h-3.5 w-3.5" />
                    </Button>
                  </>
                )}
                {p.url && (
                  <a
                    href={conHttp(p.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium hover:bg-surface-2"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Abrir página
                  </a>
                )}
              </div>
            </div>
            <button
              onClick={() => { if (window.confirm(`¿Quitar «${p.titulo}»?`)) eliminar.mutate(p.id) }}
              className="shrink-0 rounded-md p-2 text-muted hover:bg-surface-2 hover:text-red-500"
              title="Quitar propuesta"
              aria-label="Quitar propuesta"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ))}

      {abierto ? (
        <NuevaPropuesta
          leadId={leadId}
          numero={propuestas.length + 1}
          onCerrar={() => setAbierto(false)}
          onGuardada={() => { setAbierto(false); qc.invalidateQueries({ queryKey: clave }) }}
        />
      ) : (
        <Button size="sm" variant="outline" onClick={() => setAbierto(true)}>
          <Plus className="h-4 w-4" /> Añadir propuesta
        </Button>
      )}
    </div>
  )
}

function NuevaPropuesta({ leadId, numero, onCerrar, onGuardada }: {
  leadId: string; numero: number; onCerrar: () => void; onGuardada: () => void
}) {
  const [titulo, setTitulo] = useState(numero === 1 ? 'Propuesta' : `Propuesta ${numero}`)
  const [archivo, setArchivo] = useState<File | null>(null)
  const [url, setUrl] = useState('')
  const [fecha, setFecha] = useState(today())
  const [monto, setMonto] = useState('')
  const [notas, setNotas] = useState('')
  const [guardando, setGuardando] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const guardar = async () => {
    if (!archivo && !url.trim()) {
      toast.error('Sube el archivo o pega el enlace de la propuesta')
      return
    }
    setGuardando(true)
    try {
      await propuestasService.crear({
        leadId,
        titulo: titulo.trim() || 'Propuesta',
        url,
        archivo,
        enviadaEn: fecha,
        monto: monto.trim() ? Number(monto.replace(',', '.')) : undefined,
        notas,
      })
      toast.success('Propuesta guardada')
      onGuardada()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo guardar')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-primary-300/60 bg-surface-2/40 p-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">Nueva propuesta</p>
        <button onClick={onCerrar} className="rounded-md p-1.5 text-muted hover:bg-surface-2" aria-label="Cerrar">
          <X className="h-4 w-4" />
        </button>
      </div>

      <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Título" aria-label="Título" />

      <input
        ref={input}
        type="file"
        className="hidden"
        accept=".pdf,.html,.htm,.doc,.docx,.ppt,.pptx,.key,.png,.jpg,.jpeg,.webp,.zip"
        onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
      />
      {archivo ? (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm">
          <Paperclip className="h-4 w-4 shrink-0 text-muted" />
          <span className="min-w-0 flex-1 truncate">{archivo.name}</span>
          <span className="shrink-0 text-xs text-muted">{pesoLegible(archivo.size)}</span>
          <button onClick={() => { setArchivo(null); if (input.current) input.current.value = '' }} className="p-1 text-muted" aria-label="Quitar archivo">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <Button size="sm" variant="outline" className="w-full" onClick={() => input.current?.click()}>
          <Paperclip className="h-4 w-4" /> Subir archivo (PDF, diseño, imagen…)
        </Button>
      )}

      <div className="flex items-center gap-2">
        <Link2 className="h-4 w-4 shrink-0 text-muted" />
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Enlace a la página de la propuesta (opcional)" inputMode="url" />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-muted">
          Enviada el
          <Input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="mt-1" />
        </label>
        <label className="text-xs text-muted">
          Monto (opcional)
          <Input value={monto} onChange={(e) => setMonto(e.target.value)} inputMode="decimal" placeholder="0" className="mt-1" />
        </label>
      </div>

      <Input value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Nota (opcional)" />

      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCerrar} disabled={guardando}>Cancelar</Button>
        <Button size="sm" onClick={guardar} disabled={guardando}>
          {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Guardar
        </Button>
      </div>
    </div>
  )
}
