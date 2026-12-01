import { useMemo } from 'react'
import {
  Area, AreaChart, Bar, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { ArrowDownRight, ArrowUpRight, CalendarClock, Minus } from 'lucide-react'
import { BrandTooltip, axisTick, gridProps } from '@/components/charts/chartTheme'
import { cn, formatMontos } from '@/lib/utils'
import {
  columnasGrafica, convertir, cobradoUltimos30, dinero, donutGastos, pendientes, serie, totales, variacion,
  type MonedaInforme, type PuntoSerie,
} from '@/lib/finanzas'
import { nombreAnterior, type DatosFinanzas } from './datos'

/**
 * El panel de inicio, al estilo de QuickBooks: arriba las cifras con su
 * comparación, y debajo una tarjeta por pregunta (¿gano o pierdo?, ¿en qué se
 * va?, ¿quién me debe?, ¿cuánto llevo juntado?).
 */

export const VERDE = '#16a34a'
export const CORAL = '#ff7448'
export const VIOLETA = '#6248ff'

export function Panel({ d, onVer }: { d: DatosFinanzas; onVer: (tab: 'Movimientos' | 'Por cobrar' | 'Estado de resultados' | 'Suscripciones') => void }) {
  const { movs, per, perAnt, mon, tasa, hoy, vista } = d
  const t = totales(movs, per, mon, tasa)
  const ta = totales(movs, perAnt, mon, tasa)
  const puntos = useMemo(() => serie(movs, columnasGrafica(vista, per), mon, tasa, hoy), [movs, vista, per, mon, tasa, hoy])

  const deudas = pendientes(d.proyectos, hoy)
  const porCobrar = convertir(sumaPor(deudas), mon, tasa).valor
  const vencido = convertir(sumaPor(deudas.filter((x) => x.diasVencido > 0)), mon, tasa).valor

  const ant = nombreAnterior(vista)

  return (
    <div className="space-y-4">
      {/* Cifras principales */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Ingresos" valor={t.ingresos} antes={ta.ingresos} mon={mon} ant={ant} sube="bien" serie={puntos.map((p) => p.ingresos)} color={VERDE} />
        <Kpi label="Gastos" valor={t.gastos} antes={ta.gastos} mon={mon} ant={ant} sube="mal" serie={puntos.map((p) => p.gastos)} color={CORAL} />
        <Kpi label="Ganancia neta" valor={t.neto} antes={ta.neto} mon={mon} ant={ant} sube="bien" serie={puntos.map((p) => p.neto)} color={VIOLETA} />
        <div className="card flex flex-col justify-between p-4">
          <p className="t-eyebrow">Por cobrar</p>
          <p className="t-num mt-2 text-2xl leading-none">{dinero(porCobrar, mon)}</p>
          <p className={cn('mt-2 text-xs', vencido > 0 ? 'font-medium text-amber-700 dark:text-amber-400' : 'text-muted')}>
            {vencido > 0 ? `${dinero(vencido, mon)} ya vencido` : 'Nada vencido'}
          </p>
          <button onClick={() => onVer('Por cobrar')} className="mt-2 self-start text-xs font-medium text-primary-600 hover:underline">Ver quién debe →</button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Ingresos y gastos */}
        <div className="card lg:col-span-2">
          <Cabecera titulo="Ingresos y gastos" sub={vista === 'mes' ? 'Últimos 12 meses' : vista === 'anio' ? `Mes a mes de ${per.titulo}` : 'Año a año'} />
          <Leyenda items={[['Ingresos', VERDE, 'bar'], ['Gastos', CORAL, 'bar'], ['Ganancia', VIOLETA, 'line']]} />
          <GraficaFlujo puntos={puntos} mon={mon} />
        </div>

        {/* Ganancias y pérdidas */}
        <div className="card">
          <Cabecera titulo="Ganancias y pérdidas" sub={per.titulo} capitalizar />
          <p className="mt-3 text-xs text-muted">{t.neto < 0 ? 'Pérdida neta' : 'Ganancia neta'}</p>
          <p className={cn('t-num text-3xl', t.neto < 0 && 'text-red-600 dark:text-red-400')}>{dinero(t.neto, mon)}</p>
          <Delta ahora={t.neto} antes={ta.neto} sube="bien" ant={ant} />
          <div className="mt-5 space-y-4">
            <BarraPL label="Ingresos" valor={t.ingresos} max={Math.max(t.ingresos, t.gastos)} color={VERDE} mon={mon} />
            <BarraPL label="Gastos" valor={t.gastos} max={Math.max(t.ingresos, t.gastos)} color={CORAL} mon={mon} />
          </div>
          <div className="mt-5 flex items-center justify-between border-t border-border pt-3 text-sm">
            <span className="text-muted">Margen</span>
            <span className="t-num">{t.margen === null ? '—' : `${Math.round(t.margen)} %`}</span>
          </div>
          {t.ingresos > 0 && (
            <div className="mt-2 flex items-center justify-between text-sm">
              <span className="text-muted">Apartar para impuestos ({d.pct} %)</span>
              <span className="t-num">{dinero((t.ingresos * d.pct) / 100, mon)}</span>
            </div>
          )}
          <button onClick={() => onVer('Estado de resultados')} className="mt-3 text-xs font-medium text-primary-600 hover:underline">Ver estado de resultados →</button>
        </div>

        {/* Gastos por categoría */}
        <DonutGastos d={d} />

        {/* Facturas por cobrar */}
        <div className="card">
          <Cabecera titulo="Facturas" sub="Cuotas de proyectos" />
          <Facturas porCobrar={porCobrar} vencido={vencido} cobrado={cobradoUltimos30(movs, hoy, mon, tasa)} mon={mon} />
          <button onClick={() => onVer('Por cobrar')} className="mt-4 text-xs font-medium text-primary-600 hover:underline">Ver antigüedad →</button>
        </div>

        {/* Próximos pagos */}
        <ProximosPagos d={d} onVer={() => onVer('Suscripciones')} />

        {/* Dinero acumulado */}
        <div className="card lg:col-span-3">
          <Cabecera titulo="Dinero acumulado" sub="Lo que te ha ido quedando, sumando mes a mes" />
          <GraficaAcumulado puntos={puntos} mon={mon} />
        </div>
      </div>
    </div>
  )
}

const sumaPor = (xs: { monto: number; moneda: string }[]) => {
  const m: Record<string, number> = {}
  for (const x of xs) m[x.moneda] = (m[x.moneda] ?? 0) + x.monto
  return m
}

/* ------------------------------ Piezas ------------------------------ */

export function Cabecera({ titulo, sub, capitalizar }: { titulo: string; sub?: string; capitalizar?: boolean }) {
  return (
    <div>
      <p className="t-card">{titulo}</p>
      {sub && <p className={cn('text-xs text-muted', capitalizar && 'capitalize')}>{sub}</p>}
    </div>
  )
}

function Leyenda({ items }: { items: [string, string, 'bar' | 'line'][] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {items.map(([l, c, forma]) => (
        <span key={l} className="flex items-center gap-1.5">
          <span className={forma === 'bar' ? 'h-2.5 w-2.5 rounded-[3px]' : 'h-0.5 w-3.5 rounded-full'} style={{ background: c }} />
          {l}
        </span>
      ))}
    </div>
  )
}

function Delta({ ahora, antes, sube, ant }: { ahora: number; antes: number; sube: 'bien' | 'mal'; ant: string }) {
  const v = variacion(ahora, antes)
  if (v === null) return <p className="mt-1 text-xs text-muted">Sin datos del {ant}</p>
  const Icono = Math.abs(v) < 0.5 ? Minus : v > 0 ? ArrowUpRight : ArrowDownRight
  const bueno = Math.abs(v) < 0.5 ? null : (v > 0) === (sube === 'bien')
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs">
      <span className={cn('inline-flex items-center gap-0.5 whitespace-nowrap rounded-md px-1.5 py-0.5 font-semibold',
        bueno === null ? 'bg-surface-2 text-muted' : bueno ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'bg-red-500/10 text-red-700 dark:text-red-400')}>
        <Icono className="h-3 w-3" />{Math.abs(v) > 999 ? '+999' : Math.abs(Math.round(v))} %
      </span>
      <span className="whitespace-nowrap text-muted">vs. {ant}</span>
    </p>
  )
}

function Kpi({ label, valor, antes, mon, ant, sube, serie, color }: {
  label: string; valor: number; antes: number; mon: MonedaInforme; ant: string; sube: 'bien' | 'mal'; serie: number[]; color: string
}) {
  const datos = serie.map((v, i) => ({ i, v }))
  const conDatos = serie.some((v) => v !== 0)
  // El id del degradado no puede llevar espacios («Ganancia neta»): url(#…) se rompe y sale negro.
  const idGrad = `spark-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return (
    <div className="card overflow-hidden p-4">
      <p className="t-eyebrow">{label}</p>
      <p className={cn('t-num mt-2 text-2xl leading-none', valor < 0 && 'text-red-600 dark:text-red-400')}>{dinero(valor, mon)}</p>
      <Delta ahora={valor} antes={antes} sube={sube} ant={ant} />
      <div className="-mx-4 -mb-4 mt-2 h-10" aria-hidden>
        {conDatos && (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={datos} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={idGrad} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2} fill={`url(#${idGrad})`} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}

function BarraPL({ label, valor, max, color, mon }: { label: string; valor: number; max: number; color: string; mon: MonedaInforme }) {
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span>{label}</span>
        <span className="t-num text-sm">{dinero(valor, mon)}</span>
      </div>
      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-surface-2">
        <div className="h-full rounded-full transition-all" style={{ width: `${max ? Math.max(2, (valor / max) * 100) : 0}%`, background: color }} />
      </div>
    </div>
  )
}

function Vacio({ texto }: { texto: string }) {
  return <div className="flex h-full min-h-[10rem] items-center justify-center rounded-xl border border-dashed border-border px-4 text-center text-sm text-muted">{texto}</div>
}

function GraficaFlujo({ puntos, mon }: { puntos: PuntoSerie[]; mon: MonedaInforme }) {
  if (!puntos.some((p) => p.ingresos || p.gastos)) {
    return <div className="mt-3 h-64"><Vacio texto="Todavía no hay cobros ni gastos en estas fechas. Cuando apuntes, aquí verás cada mes." /></div>
  }
  return (
    <div className="mt-3 h-64">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={puntos} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barGap={2} barCategoryGap="28%">
          <CartesianGrid {...gridProps} vertical={false} />
          <XAxis dataKey="titulo" tick={axisTick} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={8} />
          <YAxis tick={axisTick} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => dinero(v, mon, true)} />
          <Tooltip
            cursor={{ fill: 'rgb(var(--surface-2))', opacity: 0.6 }}
            content={<BrandTooltip valueFormatter={(v) => dinero(Number(v), mon)} />}
          />
          <Bar dataKey="ingresos" name="Ingresos" fill={VERDE} radius={[4, 4, 0, 0]} maxBarSize={22} />
          <Bar dataKey="gastos" name="Gastos" fill={CORAL} radius={[4, 4, 0, 0]} maxBarSize={22} />
          <Line dataKey="neto" name="Ganancia" type="linear" stroke={VIOLETA} strokeWidth={2} dot={{ r: 3, fill: VIOLETA, strokeWidth: 0 }} activeDot={{ r: 5 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

function GraficaAcumulado({ puntos, mon }: { puntos: PuntoSerie[]; mon: MonedaInforme }) {
  const pasados = puntos.filter((p) => !p.futuro)
  if (!pasados.some((p) => p.acumulado)) {
    return <div className="mt-3 h-48"><Vacio texto="Aquí verás cómo crece (o baja) lo que te queda después de gastos." /></div>
  }
  return (
    <div className="mt-3 h-48">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={pasados} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="fin-acumulado" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={VIOLETA} stopOpacity={0.25} />
              <stop offset="100%" stopColor={VIOLETA} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid {...gridProps} vertical={false} />
          <XAxis dataKey="titulo" tick={axisTick} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={8} />
          <YAxis tick={axisTick} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => dinero(v, mon, true)} />
          <Tooltip
            cursor={{ stroke: 'rgb(var(--muted))', strokeDasharray: '3 3' }}
            content={<BrandTooltip valueFormatter={(v) => dinero(Number(v), mon)} />}
          />
          <Area type="monotone" dataKey="acumulado" name="Acumulado" stroke={VIOLETA} strokeWidth={2} fill="url(#fin-acumulado)" activeDot={{ r: 5 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

function DonutGastos({ d }: { d: DatosFinanzas }) {
  const { total, rebanadas } = donutGastos(d.movs, d.per, d.mon, d.tasa)
  return (
    <div className="card">
      <Cabecera titulo="Gastos" sub={`En qué se fue el dinero · ${d.per.titulo}`} />
      {total === 0 ? (
        <div className="mt-3 h-52"><Vacio texto="Sin gastos en este periodo. Apúntalos con «+ Nuevo»." /></div>
      ) : (
        <div className="mt-3 flex items-center gap-4">
          <div className="relative h-36 w-36 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={rebanadas} dataKey="valor" nameKey="label" innerRadius="64%" outerRadius="100%" paddingAngle={rebanadas.length > 1 ? 2 : 0} stroke="none" isAnimationActive={false}>
                  {rebanadas.map((r) => <Cell key={r.id} fill={r.color} />)}
                </Pie>
                <Tooltip content={<BrandTooltip valueFormatter={(v) => dinero(Number(v), d.mon)} />} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[10px] uppercase tracking-wide text-muted">Total</span>
              <span className="t-num text-sm">{dinero(total, d.mon, true)}</span>
            </div>
          </div>
          <ul className="min-w-0 flex-1 space-y-1.5 text-xs">
            {rebanadas.map((r) => (
              <li key={r.id} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: r.color }} />
                <span className="min-w-0 flex-1 truncate">{r.label}</span>
                <span className="tabular-nums text-muted">{Math.round(r.pct)} %</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function Facturas({ porCobrar, vencido, cobrado, mon }: { porCobrar: number; vencido: number; cobrado: number; mon: MonedaInforme }) {
  const porVencer = Math.max(0, porCobrar - vencido)
  return (
    <div className="mt-3 space-y-4">
      <div>
        <div className="flex items-baseline justify-between">
          <span className="text-sm">Sin cobrar</span>
          <span className="t-num">{dinero(porCobrar, mon)}</span>
        </div>
        {/* Barra partida como la de QuickBooks: lo vencido delante. */}
        <div className="mt-1.5 flex h-3 gap-0.5 overflow-hidden rounded-full bg-surface-2">
          {vencido > 0 && <div className="h-full bg-amber-500" style={{ width: `${(vencido / porCobrar) * 100}%` }} />}
          {porVencer > 0 && <div className="h-full bg-slate-400" style={{ width: `${(porVencer / porCobrar) * 100}%` }} />}
        </div>
        <div className="mt-1.5 flex justify-between text-xs text-muted">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-500" />Vencido {dinero(vencido, mon)}</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-slate-400" />Por vencer {dinero(porVencer, mon)}</span>
        </div>
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <span className="text-sm">Cobrado</span>
          <span className="t-num">{dinero(cobrado, mon)}</span>
        </div>
        <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-surface-2">
          {/* Lo cobrado frente a lo que aún falta: cuanto más llena, mejor vas cobrando. */}
          <div className="h-full rounded-full" style={{ width: `${cobrado + porCobrar ? (cobrado / (cobrado + porCobrar)) * 100 : 0}%`, background: VERDE }} />
        </div>
        <p className="mt-1.5 text-xs text-muted">Últimos 30 días</p>
      </div>
    </div>
  )
}

function ProximosPagos({ d, onVer }: { d: DatosFinanzas; onVer: () => void }) {
  const en30 = new Date(Date.parse(`${d.hoy}T12:00:00`) + 30 * 86_400_000).toISOString().slice(0, 10)
  const prox = d.subs.filter((s) => s.activa && s.proximaFecha <= en30).sort((a, b) => a.proximaFecha.localeCompare(b.proximaFecha))
  const total = convertir(sumaPor(prox), d.mon, d.tasa).valor
  return (
    <div className="card">
      <Cabecera titulo="Próximos pagos" sub="Suscripciones en los próximos 30 días" />
      {prox.length === 0 ? (
        <div className="mt-3 h-44"><Vacio texto={d.subs.length ? 'Nada se renueva en 30 días.' : 'Añade tus suscripciones (Webflow, Hostinger…) y se apuntarán solas.'} /></div>
      ) : (
        <>
          <p className="t-num mt-3 text-2xl">{dinero(total, d.mon)}</p>
          <ul className="mt-3 divide-y divide-border text-sm">
            {prox.slice(0, 5).map((s) => (
              <li key={s.id} className="flex items-center gap-2 py-2">
                <CalendarClock className="h-3.5 w-3.5 shrink-0 text-muted" />
                <span className="min-w-0 flex-1 truncate">{s.nombre}</span>
                <span className="text-xs text-muted">{new Date(`${s.proximaFecha}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</span>
                <span className="tabular-nums">{formatMontos({ [s.moneda]: s.monto })}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <button onClick={onVer} className="mt-3 text-xs font-medium text-primary-600 hover:underline">Ver suscripciones →</button>
    </div>
  )
}
