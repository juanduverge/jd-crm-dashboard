// Cambios que el bot puede hacer en el CRM. Nunca se aplican al momento:
// `proponer` los deja en `telegram_bot_acciones` y Telegram muestra «Sí / No».
// Solo el «Sí» de Juan llama a `ejecutar`. Así Claude no puede cambiar nada
// por su cuenta, ni aunque un texto del CRM (una nota, un correo) intente
// colarle una orden.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { CRM, horaLocal } from './crm.ts'

export type TipoAccion = 'completar_seguimiento' | 'reprogramar_seguimiento' | 'completar_evento' | 'anotar'

// deno-lint-ignore no-explicit-any
type Datos = Record<string, any>

const RESULTADOS = ['positivo', 'negativo', 'sin_respuesta']
const FECHA = /^\d{4}-\d{2}-\d{2}$/

async function leadTexto(db: SupabaseClient, leadId: string | null) {
  if (!leadId) return ''
  const { data } = await db.from('leads').select('numero, empresa').eq('id', leadId).maybeSingle()
  return data ? ` · #${data.numero} ${data.empresa}` : ''
}

/**
 * Comprueba que lo propuesto existe y tiene sentido, y escribe en claro lo
 * que se va a hacer: es lo que Juan lee antes de pulsar «Sí».
 */
export async function proponer(db: SupabaseClient, tipo: TipoAccion, datos: Datos): Promise<{ id: string; resumen: string }> {
  let resumen: string

  if (tipo === 'completar_seguimiento' || tipo === 'reprogramar_seguimiento') {
    const { data: f } = await db.from('follow_ups').select('id, tipo, fecha_programada, estado, lead_id')
      .eq('id', datos.id).is('deleted_at', null).maybeSingle()
    if (!f) throw new Error('Ese seguimiento no existe.')
    if (f.estado !== 'pendiente') throw new Error(`Ese seguimiento ya está ${f.estado}.`)
    const quien = await leadTexto(db, f.lead_id)
    if (tipo === 'completar_seguimiento') {
      if (!RESULTADOS.includes(datos.resultado)) throw new Error('resultado debe ser positivo, negativo o sin_respuesta.')
      resumen = `Marcar como hecho: ${f.tipo} del ${f.fecha_programada}${quien}\nResultado: ${datos.resultado.replace('_', ' ')}` +
        (datos.nota ? `\nNota: ${datos.nota}` : '')
    } else {
      if (!FECHA.test(datos.fecha ?? '')) throw new Error('fecha debe ser AAAA-MM-DD.')
      resumen = `Mover ${f.tipo}${quien}\nDel ${f.fecha_programada} al ${datos.fecha}`
    }
  } else if (tipo === 'completar_evento') {
    const { data: e } = await db.from('eventos').select('id, titulo, inicio, estado, lead_id')
      .eq('id', datos.id).is('deleted_at', null).maybeSingle()
    if (!e) throw new Error('Esa cita no existe.')
    if (e.estado === 'hecho' || e.estado === 'cancelado') throw new Error(`Esa cita ya está ${e.estado}.`)
    resumen = `Marcar como hecha la cita: ${e.titulo} (${e.inicio.slice(0, 10)} ${horaLocal(e.inicio)})${await leadTexto(db, e.lead_id)}`
  } else if (tipo === 'anotar') {
    if (!String(datos.texto ?? '').trim()) throw new Error('La nota está vacía.')
    // Claude habla en números de lead (#42); aquí se pasa al id.
    const { data: l } = await db.from('leads').select('id, numero, empresa')
      .eq('numero', Number(datos.lead)).is('deleted_at', null).maybeSingle()
    if (!l) throw new Error(`No existe el lead #${datos.lead}.`)
    datos = { lead_id: l.id, texto: String(datos.texto).trim() }
    resumen = `Añadir nota · #${l.numero} ${l.empresa}:\n«${datos.texto}»`
  } else {
    throw new Error('Acción desconocida.')
  }

  const { data, error } = await db.from('telegram_bot_acciones')
    .insert({ tipo, datos, resumen }).select('id').single()
  if (error) throw error
  return { id: data.id, resumen }
}

/** Aplica una acción ya confirmada. Devuelve el texto para Telegram. */
export async function ejecutar(db: SupabaseClient, id: string): Promise<string> {
  // Reclamarla en el mismo update evita aplicarla dos veces si Juan toca rápido.
  const { data: a } = await db.from('telegram_bot_acciones')
    .update({ resuelto_en: new Date().toISOString(), resultado: 'en curso' })
    .eq('id', id).is('resuelto_en', null)
    .select('tipo, datos, resumen').maybeSingle()
  if (!a) return 'Esto ya estaba resuelto.'

  const d = a.datos as Datos
  let error: { message: string } | null = null
  let n = 0

  if (a.tipo === 'completar_seguimiento') {
    // Lo mismo que completar_follow_up(), que exige sesión de usuario.
    const r = await db.from('follow_ups').update({
      estado: 'completado',
      resultado: d.resultado,
      completed_at: new Date().toISOString(),
      respondido_en: ['positivo', 'negativo'].includes(d.resultado) ? new Date().toISOString() : null,
      ...(d.nota ? { nota: d.nota } : {}),
    }).eq('id', d.id).eq('estado', 'pendiente').is('deleted_at', null).select('id')
    error = r.error; n = r.data?.length ?? 0
  } else if (a.tipo === 'reprogramar_seguimiento') {
    const r = await db.from('follow_ups').update({ fecha_programada: d.fecha })
      .eq('id', d.id).eq('estado', 'pendiente').is('deleted_at', null).select('id')
    error = r.error; n = r.data?.length ?? 0
  } else if (a.tipo === 'completar_evento') {
    const r = await db.from('eventos').update({ estado: 'hecho' })
      .eq('id', d.id).is('deleted_at', null).select('id')
    error = r.error; n = r.data?.length ?? 0
  } else if (a.tipo === 'anotar') {
    const r = await db.from('notes').insert({ lead_id: d.lead_id, contenido: String(d.texto).trim(), autor: 'Telegram' }).select('id')
    error = r.error; n = r.data?.length ?? 0
  }

  const ok = !error && n > 0
  const resultado = error ? error.message : n === 0 ? 'ya no estaba pendiente' : 'hecho'
  await db.from('telegram_bot_acciones').update({ resultado }).eq('id', id)
  return ok ? `✅ Hecho.\n${a.resumen}` : `❌ No se pudo: ${resultado}.\n${a.resumen}\n${CRM}`
}

export async function cancelar(db: SupabaseClient, id: string): Promise<string> {
  const { data } = await db.from('telegram_bot_acciones')
    .update({ resuelto_en: new Date().toISOString(), resultado: 'cancelado' })
    .eq('id', id).is('resuelto_en', null).select('resumen').maybeSingle()
  return data ? `✖️ Cancelado. No se cambió nada.\n${data.resumen}` : 'Esto ya estaba resuelto.'
}
