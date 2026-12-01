import type { Lead, Proyecto } from '@/types'
import type { Propuesta } from '@/services/propuestasService'
import { ENLACES_PROYECTO, ESTADO_RECOPILACION, ETAPA_PROYECTO_META, TIPO_PROYECTO_LABEL } from '@/lib/proyectos'

/**
 * La ficha del proyecto en Markdown, para pegarla al abrir la carpeta del
 * proyecto (un README, o el primer mensaje a Claude) y empezar a construir
 * sin volver al CRM a buscar datos.
 *
 * Lleva lo que hace falta para construir y nada de dinero: precio, cobros y
 * montos de propuestas se quedan en el CRM, porque este texto acaba en
 * repositorios y chats.
 */

const conHttp = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`)

function dominioDe(web: string): string {
  try {
    return new URL(conHttp(web.trim())).hostname.replace(/^www\./i, '')
  } catch {
    return web.trim()
  }
}

const fecha = (iso?: string) =>
  iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }) : undefined

const unicos = (xs: (string | undefined)[]) => Array.from(new Set(xs.map((x) => x?.trim()).filter(Boolean) as string[]))

/** «Clínica Dental Sonrisa» → «clinica-dental-sonrisa»: nombre sugerido de carpeta. */
export function slugCarpeta(texto: string): string {
  return texto
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'proyecto'
}

export function fichaProyectoMarkdown(p: Proyecto, lead?: Lead | null, propuestas: Propuesta[] = []): string {
  const l: string[] = []
  const linea = (label: string, valor?: string | number | null) => {
    if (valor !== undefined && valor !== null && String(valor).trim() !== '') l.push(`- **${label}:** ${valor}`)
  }
  const seccion = (titulo: string) => { l.push('', `## ${titulo}`) }

  l.push(`# ${p.nombre}`)
  l.push('', '> Ficha copiada del CRM de JD Developer. La versión al día está en el CRM.')

  seccion('Identificación')
  linea('Código del cliente', lead?.codigo)
  linea('ID del proyecto', p.id)
  linea('ID del lead', p.leadId)
  linea('Carpeta sugerida', `${lead?.codigo ? `${lead.codigo.toLowerCase()}-` : ''}${slugCarpeta(lead?.empresa || p.nombre)}`)

  seccion('Proyecto')
  linea('Tipo', p.tipo ? TIPO_PROYECTO_LABEL[p.tipo] ?? p.tipo : 'Sin definir')
  linea('Plataforma', p.plataforma ?? 'Sin definir')
  linea('Fase', `${ETAPA_PROYECTO_META[p.etapa]?.label ?? p.etapa}${p.enPausa ? ' (en pausa)' : ''}`)
  linea('Inicio', fecha(p.fechaInicio))
  linea('Entrega prevista', fecha(p.fechaEntregaPrevista))
  linea('Rondas de revisión', `${p.rondasUsadas} de ${p.rondasIncluidas} usadas`)
  linea('Responsable', p.responsable)

  if (lead) {
    seccion('Cliente')
    linea('Empresa', lead.empresa)
    linea('Sector', lead.nicho || lead.categoria)
    linea('Contacto', lead.cargo)
    linea('Ubicación', unicos([lead.direccion, lead.ciudad, lead.pais]).join(', '))
    linea('Idioma', lead.idioma)
    for (const e of unicos([lead.email, ...(lead.emails ?? [])])) linea('Correo', e)
    for (const t of unicos([lead.telefono, lead.telefono2, ...(lead.telefonos ?? [])])) linea('Teléfono', t)
    linea('WhatsApp', lead.whatsapp)
    if (lead.web) {
      linea('Web actual', conHttp(lead.web.trim()))
      linea('Dominio', dominioDe(lead.web))
    }
    linea('Google Maps', lead.googleMaps)
    linea('Instagram', lead.instagram)
    linea('Facebook', lead.facebook)
    linea('LinkedIn', lead.linkedin)
    linea('TikTok', lead.tiktok)
    linea('YouTube', lead.youtube)
  }

  const paginas = p.paginas.length ? p.paginas : []
  if (paginas.length || p.numPaginas) {
    seccion(`Páginas${p.numPaginas ? ` (${p.numPaginas})` : ''}`)
    for (const x of paginas) l.push(`- ${x}`)
  }

  if (p.funcionalidades.length) {
    seccion('Funcionalidades')
    for (const x of p.funcionalidades) l.push(`- ${x}`)
  }

  if (p.alcance?.trim()) { seccion('Alcance'); l.push(p.alcance.trim()) }
  if (p.fueraAlcance?.trim()) { seccion('Fuera de alcance'); l.push(p.fueraAlcance.trim()) }

  if (p.referencias.length) {
    seccion('Referencias')
    for (const r of p.referencias) l.push(`- ${r.url}${r.nota ? ` — ${r.nota}` : ''}`)
  }

  const enlaces = ENLACES_PROYECTO.filter((e) => p.enlaces[e.key])
  if (enlaces.length) {
    seccion('Enlaces')
    for (const e of enlaces) linea(e.label, p.enlaces[e.key])
  }

  const material = [...p.checklist, ...p.accesos]
  if (material.length) {
    seccion('Material y accesos')
    for (const m of p.checklist) l.push(`- [${m.estado === 'recibido' ? 'x' : ' '}] ${m.label} — ${ESTADO_RECOPILACION[m.estado]?.label ?? m.estado}`)
    // Solo dónde está cada acceso: las contraseñas nunca pasan por el CRM.
    for (const a of p.accesos) l.push(`- [${a.estado === 'recibido' ? 'x' : ' '}] ${a.label}${a.donde ? ` (${a.donde})` : ''} — ${ESTADO_RECOPILACION[a.estado]?.label ?? a.estado}`)
  }

  if (propuestas.length) {
    seccion('Propuestas enviadas')
    for (const pr of propuestas) {
      l.push(`- ${pr.titulo} · ${fecha(pr.enviadaEn) ?? ''}${pr.url ? ` · ${pr.url}` : ''}${pr.archivoNombre ? ` · archivo: ${pr.archivoNombre}` : ''}`)
      if (pr.notas?.trim()) l.push(`  ${pr.notas.trim().replace(/\n/g, '\n  ')}`)
    }
  }

  if (p.notas?.trim()) { seccion('Notas del proyecto'); l.push(p.notas.trim()) }
  if (lead?.notas?.trim()) { seccion('Notas del lead'); l.push(lead.notas.trim()) }

  return l.join('\n') + '\n'
}
