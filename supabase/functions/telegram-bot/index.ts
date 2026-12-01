// Bot de Telegram del CRM (@servidor_jd_bot): Juan pregunta desde el móvil y
// el bot contesta con los datos del CRM. Ver la migración 0078.
//
// Pública (verify_jwt = false) porque la llama Telegram, que no tiene sesión.
// Su protección:
//   1. la cabecera secreta que Telegram manda en cada llamada (se fijó con
//      setWebhook desde telegram_bot_conectar(); vive en Vault), y
//   2. solo se contesta al chat de Juan (telegram_chat_id). Cualquier otro
//      chat se ignora sin respuesta.
//
// Se contesta 200 enseguida y el trabajo sigue en segundo plano: si Telegram
// no recibe respuesta pronto, reintenta y Juan tendría la respuesta repetida.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import type Anthropic from 'npm:@anthropic-ai/sdk@1'
import {
  estadoEmbudo, fichaLead, hoyLocal, planDelDia, sumarDias,
  textoEstado, textoFicha, textoPlan, textoVencidos,
} from './crm.ts'
import { cancelar, ejecutar } from './acciones.ts'
import { preguntarAClaude, type Propuesta } from './claude.ts'

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }

interface Config { token: string; chat_id: string; secreto: string; anthropic: string | null }

let config: Config | null = null
let configLeida = 0

// Se relee cada 5 min: así una clave nueva en Vault se nota sin redesplegar.
async function leerConfig(db: SupabaseClient): Promise<Config> {
  if (config && Date.now() - configLeida < 5 * 60e3) return config
  const { data, error } = await db.rpc('telegram_bot_config')
  if (error) throw error
  config = data as Config
  configLeida = Date.now()
  return config
}

// -------------------------------------------------------------
// Telegram
// -------------------------------------------------------------
async function tg(metodo: string, cuerpo: Record<string, unknown>) {
  const r = await fetch(`https://api.telegram.org/bot${config!.token}/${metodo}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  })
  if (!r.ok) console.error(`Telegram ${metodo}`, r.status, await r.text())
  return r
}

/** Telegram corta en 4096 caracteres: se parte por líneas. */
async function enviar(texto: string, extra: Record<string, unknown> = {}) {
  const trozos: string[] = []
  let actual = ''
  for (const linea of texto.split('\n')) {
    if ((actual + '\n' + linea).length > 3900 && actual) { trozos.push(actual); actual = '' }
    actual = actual ? actual + '\n' + linea : linea.slice(0, 3900)
  }
  if (actual) trozos.push(actual)
  for (let i = 0; i < trozos.length; i++) {
    await tg('sendMessage', {
      chat_id: config!.chat_id,
      text: trozos[i],
      disable_web_page_preview: true,
      ...(i === trozos.length - 1 ? extra : {}),
    })
  }
}

async function enviarPropuesta(p: Propuesta) {
  await enviar(`¿Confirmas?\n\n${p.resumen}`, {
    reply_markup: {
      inline_keyboard: [[
        { text: '✅ Sí', callback_data: `si:${p.id}` },
        { text: '✖️ No', callback_data: `no:${p.id}` },
      ]],
    },
  })
}

// -------------------------------------------------------------
// Órdenes fijas: al instante y sin IA
// -------------------------------------------------------------
const AYUDA = `Puedes escribirme como hablas:
• ¿Qué tenemos para hoy?
• Dame la ficha del 42
• ¿Qué se habló con Dental Smile?
• ¿Quién respondió esta semana?
• Ya llamé al 42, le interesa, márcalo hecho
• Pasa el seguimiento del 15 a mañana

Órdenes rápidas (sin esperar):
/hoy · /manana · /vencidos · /estado
/lead 42 (o escribe solo el número)
/nuevo para empezar una conversación nueva

Lo que cambie en el CRM te lo pregunto antes con un botón.`

const SOLO_HOY = /^\/?(hoy|qu[eé] (tenemos|hay|toca)( para)? hoy)\s*[?¿!.]*$/i
const SOLO_MANANA = /^\/?(ma[ñn]ana|qu[eé] (tenemos|hay|toca)( para)? ma[ñn]ana)\s*[?¿!.]*$/i
const FICHA = /^(?:\/lead(?:@\w+)?\s+|ficha\s+(?:del?\s+)?|lead\s+)?#?(\d{1,6}|[A-Z0-9]{2,4}-[A-Z]{2}-\d{1,6}(?:-[RWE])?)\s*$/i

/** Devuelve la respuesta si el mensaje es una orden fija; null si no. */
async function ordenFija(db: SupabaseClient, texto: string): Promise<string | null> {
  const t = texto.trim()
  const orden = t.split(/\s|@/)[0].toLowerCase()

  if (orden === '/start' || orden === '/ayuda' || orden === '/help') return AYUDA
  if (SOLO_HOY.test(t)) return textoPlan(await planDelDia(db, hoyLocal()))
  if (SOLO_MANANA.test(t)) return textoPlan(await planDelDia(db, sumarDias(hoyLocal(), 1)))
  if (orden === '/vencidos') return textoVencidos(await planDelDia(db, hoyLocal()))
  if (orden === '/estado') return textoEstado(await estadoEmbudo(db))
  if (orden === '/lead' && !FICHA.test(t)) return 'Dime el número: /lead 42'
  const m = t.match(FICHA)
  if (m) return textoFicha(await fichaLead(db, m[1]))
  return null
}

// -------------------------------------------------------------
// Memoria corta de la conversación
// -------------------------------------------------------------
async function historial(db: SupabaseClient): Promise<Anthropic.Beta.BetaMessageParam[]> {
  // Lo de las últimas 6 horas, hasta el último /nuevo: lo bastante para
  // «¿y su teléfono?», sin arrastrar conversaciones de otros días.
  const desde = new Date(Date.now() - 6 * 3600e3).toISOString()
  const { data } = await db.from('telegram_bot_mensajes').select('rol, texto')
    .gte('created_at', desde).order('id', { ascending: false }).limit(16)
  const filas = (data ?? []).reverse()
  const corte = filas.map((f) => f.texto).lastIndexOf('/nuevo')
  const utiles = filas.slice(corte + 1)
  // Tiene que empezar por Juan y alternar; se juntan los seguidos del mismo rol.
  const salida: Anthropic.Beta.BetaMessageParam[] = []
  for (const f of utiles) {
    const rol = f.rol as 'user' | 'assistant'
    if (!salida.length && rol !== 'user') continue
    const ultimo = salida[salida.length - 1]
    if (ultimo?.role === rol) ultimo.content = `${ultimo.content}\n\n${f.texto}`
    else salida.push({ role: rol, content: f.texto })
  }
  // Y tiene que terminar en el bot: la pregunta nueva la añade preguntarAClaude.
  if (salida.length && salida[salida.length - 1].role === 'user') salida.pop()
  return salida
}

async function guardar(db: SupabaseClient, rol: 'user' | 'assistant', texto: string, updateId?: number) {
  return await db.from('telegram_bot_mensajes').insert({ rol, texto, update_id: updateId ?? null })
}

// -------------------------------------------------------------
// Atender un mensaje o un botón
// -------------------------------------------------------------
// deno-lint-ignore no-explicit-any
async function atender(db: SupabaseClient, update: any) {
  // Botones «Sí / No»
  const cb = update.callback_query
  if (cb) {
    if (String(cb.message?.chat?.id) !== String(config!.chat_id)) return
    const [respuesta, id] = String(cb.data ?? '').split(':')
    await tg('answerCallbackQuery', { callback_query_id: cb.id })
    if (!id) return
    const texto = respuesta === 'si' ? await ejecutar(db, id) : await cancelar(db, id)
    await tg('editMessageText', {
      chat_id: config!.chat_id, message_id: cb.message.message_id, text: texto, disable_web_page_preview: true,
    })
    await guardar(db, 'assistant', texto)
    return
  }

  const msg = update.message
  if (!msg) return
  if (String(msg.chat?.id) !== String(config!.chat_id)) {
    console.warn('Mensaje de un chat ajeno, ignorado:', msg.chat?.id)
    return
  }
  const texto: string = (msg.text ?? '').trim()
  if (!texto) {
    await enviar('Por ahora solo entiendo texto. Escríbeme la pregunta.')
    return
  }

  // Telegram reintenta si tardamos: el update_id único evita contestar dos veces.
  const { error: repetido } = await guardar(db, 'user', texto, update.update_id)
  if (repetido) {
    if (repetido.code === '23505') return
    throw repetido
  }

  if (/^\/nuevo\b/i.test(texto)) {
    await enviar('Listo, empezamos de cero. ¿Qué necesitas?')
    return
  }

  const fija = await ordenFija(db, texto)
  if (fija) {
    await enviar(fija)
    await guardar(db, 'assistant', fija)
    return
  }

  if (!config!.anthropic) {
    await enviar('Para preguntas libres falta conectar Claude (la clave de Anthropic en Vault). Mientras, usa las órdenes:\n\n' + AYUDA)
    return
  }

  await tg('sendChatAction', { chat_id: config!.chat_id, action: 'typing' })
  // «Escribiendo…» dura 5 s; se repite mientras Claude piensa.
  const escribiendo = setInterval(() => tg('sendChatAction', { chat_id: config!.chat_id, action: 'typing' }), 4500)
  try {
    const previo = await historial(db)
    const { texto: respuesta, propuestas } = await preguntarAClaude(db, config!.anthropic, previo, texto)
    clearInterval(escribiendo)
    await enviar(respuesta)
    await guardar(db, 'assistant', respuesta)
    for (const p of propuestas) await enviarPropuesta(p)
  } finally {
    clearInterval(escribiendo)
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok')

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  let cfg: Config
  try {
    cfg = await leerConfig(db)
  } catch (e) {
    console.error('Sin configuración del bot', e)
    return new Response('sin configuracion', { status: 500 })
  }
  if (!cfg.token || !cfg.chat_id || !cfg.secreto) return new Response('sin configuracion', { status: 500 })
  if (req.headers.get('x-telegram-bot-api-secret-token') !== cfg.secreto) {
    return new Response('no', { status: 401 })
  }

  let update: unknown
  try {
    update = await req.json()
  } catch {
    return new Response('cuerpo ilegible', { status: 400 })
  }

  EdgeRuntime.waitUntil((async () => {
    try {
      await atender(db, update)
    } catch (e) {
      console.error('Error atendiendo a Telegram', e)
      await enviar(`⚠️ Algo falló al contestarte: ${(e as Error).message ?? e}`).catch(() => {})
    }
  })())

  return new Response('ok')
})
