// Consultas al CRM que usa el bot. Las mismas sirven a las órdenes fijas
// (/hoy, /lead 42) y a las herramientas de Claude, para que las dos digan lo
// mismo. Todo aquí LEE; los cambios están en `acciones.ts` y solo se aplican
// tras el «Sí» de Juan.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

export const ZONA = 'America/Santo_Domingo' // la de zona_crm(); sin horario de verano
export const CRM = 'https://workspace.jddeveloper.com'

// deno-lint-ignore no-explicit-any
type Fila = Record<string, any>

export function hoyLocal(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(new Date())
}

export function sumarDias(fecha: string, n: number): string {
  const d = new Date(`${fecha}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function horaLocal(iso: string): string {
  return new Intl.DateTimeFormat('es-DO', {
    timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(iso))
}

export function fechaLarga(fecha: string): string {
  return new Intl.DateTimeFormat('es-DO', {
    timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long',
  }).format(new Date(`${fecha}T12:00:00Z`))
}

const inicioDia = (fecha: string) => `${fecha}T00:00:00-04:00`

function enlaceLead(id: string) {
  return `${CRM}/leads?lead=${id}`
}

/** Lo justo de un lead para listas: número, código, empresa y cómo contactarlo. */
const LEAD_CORTO = 'id, numero, codigo, empresa, estado, telefono, whatsapp, email, ciudad'

async function leadsPorId(db: SupabaseClient, ids: string[]): Promise<Map<string, Fila>> {
  const unicos = [...new Set(ids.filter(Boolean))]
  if (!unicos.length) return new Map()
  const { data, error } = await db.from('leads').select(LEAD_CORTO).in('id', unicos)
  if (error) throw error
  return new Map((data ?? []).map((l) => [l.id, l]))
}

// -------------------------------------------------------------
// Plan del día
// -------------------------------------------------------------
export async function planDelDia(db: SupabaseClient, fecha = hoyLocal()) {
  const hoy = hoyLocal()
  const manana = sumarDias(fecha, 1)

  const [eventos, seguimientos, metas, tareas] = await Promise.all([
    db.from('eventos')
      .select('id, titulo, descripcion, inicio, fin, todo_el_dia, tipo, estado, accion, mensaje, enlace, lead_id')
      .is('deleted_at', null)
      .neq('estado', 'cancelado')
      .gte('inicio', inicioDia(fecha))
      .lt('inicio', inicioDia(manana))
      .order('inicio'),
    // Lo que toca ese día; si es hoy, también lo atrasado (como «Mi día»).
    (() => {
      const q = db.from('follow_ups_agenda')
        .select('id, lead_id, fecha_programada, hora, tipo, nota, prioridad, resultado_esperado, lead_empresa')
        .order('fecha_programada').order('hora', { nullsFirst: false })
      return fecha === hoy ? q.lte('fecha_programada', fecha) : q.eq('fecha_programada', fecha)
    })(),
    db.from('goals')
      .select('id, nombre, momento, tipo, target, valor_actual, unidad')
      .eq('periodo', 'dia').is('deleted_at', null)
      .lte('fecha_inicio', fecha).gte('fecha_fin', fecha)
      .order('orden'),
    db.from('tasks')
      .select('id, titulo, vencimiento, prioridad, lead_id')
      .is('deleted_at', null).eq('completada', false)
      .gte('vencimiento', inicioDia(fecha)).lt('vencimiento', inicioDia(manana))
      .order('vencimiento'),
  ])
  for (const r of [eventos, seguimientos, metas, tareas]) if (r.error) throw r.error

  const segs = seguimientos.data ?? []
  const leads = await leadsPorId(db, [
    ...segs.map((s) => s.lead_id),
    ...(eventos.data ?? []).map((e) => e.lead_id),
  ])

  const conLead = (leadId: string | null) => {
    const l = leadId ? leads.get(leadId) : undefined
    return l ? { numero: l.numero, codigo: l.codigo, empresa: l.empresa, telefono: l.whatsapp || l.telefono, enlace: enlaceLead(l.id) } : null
  }

  const deHoy = segs.filter((s) => s.fecha_programada === fecha)
  const atrasados = segs.filter((s) => s.fecha_programada < fecha)

  return {
    fecha,
    es_hoy: fecha === hoy,
    citas: (eventos.data ?? []).map((e) => ({
      id: e.id,
      hora: e.todo_el_dia ? 'todo el día' : horaLocal(e.inicio),
      titulo: e.titulo,
      tipo: e.accion ?? e.tipo,
      estado: e.estado,
      descripcion: e.descripcion ?? undefined,
      mensaje_preparado: e.mensaje ?? undefined,
      enlace_reunion: e.enlace ?? undefined,
      lead: conLead(e.lead_id),
    })),
    seguimientos_de_hoy: deHoy.map((s) => ({
      id: s.id, tipo: s.tipo, hora: s.hora?.slice(0, 5), nota: s.nota ?? undefined,
      prioridad: s.prioridad ?? undefined, lead: conLead(s.lead_id),
    })),
    atrasados_total: atrasados.length,
    // Los más viejos primero: son los que más se enfrían.
    atrasados: atrasados.slice(0, 15).map((s) => ({
      id: s.id, tipo: s.tipo, programado: s.fecha_programada, nota: s.nota ?? undefined,
      lead: conLead(s.lead_id),
    })),
    metas: (metas.data ?? []).map((m) => ({
      nombre: m.nombre, momento: m.momento ?? undefined,
      avance: m.tipo === 'toggle' ? (Number(m.valor_actual) >= 1 ? 'hecha' : 'pendiente')
        : `${Number(m.valor_actual)}/${Number(m.target)}${m.unidad ? ' ' + m.unidad : ''}`,
    })),
    tareas: (tareas.data ?? []).map((t) => ({
      id: t.id, titulo: t.titulo, hora: horaLocal(t.vencimiento), prioridad: t.prioridad ?? undefined,
    })),
  }
}

// -------------------------------------------------------------
// Encontrar un lead por número, código o nombre
// -------------------------------------------------------------
/** Quita lo que rompería un filtro `or()` de PostgREST. */
function limpiar(texto: string) {
  return texto.replace(/[,()*%\\]/g, ' ').trim()
}

export async function buscarLeads(db: SupabaseClient, texto: string, limite = 8) {
  const t = limpiar(texto)
  if (!t) return []
  let q = db.from('leads').select(`${LEAD_CORTO}, nicho, ultimo_contacto_en, proximo_seguimiento`)
    .is('deleted_at', null).limit(Math.min(limite, 20))
  const num = t.replace(/^#/, '')
  if (/^\d+$/.test(num)) {
    q = q.or(`numero.eq.${Number(num)},telefono.ilike.%${num}%,whatsapp.ilike.%${num}%`)
  } else {
    q = q.or([
      `empresa.ilike.%${t}%`, `codigo.ilike.%${t}%`, `ciudad.ilike.%${t}%`,
      `email.ilike.%${t}%`, `nicho.ilike.%${t}%`,
    ].join(','))
  }
  const { data, error } = await q.order('updated_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map((l) => ({
    numero: l.numero, codigo: l.codigo, empresa: l.empresa, etapa: l.estado, ciudad: l.ciudad,
    telefono: l.whatsapp || l.telefono, email: l.email,
    ultimo_contacto: l.ultimo_contacto_en?.slice(0, 10), enlace: enlaceLead(l.id),
  }))
}

/** «42», «#42», «DEN-UT-0042-R» o un nombre. Devuelve el id o la lista de candidatos. */
async function resolverLead(db: SupabaseClient, ref: string): Promise<{ id?: string; candidatos?: Fila[] }> {
  const r = ref.trim().replace(/^#/, '')
  // El número basta; del código (DEN-UT-0042-R) también se saca el número.
  const delCodigo = r.match(/^[A-Z0-9]{2,4}-[A-Z]{2}-(\d+)(?:-[RWE])?$/i)?.[1]
  const numero = /^\d{1,6}$/.test(r) ? Number(r) : delCodigo ? Number(delCodigo) : null
  if (numero !== null) {
    const { data } = await db.from('leads').select('id').eq('numero', numero).maybeSingle()
    if (data) return { id: data.id }
  }
  const candidatos = await buscarLeads(db, r, 6)
  if (candidatos.length === 1) {
    const { data } = await db.from('leads').select('id').eq('numero', candidatos[0].numero).single()
    return { id: data?.id }
  }
  return { candidatos }
}

// -------------------------------------------------------------
// Ficha completa
// -------------------------------------------------------------
export async function fichaLead(db: SupabaseClient, ref: string) {
  const { id, candidatos } = await resolverLead(db, ref)
  if (!id) {
    return candidatos?.length
      ? { encontrado: false as const, aviso: 'Hay varios leads que encajan; di cuál (por número).', candidatos }
      : { encontrado: false as const, candidatos: [] as Fila[], aviso: `No encuentro ningún lead con «${ref}».` }
  }

  const { data: leadFila, error } = await db.from('leads').select(
    'id, numero, codigo, empresa, nicho, categoria, ciudad, pais, direccion, telefono, telefono_2, whatsapp, ' +
    'whatsapp_estado, email, emails, web, instagram, facebook, linkedin, google_maps, rating_google, num_resenas, ' +
    'estado, prioridad, canal_principal, valor_estimado, probabilidad, notas, diagnostico_ia, score, score_manual, ' +
    'me_gusta, descartado, origen, referido_por, idioma, touch_actual, primer_contacto_en, ultimo_contacto_en, ' +
    'ultimo_contacto_tipo, ultimo_contacto_resultado, respondio_en, proximo_seguimiento, motivo_cierre, created_at',
  ).eq('id', id).single()
  if (error) throw error
  // El select va en varias líneas y supabase-js no sabe tiparlo: se trata como fila genérica.
  const l = leadFila as unknown as Fila

  const ahora = new Date().toISOString()
  const [toques, notas, contactos, citas, correosIn, correosOut, proyectos] = await Promise.all([
    db.from('follow_ups')
      .select('id, fecha_programada, hora, tipo, estado, resultado, nota, detalle, completed_at, duracion_seg, ' +
        'animo, interes, tipo_proyecto, objecion, aprendizaje, atendio')
      .eq('lead_id', id).is('deleted_at', null).order('orden', { ascending: false }).limit(12),
    db.from('notes').select('contenido, autor, created_at')
      .eq('lead_id', id).is('deleted_at', null).order('created_at', { ascending: false }).limit(6),
    db.from('contacts').select('nombre, cargo, email, telefono, tipo, notas').eq('lead_id', id).is('deleted_at', null),
    db.from('eventos').select('id, titulo, inicio, todo_el_dia, accion, tipo, estado')
      .eq('lead_id', id).is('deleted_at', null).gte('inicio', ahora).neq('estado', 'cancelado')
      .order('inicio').limit(5),
    db.from('inbox_messages').select('asunto, cuerpo, created_at, leido')
      .eq('lead_id', id).order('created_at', { ascending: false }).limit(3),
    db.from('outreach_messages').select('asunto, cuerpo, status, sent_at, next_send_at, toque')
      .eq('lead_id', id).order('created_at', { ascending: false }).limit(3),
    db.from('proyectos').select('nombre, etapa, en_pausa, precio, moneda, fecha_entrega_prevista')
      .eq('lead_id', id).is('deleted_at', null),
  ])

  const corto = (s: string | null | undefined, n: number) =>
    s ? (s.length > n ? s.slice(0, n) + '…' : s) : undefined
  const listaToques = (toques.data ?? []) as unknown as Fila[]

  return {
    encontrado: true as const,
    aviso: undefined,
    candidatos: undefined,
    lead: {
      ...l,
      diagnostico_ia: corto(l.diagnostico_ia, 600),
      notas: corto(l.notas, 1200),
      enlace: enlaceLead(l.id),
    } as Fila,
    seguimiento_pendiente: listaToques.find((t) => t.estado === 'pendiente') ?? null,
    historial: listaToques.filter((t) => t.estado !== 'pendiente').map((t) => ({
      ...t, nota: corto(t.nota, 300), detalle: corto(t.detalle, 300),
    }) as Fila),
    notas: (notas.data ?? []).map((n) => ({ ...n, contenido: corto(n.contenido, 500) })),
    contactos: contactos.data ?? [],
    proximas_citas: (citas.data ?? []).map((c) => ({
      ...c, cuando: `${c.inicio.slice(0, 10)} ${c.todo_el_dia ? '' : horaLocal(c.inicio)}`.trim(),
    })),
    correos_recibidos: (correosIn.data ?? []).map((m) => ({ ...m, cuerpo: corto(m.cuerpo, 500) })),
    correos_enviados: (correosOut.data ?? []).map((m) => ({ ...m, cuerpo: corto(m.cuerpo, 300) })),
    proyectos: proyectos.data ?? [],
  }
}

// -------------------------------------------------------------
// Estado del embudo
// -------------------------------------------------------------
const ETAPAS = ['nuevo', 'contactado', 'seguimiento', 'respondio', 'reunion', 'propuesta', 'negociacion', 'ganado', 'perdido']

export async function estadoEmbudo(db: SupabaseClient) {
  const hoy = hoyLocal()
  const hace7 = new Date(Date.now() - 7 * 864e5).toISOString()
  const porEtapa = await Promise.all(ETAPAS.map((e) =>
    db.from('leads').select('id', { count: 'exact', head: true }).is('deleted_at', null).eq('estado', e)))
  const [atrasados, respondieron, sinLeer, contactados7] = await Promise.all([
    db.from('follow_ups_agenda').select('id', { count: 'exact', head: true }).lt('fecha_programada', hoy),
    db.from('leads').select('numero, empresa, estado, respondio_en').is('deleted_at', null)
      .gte('respondio_en', hace7).order('respondio_en', { ascending: false }).limit(10),
    db.from('inbox_messages').select('id', { count: 'exact', head: true }).eq('leido', false).not('lead_id', 'is', null),
    db.from('follow_ups').select('id', { count: 'exact', head: true }).eq('estado', 'completado').gte('completed_at', hace7),
  ])
  return {
    leads_por_etapa: Object.fromEntries(ETAPAS.map((e, i) => [e, porEtapa[i].count ?? 0])),
    seguimientos_atrasados: atrasados.count ?? 0,
    contactos_hechos_ultimos_7_dias: contactados7.count ?? 0,
    respondieron_ultimos_7_dias: (respondieron.data ?? []).map((l) => ({
      numero: l.numero, empresa: l.empresa, etapa: l.estado, cuando: l.respondio_en?.slice(0, 10),
    })),
    correos_de_leads_sin_leer: sinLeer.count ?? 0,
  }
}

// -------------------------------------------------------------
// Agenda de varios días
// -------------------------------------------------------------
export async function agenda(db: SupabaseClient, desde: string, hasta: string) {
  const fin = sumarDias(hasta, 1)
  const [ev, segs] = await Promise.all([
    db.from('eventos').select('id, titulo, inicio, todo_el_dia, accion, tipo, estado, lead_id')
      .is('deleted_at', null).neq('estado', 'cancelado')
      .gte('inicio', inicioDia(desde)).lt('inicio', inicioDia(fin)).order('inicio').limit(60),
    db.from('follow_ups_agenda').select('id, lead_id, fecha_programada, hora, tipo, nota')
      .gte('fecha_programada', desde).lte('fecha_programada', hasta).order('fecha_programada').limit(80),
  ])
  if (ev.error) throw ev.error
  if (segs.error) throw segs.error
  const leads = await leadsPorId(db, [...(ev.data ?? []).map((e) => e.lead_id), ...(segs.data ?? []).map((s) => s.lead_id)])
  const quien = (id: string | null) => {
    const l = id ? leads.get(id) : undefined
    return l ? `#${l.numero} ${l.empresa}` : undefined
  }
  return {
    desde, hasta,
    citas: (ev.data ?? []).map((e) => ({
      id: e.id, dia: new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(new Date(e.inicio)),
      hora: e.todo_el_dia ? 'todo el día' : horaLocal(e.inicio), titulo: e.titulo,
      tipo: e.accion ?? e.tipo, estado: e.estado, lead: quien(e.lead_id),
    })),
    seguimientos: (segs.data ?? []).map((s) => ({
      id: s.id, dia: s.fecha_programada, hora: s.hora?.slice(0, 5), tipo: s.tipo, nota: s.nota, lead: quien(s.lead_id),
    })),
  }
}

// =============================================================
// Textos para las órdenes fijas
// =============================================================
const ICONO: Record<string, string> = {
  llamada: '📞', llamada_whatsapp: '📞', whatsapp: '💬', email: '✉️', correo: '✉️',
  reunion: '🤝', videollamada: '🎥', linkedin: '🔗', instagram: '📸', sms: '💬',
}
const icono = (t?: string) => ICONO[t ?? ''] ?? '📌'

type Plan = Awaited<ReturnType<typeof planDelDia>>

export function textoPlan(p: Plan): string {
  const l: string[] = []
  const titulo = p.es_hoy ? `Hoy, ${fechaLarga(p.fecha)}` : fechaLarga(p.fecha)
  l.push(`🗓️ ${titulo[0].toUpperCase()}${titulo.slice(1)}`)

  if (p.citas.length) {
    l.push('', '⏰ Citas')
    for (const c of p.citas) {
      const quien = c.lead ? ` · #${c.lead.numero} ${c.lead.empresa}` : ''
      l.push(`${c.hora} ${icono(c.tipo)} ${c.titulo}${quien}${c.estado === 'hecho' ? ' ✅' : ''}`)
    }
  }
  if (p.seguimientos_de_hoy.length) {
    l.push('', `📋 Seguimientos (${p.seguimientos_de_hoy.length})`)
    for (const s of p.seguimientos_de_hoy) {
      l.push(`${icono(s.tipo)} ${s.hora ? s.hora + ' ' : ''}#${s.lead?.numero} ${s.lead?.empresa ?? ''}${s.nota ? ' — ' + s.nota.slice(0, 60) : ''}`)
    }
  }
  if (p.tareas.length) {
    l.push('', '✔️ Tareas')
    for (const t of p.tareas) l.push(`${t.hora} ${t.titulo}`)
  }
  if (p.metas.length) {
    l.push('', '🎯 Metas del día')
    for (const m of p.metas) l.push(`• ${m.nombre} (${m.avance})`)
  }
  if (p.atrasados_total) {
    l.push('', `⚠️ Atrasados: ${p.atrasados_total}. Los más viejos:`)
    for (const s of p.atrasados.slice(0, 5)) {
      l.push(`${icono(s.tipo)} #${s.lead?.numero} ${s.lead?.empresa ?? ''} (desde ${s.programado.slice(5)})`)
    }
    l.push('Ver todos: /vencidos')
  }
  if (!p.citas.length && !p.seguimientos_de_hoy.length && !p.tareas.length && !p.metas.length && !p.atrasados_total) {
    l.push('', 'No hay nada agendado. 🙌')
  }
  l.push('', 'Ficha de un lead: escribe su número (p. ej. 42).')
  return l.join('\n')
}

export function textoVencidos(p: Plan): string {
  if (!p.atrasados_total) return '✅ No hay seguimientos atrasados.'
  const l = [`⚠️ ${p.atrasados_total} seguimientos atrasados (los ${Math.min(15, p.atrasados_total)} más viejos):`, '']
  for (const s of p.atrasados) {
    l.push(`${icono(s.tipo)} #${s.lead?.numero} ${s.lead?.empresa ?? ''} · ${s.programado}${s.lead?.telefono ? ' · ' + s.lead.telefono : ''}`)
  }
  l.push('', `Todos en el CRM: ${CRM}/seguimientos`)
  return l.join('\n')
}

type Ficha = Awaited<ReturnType<typeof fichaLead>>

export function textoFicha(f: Ficha): string {
  if (!f.encontrado) {
    const l = [f.aviso]
    for (const c of f.candidatos ?? []) l.push(`• #${c.numero} ${c.empresa} (${c.ciudad ?? '—'}, ${c.etapa})`)
    return l.join('\n')
  }
  const d = f.lead
  const l: string[] = [`🏢 ${d.empresa}`, `🆔 ${d.codigo} · ${d.estado}${d.prioridad ? ' · prioridad ' + d.prioridad : ''}`]
  if (d.ciudad || d.pais) l.push(`📍 ${[d.ciudad, d.pais].filter(Boolean).join(', ')}`)
  if (d.whatsapp) l.push(`💬 ${d.whatsapp}${d.whatsapp_estado ? ' (' + d.whatsapp_estado + ')' : ''}`)
  if (d.telefono && d.telefono !== d.whatsapp) l.push(`📞 ${d.telefono}`)
  if (d.email) l.push(`✉️ ${d.email}`)
  if (d.web) l.push(`🌐 ${d.web}`)
  if (d.valor_estimado) l.push(`💰 ${d.valor_estimado}`)

  for (const c of f.contactos) {
    l.push(`👤 ${c.nombre}${c.cargo ? ' (' + c.cargo + ')' : ''}${c.telefono ? ' · ' + c.telefono : ''}`)
  }

  const p = f.seguimiento_pendiente
  if (p) l.push('', `⏭️ Próximo: ${icono(p.tipo)} ${p.tipo} el ${p.fecha_programada}${p.hora ? ' ' + p.hora.slice(0, 5) : ''}${p.nota ? ' — ' + p.nota : ''}`)
  for (const c of f.proximas_citas) l.push(`⏰ ${c.cuando} ${icono(c.accion ?? c.tipo)} ${c.titulo}`)

  if (f.historial.length) {
    l.push('', '📜 Lo último')
    for (const t of f.historial.slice(0, 5)) {
      const fecha = (t.completed_at ?? t.fecha_programada).slice(0, 10)
      const extra = [t.resultado, t.interes, t.objecion ? 'objeción: ' + t.objecion : null].filter(Boolean).join(', ')
      const texto = t.nota || t.detalle || t.aprendizaje
      l.push(`${fecha} ${icono(t.tipo)} ${t.tipo}${extra ? ' (' + extra + ')' : ''}${texto ? ' — ' + String(texto).slice(0, 120) : ''}`)
    }
  }
  if (f.notas.length) {
    l.push('', '📝 Notas')
    for (const n of f.notas.slice(0, 3)) l.push(`${n.created_at.slice(0, 10)} — ${String(n.contenido).slice(0, 160)}`)
  } else if (d.notas) {
    l.push('', `📝 ${String(d.notas).slice(0, 300)}`)
  }
  if (f.correos_recibidos.length) {
    const m = f.correos_recibidos[0]
    l.push('', `📥 Último correo suyo (${m.created_at.slice(0, 10)}): ${m.asunto ?? ''}`)
  }
  for (const pr of f.proyectos) l.push(`🛠️ Proyecto: ${pr.nombre} · ${pr.etapa}${pr.en_pausa ? ' (en pausa)' : ''}`)

  l.push('', `👉 ${d.enlace}`)
  return l.join('\n')
}

export function textoEstado(e: Awaited<ReturnType<typeof estadoEmbudo>>): string {
  const et = e.leads_por_etapa
  const l = [
    '📊 Embudo',
    `Nuevos ${et.nuevo} · Contactados ${et.contactado} · Seguimiento ${et.seguimiento}`,
    `Respondieron ${et.respondio} · Reunión ${et.reunion} · Propuesta ${et.propuesta} · Negociación ${et.negociacion}`,
    `Ganados ${et.ganado} · Perdidos ${et.perdido}`,
    '',
    `✅ Contactos hechos en 7 días: ${e.contactos_hechos_ultimos_7_dias}`,
    `⚠️ Seguimientos atrasados: ${e.seguimientos_atrasados}`,
    `📥 Correos de leads sin leer: ${e.correos_de_leads_sin_leer}`,
  ]
  if (e.respondieron_ultimos_7_dias.length) {
    l.push('', '🔥 Respondieron esta semana')
    for (const r of e.respondieron_ultimos_7_dias) l.push(`• #${r.numero} ${r.empresa} (${r.cuando})`)
  }
  return l.join('\n')
}
