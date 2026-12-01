import { Link } from 'react-router-dom'
import { cn, formatMontos } from '@/lib/utils'
import { resumenCobros } from '@/lib/proyectos'
import { TRAMOS, convertir, dinero, pendientes, type Tramo } from '@/lib/finanzas'
import { Cabecera } from './Panel'
import type { DatosFinanzas } from './datos'

/**
 * Cuentas por cobrar con antigüedad (el «A/R aging» de QuickBooks): cuánto
 * te deben y desde cuándo. Cuanto más vieja la deuda, más cuesta cobrarla.
 */

// Del gris (sin urgencia) al rojo (muy atrasado): una sola escala de alarma.
const COLOR_TRAMO: Record<Tramo, string> = {
  sin_fecha: '#cbd5e1', por_vencer: '#94a3b8', d30: '#fbbf24', d60: '#f59e0b', d90: '#ea580c', mas90: '#dc2626',
}

const fechaCorta = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })

export function PorCobrar({ d }: { d: DatosFinanzas }) {
  const lista = pendientes(d.proyectos, d.hoy)
  const porTramo = TRAMOS.map((t) => {
    const xs = lista.filter((x) => x.tramo === t.id)
    const m: Record<string, number> = {}
    for (const x of xs) m[x.moneda] = (m[x.moneda] ?? 0) + x.monto
    return { ...t, n: xs.length, valor: convertir(m, d.mon, d.tasa).valor }
  })
  const total = porTramo.reduce((s, t) => s + t.valor, 0)

  const proyectos = d.proyectos
    .map((p) => ({ p, r: resumenCobros(p, d.hoy) }))
    .filter(({ r }) => r.total > 0)
    .sort((a, b) => b.r.pendiente - a.r.pendiente || b.r.total - a.r.total)

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <Cabecera titulo="Antigüedad de lo que te deben" sub="Cuotas de proyectos sin cobrar, por días de retraso" />
          <p className="t-num text-2xl">{dinero(total, d.mon)}</p>
        </div>

        {total > 0 && (
          <div className="mt-4 flex h-3.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label="Reparto por antigüedad">
            {porTramo.filter((t) => t.valor > 0).map((t) => (
              <div key={t.id} title={`${t.label}: ${dinero(t.valor, d.mon)}`} className="h-full first:rounded-l-full last:rounded-r-full"
                style={{ width: `${(t.valor / total) * 100}%`, background: COLOR_TRAMO[t.id] }} />
            ))}
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {porTramo.map((t) => (
            <div key={t.id} className={cn('rounded-xl border border-border p-3', t.valor === 0 && 'opacity-50')}>
              <p className="flex items-center gap-1.5 text-xs text-muted">
                <span className="h-2 w-2 rounded-full" style={{ background: COLOR_TRAMO[t.id] }} />{t.label}
              </p>
              <p className="t-num mt-1 text-base">{dinero(t.valor, d.mon)}</p>
              <p className="text-[11px] text-muted">{t.n} cuota{t.n === 1 ? '' : 's'}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="card p-0">
        <div className="border-b border-border px-4 py-3"><p className="t-card">Cuotas pendientes</p></div>
        {lista.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">Nadie te debe nada. 🎉</p>
        ) : (
          <ul className="divide-y divide-border">
            {lista.map((x, i) => (
              <li key={`${x.proyectoId}-${i}`}>
                <Link to={`/proyectos/${x.proyectoId}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-surface-2/50">
                  <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: COLOR_TRAMO[x.tramo] }} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{x.proyecto}</p>
                    <p className="truncate text-xs text-muted">
                      {x.concepto} · {x.fechaPrevista ? `vence ${fechaCorta(x.fechaPrevista)}` : 'sin fecha'}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-medium tabular-nums">{formatMontos({ [x.moneda]: x.monto })}</p>
                    {x.diasVencido > 0
                      ? <p className="text-xs font-medium text-red-600 dark:text-red-400">{x.diasVencido} día{x.diasVencido === 1 ? '' : 's'} tarde</p>
                      : <p className="text-xs text-muted">{x.fechaPrevista ? 'a tiempo' : '—'}</p>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card">
        <Cabecera titulo="Cada proyecto" sub="Lo que vale, lo cobrado y lo que falta" />
        {proyectos.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No hay proyectos con precio.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {proyectos.map(({ p, r }) => (
              <li key={p.id}>
                <Link to={`/proyectos/${p.id}`} className="block rounded-xl border border-border p-3 transition hover:bg-surface-2/60">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="min-w-0 truncate text-sm font-medium">{p.nombre}</p>
                    <p className="shrink-0 text-xs text-muted">{formatMontos({ [p.moneda]: r.total })}</p>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                    <div className={cn('h-full rounded-full', r.porcentaje === 100 ? 'bg-emerald-500' : 'bg-primary-400')} style={{ width: `${r.porcentaje}%` }} />
                  </div>
                  <div className="mt-1.5 flex justify-between text-xs">
                    <span className="text-emerald-700 dark:text-emerald-400">Cobrado {formatMontos({ [p.moneda]: r.cobrado })} · {r.porcentaje} %</span>
                    {r.pendiente > 0
                      ? <span className={cn('font-medium', r.vencidos ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-400')}>
                          Falta {formatMontos({ [p.moneda]: r.pendiente })}{r.vencidos ? ' · vencido' : ''}
                        </span>
                      : <span className="text-muted">Pagado completo</span>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
