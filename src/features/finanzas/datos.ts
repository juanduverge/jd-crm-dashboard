import type { Movimiento, MonedaInforme, Periodo, Vista } from '@/lib/finanzas'
import type { Gasto, Suscripcion } from '@/services/finanzasService'
import type { Proyecto } from '@/types'

/** Lo que comparten todas las pestañas de Finanzas. */
export interface DatosFinanzas {
  movs: Movimiento[]
  proyectos: Proyecto[]
  gastos: Gasto[]
  subs: Suscripcion[]
  vista: Vista
  per: Periodo
  perAnt: Periodo
  hoy: string
  mon: MonedaInforme
  tasa?: number
  /** % de cada cobro que se aparta para impuestos (Ajustes). */
  pct: number
}

/** Cómo se llama el periodo anterior en «vs. …». */
export const nombreAnterior = (vista: Vista) => (vista === 'mes' ? 'mes anterior' : vista === 'anio' ? 'año anterior' : '5 años anteriores')
