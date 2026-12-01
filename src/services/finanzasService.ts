import { supabase } from '@/lib/supabaseClient'

/**
 * Finanzas (migración 0080): gastos, suscripciones e ingresos sueltos.
 * Los cobros de proyectos no viven aquí: salen de proyectosService.
 */

export type Periodicidad = 'mensual' | 'anual'

export interface Gasto {
  id: string
  fecha: string
  concepto: string
  categoria: string
  monto: number
  moneda: string
  proveedor?: string
  comprobantePath?: string
  suscripcionId?: string
  notas?: string
}

export interface Suscripcion {
  id: string
  nombre: string
  categoria: string
  monto: number
  moneda: string
  periodicidad: Periodicidad
  proximaFecha: string
  activa: boolean
  notas?: string
}

export interface IngresoExtra {
  id: string
  fecha: string
  concepto: string
  monto: number
  moneda: string
  cliente?: string
  notas?: string
}

type Fila = Record<string, unknown>
// numeric llega como texto desde PostgREST.
const n = (v: unknown) => Number(v ?? 0)
const s = (v: unknown) => (v === null || v === undefined ? undefined : String(v))

const aGasto = (r: Fila): Gasto => ({
  id: String(r.id), fecha: String(r.fecha), concepto: String(r.concepto), categoria: String(r.categoria),
  monto: n(r.monto), moneda: String(r.moneda), proveedor: s(r.proveedor),
  comprobantePath: s(r.comprobante_path), suscripcionId: s(r.suscripcion_id), notas: s(r.notas),
})
const aSuscripcion = (r: Fila): Suscripcion => ({
  id: String(r.id), nombre: String(r.nombre), categoria: String(r.categoria), monto: n(r.monto),
  moneda: String(r.moneda), periodicidad: r.periodicidad as Periodicidad, proximaFecha: String(r.proxima_fecha),
  activa: Boolean(r.activa), notas: s(r.notas),
})
const aIngreso = (r: Fila): IngresoExtra => ({
  id: String(r.id), fecha: String(r.fecha), concepto: String(r.concepto), monto: n(r.monto),
  moneda: String(r.moneda), cliente: s(r.cliente), notas: s(r.notas),
})

const borrar = async (tabla: string, id: string) => {
  const { error } = await supabase.from(tabla).update({ deleted_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}

export const finanzasService = {
  /** Apunta las cuotas de suscripciones que ya vencieron. Devuelve cuántas. */
  async ponerAlDia(): Promise<number> {
    const { data, error } = await supabase.rpc('suscripciones_al_dia')
    if (error) throw error
    return Number(data ?? 0)
  },

  async gastos(): Promise<Gasto[]> {
    const { data, error } = await supabase.from('gastos').select('*').is('deleted_at', null).order('fecha', { ascending: false })
    if (error) throw error
    return (data ?? []).map(aGasto)
  },

  async suscripciones(): Promise<Suscripcion[]> {
    const { data, error } = await supabase.from('suscripciones').select('*').is('deleted_at', null).order('proxima_fecha')
    if (error) throw error
    return (data ?? []).map(aSuscripcion)
  },

  async ingresosExtra(): Promise<IngresoExtra[]> {
    const { data, error } = await supabase.from('ingresos_extra').select('*').is('deleted_at', null).order('fecha', { ascending: false })
    if (error) throw error
    return (data ?? []).map(aIngreso)
  },

  async crearGasto(g: Omit<Gasto, 'id' | 'comprobantePath' | 'suscripcionId'>, archivo?: File | null): Promise<void> {
    let comprobante_path: string | null = null
    if (archivo) {
      if (archivo.size > 20 * 1024 * 1024) throw new Error('El comprobante puede ocupar hasta 20 MB.')
      comprobante_path = `${g.fecha.slice(0, 7)}/${crypto.randomUUID()}-${archivo.name.replace(/[^a-zA-Z0-9._-]/g, '-')}`
      const { error } = await supabase.storage.from('comprobantes').upload(comprobante_path, archivo, {
        upsert: false, contentType: archivo.type || 'application/octet-stream',
      })
      if (error) throw new Error(`No se pudo subir el comprobante: ${error.message}`)
    }
    const { error } = await supabase.from('gastos').insert({
      fecha: g.fecha, concepto: g.concepto.trim(), categoria: g.categoria, monto: g.monto, moneda: g.moneda,
      proveedor: g.proveedor?.trim() || null, notas: g.notas?.trim() || null, comprobante_path,
    })
    if (error) {
      if (comprobante_path) await supabase.storage.from('comprobantes').remove([comprobante_path])
      throw error
    }
  },

  async enlaceComprobante(path: string): Promise<string> {
    const { data, error } = await supabase.storage.from('comprobantes').createSignedUrl(path, 3600)
    if (error) throw error
    return data.signedUrl
  },

  async crearSuscripcion(x: Omit<Suscripcion, 'id' | 'activa'>): Promise<void> {
    const { error } = await supabase.from('suscripciones').insert({
      nombre: x.nombre.trim(), categoria: x.categoria, monto: x.monto, moneda: x.moneda,
      periodicidad: x.periodicidad, proxima_fecha: x.proximaFecha, notas: x.notas?.trim() || null,
    })
    if (error) throw error
  },

  async pausarSuscripcion(id: string, activa: boolean): Promise<void> {
    const { error } = await supabase.from('suscripciones').update({ activa }).eq('id', id)
    if (error) throw error
  },

  async crearIngreso(x: Omit<IngresoExtra, 'id'>): Promise<void> {
    const { error } = await supabase.from('ingresos_extra').insert({
      fecha: x.fecha, concepto: x.concepto.trim(), monto: x.monto, moneda: x.moneda,
      cliente: x.cliente?.trim() || null, notas: x.notas?.trim() || null,
    })
    if (error) throw error
  },

  borrarGasto: (id: string) => borrar('gastos', id),
  borrarSuscripcion: (id: string) => borrar('suscripciones', id),
  borrarIngreso: (id: string) => borrar('ingresos_extra', id),
}
