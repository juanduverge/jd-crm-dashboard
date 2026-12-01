import type { Proyecto } from '@/types'
import type { Gasto, IngresoExtra, Suscripcion } from '@/services/finanzasService'
import type { Montos } from '@/lib/utils'

/**
 * Cálculos de Finanzas. Nunca suma monedas distintas sin tasa: el total en
 * pesos solo aparece si se ha puesto la tasa del dólar.
 */

export const CATEGORIAS_GASTO: { id: string; label: string }[] = [
  { id: 'herramientas', label: 'Herramientas y apps' },
  { id: 'hosting', label: 'Hosting y dominios' },
  { id: 'publicidad', label: 'Publicidad' },
  { id: 'contratistas', label: 'Gente contratada' },
  { id: 'equipo', label: 'Equipo (PC, móvil…)' },
  { id: 'oficina', label: 'Internet, luz, oficina' },
  { id: 'comisiones', label: 'Comisiones (banco, PayPal…)' },
  { id: 'impuestos', label: 'Impuestos pagados' },
  { id: 'formacion', label: 'Cursos y formación' },
  { id: 'otros', label: 'Otros' },
]
export const etiquetaCategoria = (id: string) => CATEGORIAS_GASTO.find((c) => c.id === id)?.label ?? id

export const MONEDAS = ['USD', 'DOP', 'EUR'] as const

export interface Movimiento {
  fecha: string
  tipo: 'ingreso' | 'gasto'
  concepto: string
  categoria: string
  monto: number
  moneda: string
  /** De dónde viene: un cobro de proyecto, un ingreso suelto o un gasto. */
  origen: 'proyecto' | 'extra' | 'gasto'
  proyectoId?: string
  /** id de la fila de ingresos_extra o gastos, para poder quitarla. */
  id?: string
}

export function movimientos(proyectos: Proyecto[], extras: IngresoExtra[], gastos: Gasto[]): Movimiento[] {
  const out: Movimiento[] = []
  for (const p of proyectos) {
    for (const g of p.pagos) {
      if (!g.cobradoEn || !g.monto) continue
      out.push({
        fecha: g.cobradoEn, tipo: 'ingreso', concepto: `${p.nombre} · ${g.concepto}`, categoria: 'proyectos',
        monto: g.monto, moneda: p.moneda, origen: 'proyecto', proyectoId: p.id,
      })
    }
  }
  for (const e of extras) {
    out.push({ fecha: e.fecha, tipo: 'ingreso', concepto: e.concepto, categoria: 'otros ingresos', monto: e.monto, moneda: e.moneda, origen: 'extra', id: e.id })
  }
  for (const g of gastos) {
    out.push({ fecha: g.fecha, tipo: 'gasto', concepto: g.concepto, categoria: g.categoria, monto: g.monto, moneda: g.moneda, origen: 'gasto', id: g.id })
  }
  return out.sort((a, b) => b.fecha.localeCompare(a.fecha))
}

export type Vista = 'mes' | 'anio' | 'cinco'

export interface Periodo { desde: string; hasta: string; titulo: string }

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const pad = (x: number) => String(x).padStart(2, '0')
const finDeMes = (y: number, m: number) => `${y}-${pad(m)}-${pad(new Date(y, m, 0).getDate())}`

/** `desplaz` mueve el periodo hacia atrás (-1) o adelante (+1) desde hoy. */
export function periodo(vista: Vista, hoy: string, desplaz: number): Periodo {
  const y = Number(hoy.slice(0, 4))
  const m = Number(hoy.slice(5, 7))
  if (vista === 'mes') {
    const total = y * 12 + (m - 1) + desplaz
    const yy = Math.floor(total / 12)
    const mm = (total % 12) + 1
    return { desde: `${yy}-${pad(mm)}-01`, hasta: finDeMes(yy, mm), titulo: `${MESES[mm - 1]} ${yy}` }
  }
  if (vista === 'anio') {
    const yy = y + desplaz
    return { desde: `${yy}-01-01`, hasta: `${yy}-12-31`, titulo: String(yy) }
  }
  const fin = y + desplaz * 5
  return { desde: `${fin - 4}-01-01`, hasta: `${fin}-12-31`, titulo: `${fin - 4} – ${fin}` }
}

/** Meses de un año o años de un quinquenio: las columnas de la gráfica. */
export function subperiodos(vista: Vista, p: Periodo): Periodo[] {
  const y0 = Number(p.desde.slice(0, 4))
  if (vista === 'anio') {
    return Array.from({ length: 12 }, (_, i) => ({
      desde: `${y0}-${pad(i + 1)}-01`, hasta: finDeMes(y0, i + 1), titulo: MESES[i],
    }))
  }
  if (vista === 'cinco') {
    return Array.from({ length: 5 }, (_, i) => ({ desde: `${y0 + i}-01-01`, hasta: `${y0 + i}-12-31`, titulo: String(y0 + i) }))
  }
  return []
}

/** Lo que cuestan las suscripciones activas cada mes (las anuales, entre 12). */
export function costeMensual(subs: Suscripcion[]): Montos {
  const m: Montos = {}
  for (const x of subs) {
    if (!x.activa) continue
    const mes = x.periodicidad === 'anual' ? x.monto / 12 : x.monto
    m[x.moneda] = (m[x.moneda] ?? 0) + mes
  }
  return m
}

/** CSV con «;» y BOM: es lo que Excel en español abre bien sin preguntar. */
export function csvMovimientos(movs: Movimiento[]): string {
  const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const filas = [
    ['Fecha', 'Tipo', 'Concepto', 'Categoría', 'Monto', 'Moneda'],
    ...movs.map((x) => [
      x.fecha, x.tipo === 'ingreso' ? 'Ingreso' : 'Gasto', x.concepto,
      x.tipo === 'gasto' ? etiquetaCategoria(x.categoria) : x.categoria,
      x.monto.toFixed(2).replace('.', ','), x.moneda,
    ]),
  ]
  return '﻿' + filas.map((f) => f.map((c) => esc(String(c))).join(';')).join('\r\n')
}

/* =============================================================
   Panel tipo QuickBooks: todo a una sola moneda para poder dibujar
   ============================================================= */

/** Una gráfica necesita una sola escala: se elige la moneda del informe. */
export type MonedaInforme = 'USD' | 'DOP'

export const SIMBOLO: Record<MonedaInforme, string> = { USD: 'US$', DOP: 'RD$' }

export interface Conversion { valor: number; /** monedas que no se pudieron pasar (falta la tasa) */ fuera: string[] }

/**
 * Pasa unos montos a la moneda del informe con la tasa del dólar. Lo que no
 * se puede convertir (pesos sin tasa, euros) se deja fuera y se dice cuál.
 */
export function convertir(m: Montos, destino: MonedaInforme, tasaUsd?: number): Conversion {
  let valor = 0
  const fuera: string[] = []
  for (const [mon, v] of Object.entries(m)) {
    if (!v) continue
    if (mon === destino) valor += v
    else if (tasaUsd && mon === 'USD' && destino === 'DOP') valor += v * tasaUsd
    else if (tasaUsd && mon === 'DOP' && destino === 'USD') valor += v / tasaUsd
    else if (!fuera.includes(mon)) fuera.push(mon)
  }
  return { valor, fuera }
}

/** Un solo movimiento en la moneda del informe; null si no se puede pasar. */
export function valorEn(x: Pick<Movimiento, 'monto' | 'moneda'>, destino: MonedaInforme, tasaUsd?: number): number | null {
  const c = convertir({ [x.moneda]: x.monto }, destino, tasaUsd)
  return c.fuera.length ? null : c.valor
}

/** Monedas presentes en los movimientos que no entran en el informe. */
export function monedasFuera(movs: Pick<Movimiento, 'monto' | 'moneda'>[], destino: MonedaInforme, tasaUsd?: number): string[] {
  const s = new Set<string>()
  for (const x of movs) if (valorEn(x, destino, tasaUsd) === null) s.add(x.moneda)
  return [...s]
}

/** Formato para ejes y tarjetas; `corto` da US$1.2k, RD$350k. */
export function dinero(v: number, mon: MonedaInforme, corto = false): string {
  const neg = v < 0 ? '−' : ''
  const a = Math.abs(v)
  if (corto && a >= 1000) {
    const f = new Intl.NumberFormat('en-US', { maximumFractionDigits: a >= 100_000 ? 0 : 1 })
    return a >= 1_000_000 ? `${neg}${SIMBOLO[mon]}${f.format(a / 1_000_000)}M` : `${neg}${SIMBOLO[mon]}${f.format(a / 1000)}k`
  }
  return `${neg}${SIMBOLO[mon]}${new Intl.NumberFormat('en-US', { maximumFractionDigits: a < 100 ? 2 : 0 }).format(a)}`
}

/** El mismo periodo, uno antes: para el «vs. mes anterior». */
export const periodoAnterior = (vista: Vista, hoy: string, desplaz: number) => periodo(vista, hoy, desplaz - 1)

export interface Totales { ingresos: number; gastos: number; neto: number; margen: number | null }

export function totales(movs: Movimiento[], p: Pick<Periodo, 'desde' | 'hasta'>, mon: MonedaInforme, tasa?: number): Totales {
  let ingresos = 0
  let gastos = 0
  for (const x of movs) {
    if (x.fecha < p.desde || x.fecha > p.hasta) continue
    const v = valorEn(x, mon, tasa)
    if (v === null) continue
    if (x.tipo === 'ingreso') ingresos += v
    else gastos += v
  }
  const neto = ingresos - gastos
  return { ingresos, gastos, neto, margen: ingresos > 0 ? (neto / ingresos) * 100 : null }
}

/** Variación en % frente al periodo anterior; null si antes era 0. */
export function variacion(ahora: number, antes: number): number | null {
  if (!antes) return null
  return ((ahora - antes) / Math.abs(antes)) * 100
}

/** Los `n` meses que acaban en el mes de `hasta` (incluido). */
export function mesesHasta(hasta: string, n: number): Periodo[] {
  const y = Number(hasta.slice(0, 4))
  const m = Number(hasta.slice(5, 7))
  return Array.from({ length: n }, (_, i) => {
    const total = y * 12 + (m - 1) - (n - 1 - i)
    const yy = Math.floor(total / 12)
    const mm = (total % 12) + 1
    return { desde: `${yy}-${pad(mm)}-01`, hasta: finDeMes(yy, mm), titulo: `${MESES[mm - 1].slice(0, 3)} ${String(yy).slice(2)}` }
  })
}

/** Columnas de la gráfica principal: en vista mes, los 12 meses hasta ese; en año, sus meses; en 5 años, los años. */
export function columnasGrafica(vista: Vista, per: Periodo): Periodo[] {
  if (vista === 'mes') return mesesHasta(per.hasta, 12)
  return subperiodos(vista, per).map((p) => ({ ...p, titulo: vista === 'anio' ? p.titulo.slice(0, 3) : p.titulo }))
}

export interface PuntoSerie { titulo: string; desde: string; ingresos: number; gastos: number; neto: number; acumulado: number; futuro: boolean }

export function serie(movs: Movimiento[], cols: Periodo[], mon: MonedaInforme, tasa: number | undefined, hoy: string): PuntoSerie[] {
  let acumulado = 0
  return cols.map((c) => {
    const t = totales(movs, c, mon, tasa)
    acumulado += t.neto
    return { titulo: c.titulo, desde: c.desde, ingresos: t.ingresos, gastos: t.gastos, neto: t.neto, acumulado, futuro: c.desde > hoy }
  })
}

/* --------------------- Estado de resultados (P&L) --------------------- */

export interface LineaER { id: string; label: string; actual: number; anterior: number }
export interface EstadoResultados { ingresos: LineaER[]; gastos: LineaER[]; totalIngresos: LineaER; totalGastos: LineaER; neto: LineaER }

export function estadoResultados(
  movs: Movimiento[], actual: Pick<Periodo, 'desde' | 'hasta'>, anterior: Pick<Periodo, 'desde' | 'hasta'>,
  mon: MonedaInforme, tasa?: number,
): EstadoResultados {
  const ing = new Map<string, LineaER>()
  const gas = new Map<string, LineaER>()
  const sumar = (p: Pick<Periodo, 'desde' | 'hasta'>, campo: 'actual' | 'anterior') => {
    for (const x of movs) {
      if (x.fecha < p.desde || x.fecha > p.hasta) continue
      const v = valorEn(x, mon, tasa)
      if (v === null) continue
      const mapa = x.tipo === 'ingreso' ? ing : gas
      const id = x.tipo === 'ingreso' ? (x.origen === 'proyecto' ? 'proyectos' : 'otros') : x.categoria
      const label = x.tipo === 'ingreso' ? (id === 'proyectos' ? 'Cobros de proyectos' : 'Otros ingresos') : etiquetaCategoria(id)
      const l = mapa.get(id) ?? { id, label, actual: 0, anterior: 0 }
      l[campo] += v
      mapa.set(id, l)
    }
  }
  sumar(actual, 'actual')
  sumar(anterior, 'anterior')
  const orden = (a: LineaER, b: LineaER) => b.actual - a.actual || b.anterior - a.anterior
  const ingresos = [...ing.values()].sort(orden)
  const gastos = [...gas.values()].sort(orden)
  const total = (ls: LineaER[], id: string, label: string): LineaER => ({
    id, label, actual: ls.reduce((s, l) => s + l.actual, 0), anterior: ls.reduce((s, l) => s + l.anterior, 0),
  })
  const totalIngresos = total(ingresos, 'ti', 'Total ingresos')
  const totalGastos = total(gastos, 'tg', 'Total gastos')
  return {
    ingresos, gastos, totalIngresos, totalGastos,
    neto: { id: 'neto', label: 'Ganancia neta', actual: totalIngresos.actual - totalGastos.actual, anterior: totalIngresos.anterior - totalGastos.anterior },
  }
}

/* --------------------- Gastos por categoría (donut) --------------------- */

/**
 * El color sigue a la categoría, no a su puesto: las cinco más habituales
 * tienen color fijo y el resto va junto en «Otros», en gris. Ninguna usa el
 * verde: en Finanzas el verde es «ingreso». Paleta validada para daltonismo.
 */
export const COLOR_CATEGORIA: Record<string, string> = {
  herramientas: '#6248ff', hosting: '#0891b2', publicidad: '#ff7448', contratistas: '#be185d', oficina: '#a16207',
}
export const COLOR_OTROS = '#94a3b8'

export function donutGastos(movs: Movimiento[], p: Pick<Periodo, 'desde' | 'hasta'>, mon: MonedaInforme, tasa?: number) {
  const mapa = new Map<string, number>()
  for (const x of movs) {
    if (x.tipo !== 'gasto' || x.fecha < p.desde || x.fecha > p.hasta) continue
    const v = valorEn(x, mon, tasa)
    if (v === null) continue
    const id = COLOR_CATEGORIA[x.categoria] ? x.categoria : 'otros'
    mapa.set(id, (mapa.get(id) ?? 0) + v)
  }
  const total = [...mapa.values()].reduce((a, b) => a + b, 0)
  return {
    total,
    rebanadas: [...mapa.entries()]
      .map(([id, valor]) => ({
        id, valor, pct: total ? (valor / total) * 100 : 0,
        label: id === 'otros' ? 'Otros' : etiquetaCategoria(id),
        color: COLOR_CATEGORIA[id] ?? COLOR_OTROS,
      }))
      // «Otros» siempre al final, aunque sea el más grande.
      .sort((a, b) => (a.id === 'otros' ? 1 : b.id === 'otros' ? -1 : b.valor - a.valor)),
  }
}

/* --------------------- Por cobrar: antigüedad --------------------- */

export const TRAMOS = [
  { id: 'sin_fecha', label: 'Sin fecha' },
  { id: 'por_vencer', label: 'Por vencer' },
  { id: 'd30', label: '1–30 días' },
  { id: 'd60', label: '31–60 días' },
  { id: 'd90', label: '61–90 días' },
  { id: 'mas90', label: 'Más de 90' },
] as const
export type Tramo = (typeof TRAMOS)[number]['id']

export interface Pendiente {
  proyectoId: string; proyecto: string; concepto: string; monto: number; moneda: string
  fechaPrevista?: string; diasVencido: number; tramo: Tramo
}

/** Cada cuota sin cobrar de cada proyecto, con cuántos días lleva vencida. */
export function pendientes(proyectos: Proyecto[], hoy: string): Pendiente[] {
  const out: Pendiente[] = []
  const t0 = Date.parse(`${hoy}T00:00:00`)
  for (const p of proyectos) {
    for (const g of p.pagos) {
      if (g.cobradoEn || !g.monto) continue
      const dias = g.fechaPrevista ? Math.round((t0 - Date.parse(`${g.fechaPrevista}T00:00:00`)) / 86_400_000) : 0
      const tramo: Tramo = !g.fechaPrevista ? 'sin_fecha' : dias <= 0 ? 'por_vencer' : dias <= 30 ? 'd30' : dias <= 60 ? 'd60' : dias <= 90 ? 'd90' : 'mas90'
      out.push({ proyectoId: p.id, proyecto: p.nombre, concepto: g.concepto, monto: g.monto, moneda: p.moneda, fechaPrevista: g.fechaPrevista, diasVencido: Math.max(0, dias), tramo })
    }
  }
  return out.sort((a, b) => b.diasVencido - a.diasVencido || (a.fechaPrevista ?? '9').localeCompare(b.fechaPrevista ?? '9'))
}

/** Cobrado en los últimos 30 días, como el bloque de facturas de QuickBooks. */
export function cobradoUltimos30(movs: Movimiento[], hoy: string, mon: MonedaInforme, tasa?: number): number {
  const desde = new Date(Date.parse(`${hoy}T12:00:00`) - 30 * 86_400_000).toISOString().slice(0, 10)
  return totales(movs.filter((x) => x.origen === 'proyecto'), { desde, hasta: hoy }, mon, tasa).ingresos
}
