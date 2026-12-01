import { cn } from '@/lib/utils'
import { dinero, estadoResultados, variacion, type LineaER, type MonedaInforme } from '@/lib/finanzas'
import type { DatosFinanzas } from './datos'

/**
 * Estado de resultados (Profit & Loss): el informe que pide cualquier
 * contador. Ingresos menos gastos, línea a línea, contra el periodo anterior.
 */
export function EstadoResultados({ d }: { d: DatosFinanzas }) {
  const er = estadoResultados(d.movs, d.per, d.perAnt, d.mon, d.tasa)
  const margen = (l: LineaER, campo: 'actual' | 'anterior') =>
    er.totalIngresos[campo] ? `${Math.round((l[campo] / er.totalIngresos[campo]) * 100)} %` : '—'

  return (
    <div className="card p-0">
      <div className="border-b border-border px-4 py-4 text-center sm:px-6">
        <p className="t-eyebrow">JD Developer</p>
        <p className="mt-1 text-lg font-semibold">Estado de resultados</p>
        <p className="text-sm text-muted"><span className="capitalize">{d.per.titulo}</span> · en {d.mon === 'USD' ? 'dólares' : 'pesos'}</p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="t-eyebrow px-4 py-2.5 text-left sm:px-6">Concepto</th>
              <th className="t-eyebrow px-4 py-2.5 text-right capitalize">{d.per.titulo}</th>
              <th className="t-eyebrow px-4 py-2.5 text-right capitalize">{d.perAnt.titulo}</th>
              <th className="t-eyebrow px-4 py-2.5 text-right sm:pr-6">Cambio</th>
            </tr>
          </thead>
          <tbody>
            <Seccion titulo="Ingresos" />
            {er.ingresos.length === 0 && <FilaVacia texto="Sin ingresos" />}
            {er.ingresos.map((l) => <Fila key={l.id} l={l} mon={d.mon} sube="bien" />)}
            <Fila l={er.totalIngresos} mon={d.mon} sube="bien" total />

            <Seccion titulo="Gastos" />
            {er.gastos.length === 0 && <FilaVacia texto="Sin gastos" />}
            {er.gastos.map((l) => <Fila key={l.id} l={l} mon={d.mon} sube="mal" />)}
            <Fila l={er.totalGastos} mon={d.mon} sube="mal" total />

            <tr className="border-t-2 border-fg/70 bg-surface-2/50">
              <td className="px-4 py-3 font-bold sm:px-6">{er.neto.actual < 0 ? 'Pérdida neta' : 'Ganancia neta'}</td>
              <td className={cn('px-4 py-3 text-right font-bold tabular-nums', er.neto.actual < 0 && 'text-red-600 dark:text-red-400')}>{dinero(er.neto.actual, d.mon)}</td>
              <td className="px-4 py-3 text-right tabular-nums text-muted">{dinero(er.neto.anterior, d.mon)}</td>
              <td className="px-4 py-3 text-right sm:pr-6"><Cambio ahora={er.neto.actual} antes={er.neto.anterior} sube="bien" /></td>
            </tr>
            <tr>
              <td className="px-4 py-2 text-muted sm:px-6">Margen neto</td>
              <td className="px-4 py-2 text-right tabular-nums">{margen(er.neto, 'actual')}</td>
              <td className="px-4 py-2 text-right tabular-nums text-muted">{margen(er.neto, 'anterior')}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      <p className="border-t border-border px-4 py-3 text-xs text-muted sm:px-6">
        Base de caja: cuenta lo cobrado y lo pagado en su fecha, no lo facturado. Sirve para organizarte y para pasárselo al contador; no es una declaración.
      </p>
    </div>
  )
}

function Seccion({ titulo }: { titulo: string }) {
  return (
    <tr>
      <td colSpan={4} className="px-4 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-muted sm:px-6">{titulo}</td>
    </tr>
  )
}

function FilaVacia({ texto }: { texto: string }) {
  return <tr><td colSpan={4} className="px-4 py-1.5 pl-8 text-muted sm:pl-10">{texto}</td></tr>
}

function Fila({ l, mon, sube, total }: { l: LineaER; mon: MonedaInforme; sube: 'bien' | 'mal'; total?: boolean }) {
  return (
    <tr className={cn(total ? 'border-t border-border font-semibold' : 'hover:bg-surface-2/40')}>
      <td className={cn('px-4 py-1.5 sm:px-6', !total && 'pl-8 sm:pl-10')}>{l.label}</td>
      <td className="px-4 py-1.5 text-right tabular-nums">{dinero(l.actual, mon)}</td>
      <td className="px-4 py-1.5 text-right tabular-nums text-muted">{dinero(l.anterior, mon)}</td>
      <td className="px-4 py-1.5 text-right sm:pr-6"><Cambio ahora={l.actual} antes={l.anterior} sube={sube} /></td>
    </tr>
  )
}

function Cambio({ ahora, antes, sube }: { ahora: number; antes: number; sube: 'bien' | 'mal' }) {
  const v = variacion(ahora, antes)
  if (v === null) return <span className="text-muted">—</span>
  const r = Math.round(v)
  if (r === 0) return <span className="text-muted">0 %</span>
  const bueno = (r > 0) === (sube === 'bien')
  return (
    <span className={cn('tabular-nums text-xs font-semibold', bueno ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400')}>
      {r > 0 ? '▲' : '▼'} {Math.abs(r) > 999 ? '+999' : Math.abs(r)} %
    </span>
  )
}
