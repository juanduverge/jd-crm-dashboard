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

/** Filas del desglose: semanas no; meses en un año, años en cinco. */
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

export interface Resumen { ingresos: Montos; gastos: Montos; ganancia: Montos }

export function resumir(movs: Movimiento[], p: Pick<Periodo, 'desde' | 'hasta'>): Resumen {
  const r: Resumen = { ingresos: {}, gastos: {}, ganancia: {} }
  for (const x of movs) {
    if (x.fecha < p.desde || x.fecha > p.hasta) continue
    const bolsa = x.tipo === 'ingreso' ? r.ingresos : r.gastos
    bolsa[x.moneda] = (bolsa[x.moneda] ?? 0) + x.monto
    r.ganancia[x.moneda] = (r.ganancia[x.moneda] ?? 0) + (x.tipo === 'ingreso' ? x.monto : -x.monto)
  }
  return r
}

/** Todo en pesos con la tasa del dólar. null si hay dólares/euros y no hay tasa. */
export function enPesos(m: Montos, tasaUsd?: number, tasaEur?: number): number | null {
  let total = 0
  for (const [mon, v] of Object.entries(m)) {
    if (!v) continue
    if (mon === 'DOP') total += v
    else if (mon === 'USD' && tasaUsd) total += v * tasaUsd
    else if (mon === 'EUR' && tasaEur) total += v * tasaEur
    else return null
  }
  return total
}

export const porMoneda = (m: Montos, f: (v: number) => number): Montos =>
  Object.fromEntries(Object.entries(m).map(([k, v]) => [k, f(v)]))

export function gastosPorCategoria(gastos: Gasto[], p: Pick<Periodo, 'desde' | 'hasta'>): { categoria: string; montos: Montos; peso: number }[] {
  const mapa = new Map<string, Montos>()
  for (const g of gastos) {
    if (g.fecha < p.desde || g.fecha > p.hasta) continue
    const m = mapa.get(g.categoria) ?? {}
    m[g.moneda] = (m[g.moneda] ?? 0) + g.monto
    mapa.set(g.categoria, m)
  }
  // Para ordenar y dibujar la barra se usa la suma bruta: es orientativo.
  const filas = [...mapa.entries()].map(([categoria, montos]) => ({
    categoria, montos, peso: Object.values(montos).reduce((a, b) => a + b, 0),
  }))
  const max = Math.max(1, ...filas.map((f) => f.peso))
  return filas.sort((a, b) => b.peso - a.peso).map((f) => ({ ...f, peso: f.peso / max }))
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
