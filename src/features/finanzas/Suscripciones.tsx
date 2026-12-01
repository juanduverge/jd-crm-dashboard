import { useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { PauseCircle, PlayCircle, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui'
import { cn, formatMontos } from '@/lib/utils'
import { convertir, costeMensual, dinero, etiquetaCategoria } from '@/lib/finanzas'
import { finanzasService } from '@/services/finanzasService'
import type { DatosFinanzas } from './datos'

const fechaCorta = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })

/** Las suscripciones se apuntan solas como gasto el día que se cobran. */
export function Suscripciones({ d, onNueva }: { d: DatosFinanzas; onNueva: () => void }) {
  const qc = useQueryClient()
  const refrescar = () => qc.invalidateQueries({ queryKey: ['fin-subs'] })
  const pausar = useMutation({
    mutationFn: ({ id, activa }: { id: string; activa: boolean }) => finanzasService.pausarSuscripcion(id, activa),
    onSuccess: refrescar,
    onError: (e) => toast.error(e instanceof Error ? e.message : 'No se pudo cambiar'),
  })
  const borrar = useMutation({
    mutationFn: finanzasService.borrarSuscripcion,
    onSuccess: () => { refrescar(); toast.success('Suscripción quitada') },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'No se pudo quitar'),
  })

  const mes = convertir(costeMensual(d.subs), d.mon, d.tasa).valor
  const activas = d.subs.filter((s) => s.activa).length

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <div className="card p-4"><p className="t-eyebrow">Al mes</p><p className="t-num mt-2 text-xl">{dinero(mes, d.mon)}</p></div>
        <div className="card p-4"><p className="t-eyebrow">Al año</p><p className="t-num mt-2 text-xl">{dinero(mes * 12, d.mon)}</p></div>
        <div className="card p-4"><p className="t-eyebrow">Activas</p><p className="t-num mt-2 text-xl">{activas}</p></div>
      </div>

      <div className="card p-0">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div>
            <p className="t-card">Suscripciones</p>
            <p className="text-xs text-muted">Se apuntan solas como gasto el día del cobro</p>
          </div>
          <Button size="sm" variant="outline" onClick={onNueva}><Plus className="h-4 w-4" /> Añadir</Button>
        </div>
        {d.subs.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">Aún no hay suscripciones. Añade Webflow, Hostinger, Claude… y dejarás de apuntarlas a mano.</p>
        ) : (
          <ul className="divide-y divide-border">
            {d.subs.map((s) => (
              <li key={s.id} className={cn('flex items-center gap-3 px-4 py-3', !s.activa && 'opacity-50')}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-sm font-semibold uppercase text-muted">
                  {s.nombre.slice(0, 2)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{s.nombre}</p>
                  <p className="truncate text-xs text-muted">
                    {etiquetaCategoria(s.categoria)} · {s.periodicidad === 'anual' ? 'cada año' : 'cada mes'} · {s.activa ? `próximo ${fechaCorta(s.proximaFecha)}` : 'en pausa'}
                  </p>
                </div>
                <span className="shrink-0 text-sm font-medium tabular-nums">{formatMontos({ [s.moneda]: s.monto })}</span>
                <button onClick={() => pausar.mutate({ id: s.id, activa: !s.activa })} className="p-2 text-muted hover:text-fg" title={s.activa ? 'Pausar' : 'Reanudar'}>
                  {s.activa ? <PauseCircle className="h-4 w-4" /> : <PlayCircle className="h-4 w-4" />}
                </button>
                <button onClick={() => { if (window.confirm(`¿Quitar «${s.nombre}»? Los gastos ya apuntados se quedan.`)) borrar.mutate(s.id) }}
                  className="p-2 text-muted hover:text-red-500" aria-label="Quitar">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
