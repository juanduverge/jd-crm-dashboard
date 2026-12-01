import { supabase } from '@/lib/supabaseClient'

/**
 * Propuestas enviadas a un lead (migración 0079). El archivo va al almacén
 * privado «propuestas» y se abre con un enlace firmado: lleva precios.
 */

export interface Propuesta {
  id: string
  leadId: string
  titulo: string
  url?: string
  archivoPath?: string
  archivoNombre?: string
  archivoTipo?: string
  archivoBytes?: number
  enviadaEn: string
  monto?: number
  notas?: string
  creadoEn: string
}

interface PropuestaRow {
  id: string
  lead_id: string
  titulo: string
  url: string | null
  archivo_path: string | null
  archivo_nombre: string | null
  archivo_tipo: string | null
  archivo_bytes: number | null
  enviada_en: string
  monto: number | string | null
  notas: string | null
  created_at: string
}

const toPropuesta = (r: PropuestaRow): Propuesta => ({
  id: r.id,
  leadId: r.lead_id,
  titulo: r.titulo,
  url: r.url ?? undefined,
  archivoPath: r.archivo_path ?? undefined,
  archivoNombre: r.archivo_nombre ?? undefined,
  archivoTipo: r.archivo_tipo ?? undefined,
  archivoBytes: r.archivo_bytes ?? undefined,
  enviadaEn: r.enviada_en,
  // numeric llega como texto desde PostgREST.
  monto: r.monto === null ? undefined : Number(r.monto),
  notas: r.notas ?? undefined,
  creadoEn: r.created_at,
})

const MAX_BYTES = 50 * 1024 * 1024

export const propuestasService = {
  async list(leadId: string): Promise<Propuesta[]> {
    const { data, error } = await supabase
      .from('lead_propuestas')
      .select('*')
      .eq('lead_id', leadId)
      .is('deleted_at', null)
      .order('enviada_en', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) throw error
    return ((data ?? []) as PropuestaRow[]).map(toPropuesta)
  },

  async crear(p: {
    leadId: string; titulo: string; url?: string; archivo?: File | null
    enviadaEn?: string; monto?: number; notas?: string
  }): Promise<void> {
    let archivo: Pick<PropuestaRow, 'archivo_path' | 'archivo_nombre' | 'archivo_tipo' | 'archivo_bytes'> = {
      archivo_path: null, archivo_nombre: null, archivo_tipo: null, archivo_bytes: null,
    }
    if (p.archivo) {
      if (p.archivo.size > MAX_BYTES) throw new Error('El archivo puede ocupar hasta 50 MB.')
      const limpio = p.archivo.name.replace(/[^a-zA-Z0-9._-]/g, '-')
      const path = `${p.leadId}/${crypto.randomUUID()}-${limpio}`
      const { error } = await supabase.storage.from('propuestas').upload(path, p.archivo, {
        upsert: false, contentType: p.archivo.type || 'application/octet-stream',
      })
      if (error) throw new Error(`No se pudo subir el archivo: ${error.message}`)
      archivo = {
        archivo_path: path, archivo_nombre: p.archivo.name,
        archivo_tipo: p.archivo.type || null, archivo_bytes: p.archivo.size,
      }
    }
    const { error } = await supabase.from('lead_propuestas').insert({
      lead_id: p.leadId,
      titulo: p.titulo.trim(),
      url: p.url?.trim() || null,
      ...archivo,
      ...(p.enviadaEn ? { enviada_en: p.enviadaEn } : {}),
      monto: p.monto ?? null,
      notas: p.notas?.trim() || null,
    })
    if (error) {
      // Sin la fila, el archivo quedaría huérfano en el almacén.
      if (archivo.archivo_path) await supabase.storage.from('propuestas').remove([archivo.archivo_path])
      throw error
    }
  },

  /** Enlace temporal (1 h) para abrir o descargar el archivo. */
  async enlaceArchivo(path: string, descargar?: string): Promise<string> {
    const { data, error } = await supabase.storage
      .from('propuestas')
      .createSignedUrl(path, 3600, descargar ? { download: descargar } : undefined)
    if (error) throw error
    return data.signedUrl
  },

  async eliminar(id: string): Promise<void> {
    // Borrado suave: el archivo se queda por si fue un error.
    const { error } = await supabase.from('lead_propuestas').update({ deleted_at: new Date().toISOString() }).eq('id', id)
    if (error) throw error
  },
}
