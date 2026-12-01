import { useState, useEffect } from 'react'
import { X, Mail, MessageCircle, Globe, MapPin, Phone, Edit3, GitBranch, Briefcase, User, Flag, Instagram, Facebook, Linkedin, Tag, Sparkles, Loader2, Plus, Trash2, Pencil, Users, MessageSquare, Star, ThumbsUp, ThumbsDown, Calendar, Clock, Gauge, Youtube, Twitter, Music2, Pin, Copy, Check, PhoneCall } from 'lucide-react'
import { Drawer } from '@/components/ui/Modal'
import { Button, Badge, Skeleton } from '@/components/ui'
import { scoreColor, formatCurrency, initials, stringToColor, cn, htmlToText, copiarAlPortapapeles } from '@/lib/utils'
import { PIPELINE_STAGES } from '@/lib/config'
import { leadsService } from '@/services/leadsService'
import { useLeadsStore } from '@/store/leadsStore'
import { useContacts, useCreateContact, useUpdateContact, useDeleteContact, useNotes, useCreateNote, useUpdateNote, useDeleteNote, useMessages } from '@/hooks/useData'
import { EnlaceMapa, type FichaMapa } from '@/components/ui/MapaVisor'
import { NewMessageModal } from '@/features/messages/NewMessageModal'
import { AccionesLead } from './acciones/AccionesLead'
import { HistorialLead } from './acciones/HistorialLead'
import { OpportunityEditor } from '@/features/pipeline/OpportunityForm'
import { LeadProyectoTab } from '@/features/proyectos/LeadProyectoTab'
import { PropuestasLead } from '@/features/propuestas/PropuestasLead'
import toast from 'react-hot-toast'
import type { Lead, Contact, ContactType, Note, Channel } from '@/types'

import { situacionLead, textoUltimoContacto } from '@/lib/touches'
import { TIPO_META, today } from '@/lib/followUps'
import { avisoEnCola } from '@/lib/cola'
import { esperarContactos, motivoEnriquecimiento } from '@/lib/contactosWeb'
import { IDIOMAS, ORIGEN_META } from '@/lib/origen'

// Eran ocho pestañas. Quedan tres preguntas: ¿qué ha pasado? (Historial),
// ¿cómo lo contacto? (Datos) y ¿cuánto vale y quién es? (Negocio).
const TABS = ['Datos', 'Historial', 'Negocio'] as const

/** Formatea una fecha ISO o 'YYYY-MM-DD' de forma legible; devuelve el original si no parsea. */
function fmtFecha(v?: string): string {
  if (!v) return ''
  const d = new Date(v.length <= 10 ? v + 'T00:00:00' : v)
  if (isNaN(d.getTime())) return v
  return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' })
}

const channelIcon: Record<Channel, typeof Mail> = {
  email: Mail,
  whatsapp: MessageCircle,
  instagram: Instagram,
  linkedin: Linkedin,
  llamada: Phone,
  llamada_whatsapp: PhoneCall,
}

const TIPO_LABELS: Record<ContactType, string> = {
  principal: 'Principal', ventas: 'Ventas', soporte: 'Soporte',
  facturacion: 'Facturación', personal: 'Personal', otro: 'Otro',
}

export function LeadDrawer({
  lead, onClose, onEdit, onMoveStage,
}: {
  lead: Lead | null
  onClose: () => void
  onEdit: (l: Lead) => void
  onMoveStage: (id: string, estado: Lead['estado']) => void
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Datos')
  const [selectedEmail, setSelectedEmail] = useState<string | undefined>(undefined)
  const [analizando, setAnalizando] = useState(false)
  const [puntuando, setPuntuando] = useState(false)
  const [buscandoWeb, setBuscandoWeb] = useState(false)
  const [composeOpen, setComposeOpen] = useState(false)
  const patchLocal = useLeadsStore((s) => s.patchLocal)
  const toggleFavorito = useLeadsStore((s) => s.toggleFavorito)
  const toggleMeGusta = useLeadsStore((s) => s.toggleMeGusta)
  const toggleDescartado = useLeadsStore((s) => s.toggleDescartado)
  const updateLead = useLeadsStore((s) => s.updateLead)
  useEffect(() => { setSelectedEmail(undefined); setTab('Datos') }, [lead?.id])
  if (!lead) return null
  const sc = scoreColor(lead.score)
  const emailOptions = lead.emails && lead.emails.length > 1 ? lead.emails : undefined
  // Teléfonos distintos del principal (Apify devuelve `phone` + `phoneUnformatted`
  // + a veces varios más; ver migración 0025).
  const otrosTelefonos = (lead.telefonos ?? []).filter((t) => t !== lead.telefono)
  // Apify guarda el enlace real de la ficha en google_maps. Si el lead es
  // manual (o vino sin enlace) caemos a una busqueda por nombre + direccion,
  // que es lo que uno haria a mano.
  // Piezas de la dirección para el visor de mapa embebido (el enlace `cid`
  // de Apify no se puede meter en un iframe, hay que buscar por texto).
  const partesMapa = [lead.empresa, lead.direccion, lead.ciudad, lead.pais]
  // Lo que enseña el panel de la ficha: es lo que Apify ya guardó, no una
  // llamada a Google (ese panel lateral suyo no se puede embeber).
  const fichaMapa = {
    nombre: lead.empresa, categoria: lead.categoria, rating: lead.ratingGoogle,
    resenas: lead.numResenas, direccion: lead.direccion, telefono: lead.telefono, web: lead.web,
  }
  const mapsUrl = lead.googleMaps
    || (lead.empresa
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([lead.empresa, lead.direccion, lead.ciudad].filter(Boolean).join(' '))}`
        : undefined)
  const activeEmail = selectedEmail && emailOptions?.includes(selectedEmail) ? selectedEmail : (emailOptions?.[0] ?? lead.email)
  // Procedencia del WhatsApp (migración 0026). Sólo se guarda cuando la propia
  // empresa lo publica: nunca se deduce del teléfono, porque no hay forma
  // legítima de saber si un número tiene WhatsApp.
  const waHint = lead.whatsappSource === 'wa_link_web' ? 'publicado en su web'
    : lead.whatsappSource === 'apify_contacts' ? 'detectado por Apify'
    : lead.whatsappSource === 'wa_probe' ? 'verificado en WhatsApp'
    : lead.whatsappSource === 'manual' ? 'añadido a mano'
    : undefined

  // Qué teléfonos concretos tienen WhatsApp (migración 0035). Se compara por
  // dígitos porque el mismo número se guarda en formatos distintos según de
  // dónde venga ('+1 809-555-0000' vs '18095550000').
  const soloDigitos = (t?: string) => (t ?? '').replace(/\D/g, '')
  const digitosConWa = new Set((lead.whatsappNumeros ?? []).map(soloDigitos).filter(Boolean))
  const tieneWa = (t?: string) => digitosConWa.size > 0 && digitosConWa.has(soloDigitos(t))
  // `no_aparece` NO es «no tiene WhatsApp»: la privacidad del número puede
  // ocultarlo. Se dice lo que se sabe, no lo que se supone.
  const waEstadoHint = lead.whatsappEstado === 'no_aparece' ? 'no apareció al comprobarlo'
    : lead.whatsappEstado === 'sin_verificar' ? 'pendiente de comprobar'
    : undefined

  const analizarConIA = async () => {
    setAnalizando(true)
    try {
      const r = await leadsService.analizarLead({
        leadId: lead.id, empresa: lead.empresa, nicho: lead.nicho, web: lead.web, score: lead.score,
        pageSpeedMovil: lead.pageSpeedMovil, pageSpeedDesktop: lead.pageSpeedDesktop, tieneSSL: lead.tieneSSL,
        ratingGoogle: lead.ratingGoogle, numResenas: lead.numResenas, diagnosticoIA: lead.diagnosticoIA, notas: lead.notas,
      })
      if (r.encolado) {
        avisoEnCola('el análisis con IA')
        return
      }
      patchLocal(lead.id, {
        observacionesIA: r.observaciones, recomendacionesIA: r.recomendaciones,
        oportunidadesIA: r.oportunidades, erroresIA: r.errores,
      })
      toast.success('Análisis IA completado')
    } catch {
      toast.error('No se pudo analizar el lead')
    } finally {
      setAnalizando(false)
    }
  }

  const buscarEnWeb = async () => {
    setBuscandoWeb(true)
    try {
      await leadsService.buscarContactosWeb(lead.id)
      toast('Buscando correos y redes en su web…', { icon: '🔎' })
      await esperarContactos(lead.id, lead.empresa, lead)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo pedir la búsqueda')
    } finally {
      setBuscandoWeb(false)
    }
  }

  const puntuarIA = async () => {
    setPuntuando(true)
    try {
      const r = await leadsService.puntuarLead({
        leadId: lead.id, empresa: lead.empresa, nicho: lead.nicho, web: lead.web,
        pageSpeedMovil: lead.pageSpeedMovil, pageSpeedDesktop: lead.pageSpeedDesktop, tieneSSL: lead.tieneSSL,
        ratingGoogle: lead.ratingGoogle, numResenas: lead.numResenas,
      })
      if (r.encolado || r.scoreIA === null) {
        avisoEnCola('la puntuación con IA')
        return
      }
      patchLocal(lead.id, { scoreIA: r.scoreIA })
      toast.success(`Puntuación IA: ${r.scoreIA}/100`)
    } catch {
      toast.error('No se pudo calcular la puntuación IA')
    } finally {
      setPuntuando(false)
    }
  }

  return (
    <Drawer open={!!lead} onClose={onClose}>
      <div className="sticky top-0 z-10 border-b border-border bg-surface p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl text-sm font-bold text-white" style={{ background: stringToColor(lead.empresa) }}>
              {initials(lead.empresa)}
            </div>
            <div className="min-w-0">
              <h3 className="truncate font-semibold text-fg">{lead.empresa}</h3>
              <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
                {lead.codigo && (
                  <button
                    type="button"
                    onClick={() => copiarAlPortapapeles(lead.codigo!).then((ok) => ok && toast.success(`${lead.codigo} copiado`))}
                    className="shrink-0 rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] font-semibold tracking-wide text-fg hover:bg-primary-50 hover:text-primary-700 dark:hover:bg-primary-500/15"
                    title="Código del lead: nicho · zona · número · origen. Toca para copiarlo."
                  >
                    {lead.codigo}
                  </button>
                )}
                <span className="truncate">{lead.ciudad} · {lead.nicho}</span>
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button onClick={() => onEdit(lead)} className="btn-ghost h-10 w-10 p-0 text-muted" title="Editar datos del lead" aria-label="Editar lead">
              <Edit3 className="h-4 w-4" />
            </button>
            <button
              onClick={() => toggleFavorito(lead.id)}
              className={cn('btn-ghost h-10 w-10 p-0', lead.favorito ? 'text-amber-400' : 'text-muted/50')}
              title={lead.favorito ? 'Quitar de favoritos' : 'Marcar como favorito'}
            >
              <Star className={cn('h-4 w-4', lead.favorito && 'fill-amber-400')} />
            </button>
            <button
              onClick={() => toggleMeGusta(lead.id)}
              className={cn('btn-ghost h-10 w-10 p-0', lead.meGusta ? 'text-emerald-400' : 'text-muted/50')}
              title={lead.meGusta ? 'Quitar el me gusta' : 'Me gusta'}
            >
              <ThumbsUp className={cn('h-4 w-4', lead.meGusta && 'fill-emerald-400')} />
            </button>
            <button
              onClick={() => toggleDescartado(lead.id)}
              className={cn('btn-ghost h-10 w-10 p-0', lead.descartado ? 'text-rose-400' : 'text-muted/50')}
              title={lead.descartado ? 'Quitar el no me gusta' : 'No me gusta (lo manda al final)'}
            >
              <ThumbsDown className={cn('h-4 w-4', lead.descartado && 'fill-rose-400')} />
            </button>
            <button onClick={onClose} aria-label="Cerrar ficha" className="btn-ghost h-10 w-10 p-0"><X className="h-5 w-5" /></button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Badge>{PIPELINE_STAGES.find((s) => s.id === lead.estado)?.label}</Badge>
          {lead.valorEstimado ? <Badge className="bg-primary-50 text-primary-600 dark:bg-primary-400/15 dark:text-primary-300">{formatCurrency(lead.valorEstimado)}</Badge> : null}
          <span title="Puntuación del lead (IA + manual)"><Badge className={cn(sc.bg, sc.text)}>Puntuación {lead.score}</Badge></span>
          {lead.origen && (
            <span title={lead.referidoPor ? `Recomendado por ${lead.referidoPor}` : 'Por dónde llegó'}>
              <Badge className="bg-surface-2 text-muted">
                {ORIGEN_META[lead.origen]?.label ?? lead.origen}{lead.referidoPor ? ` · ${lead.referidoPor}` : ''}
              </Badge>
            </span>
          )}
        </div>
        {/* Pestañas dentro de la cabecera fija: así se puede cambiar de una a
            otra en cualquier momento, aunque se haya bajado mucho en la ficha. */}
        <div className="-mb-4 mt-3 flex gap-1 overflow-x-auto sin-barra sm:-mb-5" role="tablist">
          {TABS.map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={cn('shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors', tab === t ? 'border-primary-500 text-fg' : 'border-transparent text-muted hover:text-fg')}>
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Lo primero que se ve: qué toca y los botones para hacerlo. */}
      <div className="shrink-0 space-y-3 border-b border-border p-4 sm:px-5">
        <ProximoPaso lead={lead} />
        <AccionesLead lead={lead} />
        {/* Los accesos directos de antes: abrir su WhatsApp o escribirle un
            correo sin pasar por el asistente. */}
        {(lead.whatsapp || activeEmail) && (
          <div className="flex flex-wrap gap-2">
            {lead.whatsapp && (
              <a className="btn btn-outline h-8 px-3 text-xs" target="_blank" rel="noreferrer" href={`https://wa.me/${lead.whatsapp.replace(/\D/g, '')}`}>
                <MessageCircle className="h-3.5 w-3.5 text-emerald-600" /> Abrir WhatsApp
              </a>
            )}
            {activeEmail && (
              <button type="button" className="btn btn-outline h-8 px-3 text-xs" onClick={() => setComposeOpen(true)}>
                <Mail className="h-3.5 w-3.5" /> Escribir correo
              </button>
            )}
          </div>
        )}
      </div>


      <div className="p-4 sm:p-5">
        {tab === 'Historial' && (
          <div className="space-y-6">
            <HistorialLead leadId={lead.id} />
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Notas</p>
              <NotesTab leadId={lead.id} />
            </div>
          </div>
        )}
        {tab === 'Datos' && (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={puntuarIA} disabled={puntuando} title="Calcula solo la puntuación IA (llamada liviana)">
                {puntuando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Gauge className="h-3.5 w-3.5" />}
                {puntuando ? 'Puntuando…' : 'Puntuación IA'}
              </Button>
              <Button size="sm" variant="outline" onClick={analizarConIA} disabled={analizando} title="Diagnóstico completo con IA (observaciones, recomendaciones)">
                {analizando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {analizando ? 'Analizando…' : 'Análisis IA'}
              </Button>
              <span className="text-[11px] text-muted">IA {lead.scoreIA ?? '—'}{lead.scoreManual ? ` · manual ${lead.scoreManual}` : ''}</span>
            </div>
            {/* Idioma probable (0065): se marca de un toque; tocar el marcado lo quita. */}
            <div className="flex items-center gap-1 overflow-x-auto sin-barra" role="group" aria-label="Idioma del lead">
              <span className="mr-1 shrink-0 text-xs text-muted">Idioma</span>
              {IDIOMAS.map((i) => {
                const on = lead.idioma === i.id
                return (
                  <button key={i.id} type="button" title={i.label} aria-pressed={on}
                    onClick={() => updateLead(lead.id, { idioma: on ? ('' as Lead['idioma']) : i.id })}
                    className={cn('min-h-[30px] min-w-[36px] shrink-0 rounded-full border px-2 text-[11px] font-semibold transition-colors',
                      on ? 'border-primary-400 bg-primary-400 text-white' : 'border-border text-muted hover:text-fg')}>
                    {i.corto}
                  </button>
                )
              })}
            </div>
            <Row icon={Briefcase} label="Cargo" value={lead.cargo} />
            <Row icon={Globe} label="Web" value={lead.web} link={lead.web} web copyLabel="Enlace de la web" />
            {emailOptions ? (
              <div className="flex items-start gap-3 py-2 text-sm">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                <div className="min-w-0 flex-1">
                  <span className="mb-1 block text-xs font-medium text-muted">
                    Email <span className="text-muted/70">· {emailOptions.length} encontrados en el registro</span>
                  </span>
                  <select
                    className="w-full rounded-lg border border-border bg-surface px-2 py-1.5 text-sm"
                    value={activeEmail}
                    onChange={(e) => setSelectedEmail(e.target.value)}
                  >
                    {emailOptions.map((e) => <option key={e} value={e}>{e}</option>)}
                  </select>
                </div>
              </div>
            ) : (
              <Row icon={Mail} label="Email" value={lead.email} onClick={lead.email ? () => setComposeOpen(true) : undefined} />
            )}
            <Row icon={Phone} label="Teléfono" value={lead.telefono} hint={tieneWa(lead.telefono) ? 'WhatsApp ✓' : undefined} />
            {/* El scraping suele traer más de un número (fijo + móvil). Se
                muestran los adicionales en vez de quedarse sólo con el primero. */}
            {otrosTelefonos.map((t) => (
              <Row key={t} icon={Phone} label="Otro teléfono" value={t} hint={tieneWa(t) ? 'WhatsApp ✓' : undefined} />
            ))}
            <Row icon={MessageCircle} label="WhatsApp" value={lead.whatsapp} hint={waHint} />
            {/* Sin WhatsApp conocido pero ya comprobado: se deja constancia de
                que se miró, para no volver a mirarlo a mano. */}
            {!lead.whatsapp && waEstadoHint && (
              <div className="flex items-center gap-2">
                <MessageCircle className="h-4 w-4 text-muted" />
                <span className="w-20 text-xs text-muted">WhatsApp</span>
                <span className="text-[10px] text-muted">{waEstadoHint}</span>
              </div>
            )}
            <Row icon={Instagram} label="Instagram" value={lead.instagram} link={lead.instagram} />
            <Row icon={Facebook} label="Facebook" value={lead.facebook} link={lead.facebook} />
            <Row icon={Linkedin} label="LinkedIn" value={lead.linkedin} link={lead.linkedin} />
            <Row icon={Youtube} label="YouTube" value={lead.youtube} link={lead.youtube} />
            <Row icon={Music2} label="TikTok" value={lead.tiktok} link={lead.tiktok} />
            <Row icon={Twitter} label="X / Twitter" value={lead.twitter} link={lead.twitter} />
            <Row icon={Pin} label="Pinterest" value={lead.pinterest} link={lead.pinterest} />
            <Row icon={MapPin} label="Dirección" value={lead.direccion} mapa={partesMapa} enlaceMapa={lead.googleMaps} ficha={fichaMapa} />
            <Row icon={MapPin} label="Ciudad" value={lead.ciudad} />
            <Row icon={MapPin} label="País" value={lead.pais} />
            <Row icon={MapPin} label="Google Maps" value={mapsUrl ? (lead.googleMaps ? 'Ver ficha en Google Maps' : 'Buscar en Google Maps') : undefined} link={mapsUrl} mapa={partesMapa} enlaceMapa={lead.googleMaps} ficha={fichaMapa} copyLabel="Enlace de Google Maps" />
            <Row icon={Flag} label="Fuente" value={lead.fuente} />
            {/* `sin_datos` = se buscó en su web y no había nada, que es distinto
                de no haberlo intentado nunca (last_enriched_at vacío). */}
            <Row
              icon={Clock}
              label="Enriquecido"
              value={lead.lastEnrichedAt ? fmtFecha(lead.lastEnrichedAt) : undefined}
              hint={motivoEnriquecimiento(lead.enrichmentStatus)}
            />
            {/* El robot de contactos del servidor de casa (0070) lee la web y
                suma correos, teléfonos, WhatsApp y redes sin pisar nada. */}
            {lead.web && (
              <button
                onClick={buscarEnWeb}
                disabled={buscandoWeb}
                className="btn-ghost -mt-1 ml-7 h-9 gap-1.5 px-2 text-xs text-primary-600 disabled:opacity-60"
              >
                {buscandoWeb ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
                {buscandoWeb ? 'Leyendo su web…' : 'Buscar contactos en su web'}
              </button>
            )}
            <Row icon={User} label="Responsable" value={lead.responsable} />
            {lead.etiquetas && lead.etiquetas.length > 0 && (
              <div className="flex items-start gap-2">
                <Tag className="mt-0.5 h-4 w-4 text-muted" />
                <span className="w-20 text-xs text-muted">Etiquetas</span>
                <div className="flex min-w-0 flex-1 flex-wrap gap-1">
                  {lead.etiquetas.map((t) => <Badge key={t}>{t}</Badge>)}
                </div>
              </div>
            )}
            {lead.diagnosticoIA && (
              <div className="rounded-xl bg-surface-2 p-3">
                <p className="mb-1 text-xs font-medium text-muted">Diagnóstico IA</p>
                <p className="text-sm text-fg">{lead.diagnosticoIA}</p>
              </div>
            )}
            {lead.scoreIA !== undefined && (
              <div className="rounded-xl border border-primary-500/20 bg-primary-500/5 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-1 text-xs font-medium text-primary-600"><Sparkles className="h-3.5 w-3.5" /> Análisis IA</p>
                  <Badge className={cn(scoreColor(lead.scoreIA).bg, scoreColor(lead.scoreIA).text)}>{lead.scoreIA}/100</Badge>
                </div>
                {lead.observacionesIA && <p className="text-sm text-fg"><b className="text-muted">Observaciones: </b>{lead.observacionesIA}</p>}
                {lead.recomendacionesIA && <p className="text-sm text-fg"><b className="text-muted">Recomendaciones: </b>{lead.recomendacionesIA}</p>}
                {lead.oportunidadesIA && <p className="text-sm text-fg"><b className="text-muted">Oportunidades: </b>{lead.oportunidadesIA}</p>}
                {lead.erroresIA && <p className="text-sm text-fg"><b className="text-muted">Errores: </b>{lead.erroresIA}</p>}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Stat label="PageSpeed móvil" value={lead.pageSpeedMovil} />
              <Stat label="PageSpeed desktop" value={lead.pageSpeedDesktop} />
            </div>
            {(lead.fechaCaptura || lead.fechaUltimoMovimiento || lead.ultimaAccion) && (
              <div className="flex flex-col gap-1 border-t border-border pt-3 text-[11px] text-muted">
                {lead.fechaCaptura && (
                  <span className="flex items-center gap-1.5"><Calendar className="h-3 w-3" /> Creado el {fmtFecha(lead.fechaCaptura)}</span>
                )}
                {(lead.fechaUltimoMovimiento || lead.ultimaAccion) && (
                  <span className="flex items-center gap-1.5"><Clock className="h-3 w-3" /> Última actualización: {fmtFecha(lead.fechaUltimoMovimiento || lead.ultimaAccion)}</span>
                )}
              </div>
            )}
          </div>
        )}
        {tab === 'Negocio' && (
          <div className="space-y-6">
            <div>
              <p className="mb-1 flex items-center gap-1 text-xs font-medium text-muted"><GitBranch className="h-3.5 w-3.5" /> Mover a etapa</p>
              <div className="flex flex-wrap gap-1.5">
                {PIPELINE_STAGES.filter((s) => s.id !== lead.estado).map((s) => (
                  <button key={s.id} onClick={() => onMoveStage(lead.id, s.id)}
                    className="rounded-full border border-border px-2.5 py-1 text-xs text-muted hover:bg-surface-2">
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
            {lead.estado === 'ganado' && (
              <Bloque titulo="Proyecto"><LeadProyectoTab leadId={lead.id} /></Bloque>
            )}
            <Bloque titulo="Propuestas enviadas"><PropuestasLead leadId={lead.id} /></Bloque>
            <Bloque titulo="Oportunidad">
              <OpportunityEditor
                key={lead.id}
                lead={lead}
                active
                onClose={() => setTab('Historial')}
                onSave={(id, patch) => { updateLead(id, patch); toast.success('Oportunidad actualizada') }}
              />
            </Bloque>
            <Bloque titulo="Personas de contacto"><ContactsTab leadId={lead.id} /></Bloque>
            <Bloque titulo="Correos enviados"><MessagesTab leadId={lead.id} /></Bloque>
          </div>
        )}
      </div>
      <NewMessageModal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        initialTo={activeEmail}
        toOptions={lead.emails}
        leadId={lead.id}
        lockTo
      />
    </Drawer>
  )
}

/** `hint` es la procedencia del dato (migración 0026): de dónde salió y cuándo. */
/**
 * Ficha de seguimiento — la respuesta única a "¿dónde está este lead?".
 *
 * Se pinta siempre, por encima de las pestañas, porque es la información que
 * hace falta ANTES de decidir qué hacer: etapa, cuántos contactos lleva, cuál
 * fue el último, qué toca ahora y por qué canal. Todo sale de campos que
 * mantiene la BD (migración 0028) a partir de los seguimientos reales, así que
 * dice exactamente lo mismo que el Pipeline y que la agenda de Seguimientos.
 */
function ProximoPaso({ lead }: { lead: Lead }) {
  const hoy = today()
  const sit = situacionLead(lead, hoy)
  const ultimo = textoUltimoContacto(lead)
  const canal = lead.ultimoContactoTipo ? TIPO_META[lead.ultimoContactoTipo]?.label.toLowerCase() : undefined
  const fechaProx = lead.proximoSeguimiento?.slice(0, 10)
  const dias = fechaProx ? Math.round((Date.parse(`${fechaProx}T00:00:00`) - Date.parse(`${hoy}T00:00:00`)) / 86_400_000) : 0
  const cuando = fechaProx
    ? (dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : dias < 0 ? `hace ${-dias} ${-dias === 1 ? 'día' : 'días'}` :
      `el ${new Date(`${fechaProx}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' })} (en ${dias} días)`)
    : ''

  // Una sola frase que dice qué hacer. Sin «Touch 2»: contactos, en cristiano.
  const { texto, cls } =
    sit === 'cerrado' ? { texto: lead.estado === 'ganado' ? 'Cliente ganado. Sigue su proyecto en «Negocio».' : 'Lead cerrado como perdido.', cls: 'text-muted' }
    : sit === 'sin_contactar' ? { texto: 'Aún no lo has contactado. Empieza con una llamada o un mensaje.', cls: 'text-fg' }
    : sit === 'sin_proximo' ? { texto: `Lleva ${lead.touchActual} ${lead.touchActual === 1 ? 'contacto' : 'contactos'} y no hay ninguno programado. Decide el siguiente.`, cls: 'text-amber-700 dark:text-amber-300' }
    : sit === 'atrasado' ? { texto: `Tocaba contactarlo ${cuando}. Hazlo hoy o cámbialo de día.`, cls: 'text-red-600 dark:text-red-400' }
    : { texto: `Próximo contacto ${cuando}.`, cls: sit === 'hoy' ? 'text-primary-700 dark:text-primary-300' : 'text-fg' }

  return (
    <div>
      <p className={cn('text-sm font-semibold', cls)}>{texto}</p>
      <p className="mt-0.5 text-xs text-muted">
        {ultimo ? `Último contacto: ${ultimo}` : 'Sin contactos todavía'}
        {lead.touchActual > 0 ? ` · ${lead.touchActual} en total` : ''}
        {lead.respondioEn ? ' · ya respondió alguna vez' : canal ? '' : ''}
      </p>
    </div>
  )
}

/** Título de bloque dentro de una pestaña. */
function Bloque({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{titulo}</p>
      {children}
    </section>
  )
}

/**
 * Botón de copiar al lado de un dato: el enlace de Google Maps, la web, el
 * teléfono. Sirve para pegarlo en un chat sin tener que abrir la página,
 * seleccionar la barra del navegador y copiar de ahí.
 */
function CopyButton({ texto, que }: { texto: string; que: string }) {
  const [copiado, setCopiado] = useState(false)
  useEffect(() => {
    if (!copiado) return
    const t = setTimeout(() => setCopiado(false), 1500)
    return () => clearTimeout(t)
  }, [copiado])
  return (
    <button
      type="button"
      onClick={async (e) => {
        e.preventDefault()
        e.stopPropagation()
        if (await copiarAlPortapapeles(texto)) {
          setCopiado(true)
          toast.success(`${que} copiado`)
        } else {
          toast.error('No se pudo copiar')
        }
      }}
      title={`Copiar ${que.toLowerCase()}`}
      aria-label={`Copiar ${que.toLowerCase()}`}
      className="shrink-0 rounded p-1 text-muted hover:bg-muted/10 hover:text-fg"
    >
      {copiado ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  )
}

function Row({ icon: Icon, label, value, link, onClick, hint, copy, copyLabel, mapa, enlaceMapa, ficha, web }: { icon: any; label: string; value?: string; link?: string; onClick?: () => void; hint?: string; copy?: string; copyLabel?: string; mapa?: (string | undefined | null)[]; enlaceMapa?: string; ficha?: FichaMapa; web?: boolean }) {
  if (!value) return null
  const aCopiar = copy ?? link
  return (
    <div className="flex items-center gap-2">
      <Icon className="h-4 w-4 text-muted" />
      <span className="w-20 text-xs text-muted">{label}</span>
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
        {onClick ? <button onClick={onClick} className="min-w-0 truncate text-left text-primary-600 hover:underline" title={value}>{value}</button>
        : mapa ? <EnlaceMapa partes={mapa} enlaceExterno={enlaceMapa} ficha={ficha}>{value}</EnlaceMapa>
        // La web del negocio se abre en una pestaña nueva, sin vista previa:
        // la mayoría no se deja mostrar dentro de otra página y salía en blanco.
        : web && link ? <a href={/^https?:\/\//i.test(link) ? link : `https://${link}`} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate text-primary-600 hover:underline" title={value}>{value}</a>
        : link ? <a href={link} target="_blank" className="min-w-0 truncate text-primary-600 hover:underline" title={value}>{value}</a>
              : <span className="min-w-0 truncate text-fg" title={value}>{value}</span>}
        {hint && <span className="shrink-0 text-[10px] text-muted">{hint}</span>}
      </span>
      {aCopiar && <CopyButton texto={aCopiar} que={copyLabel ?? 'Enlace'} />}
    </div>
  )
}

function Stat({ label, value }: { label: string; value?: number }) {
  return (
    <div className="rounded-xl border border-border p-2 text-center">
      <p className="text-lg font-bold text-fg">{value ?? '—'}</p>
      <p className="text-[10px] text-muted">{label}</p>
    </div>
  )
}

const emptyForm = { nombre: '', cargo: '', email: '', telefono: '', tipo: 'otro' as ContactType, notas: '' }

function ContactsTab({ leadId }: { leadId: string }) {
  const { data: contacts, isLoading } = useContacts(leadId)
  const createContact = useCreateContact()
  const updateContact = useUpdateContact()
  const deleteContact = useDeleteContact()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showNew, setShowNew] = useState(false)
  const [form, setForm] = useState(emptyForm)

  const startEdit = (c: Contact) => {
    setEditingId(c.id)
    setShowNew(false)
    setForm({ nombre: c.nombre, cargo: c.cargo || '', email: c.email || '', telefono: c.telefono || '', tipo: c.tipo, notas: c.notas || '' })
  }

  const startNew = () => {
    setShowNew(true)
    setEditingId(null)
    setForm(emptyForm)
  }

  const cancel = () => {
    setShowNew(false)
    setEditingId(null)
    setForm(emptyForm)
  }

  const save = async () => {
    if (!form.nombre.trim()) return toast.error('El nombre es obligatorio')
    try {
      if (editingId) {
        await updateContact.mutateAsync({ leadId, id: editingId, ...form })
        toast.success('Contacto actualizado')
      } else {
        await createContact.mutateAsync({ leadId, ...form })
        toast.success('Contacto agregado')
      }
      cancel()
    } catch {
      toast.error('No se pudo guardar el contacto')
    }
  }

  const remove = async (id: string) => {
    try {
      await deleteContact.mutateAsync({ leadId, id })
      toast.success('Contacto eliminado')
    } catch {
      toast.error('No se pudo eliminar el contacto')
    }
  }

  const saving = createContact.isPending || updateContact.isPending

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1 text-xs font-medium text-muted"><Users className="h-3.5 w-3.5" /> Contactos del lead</p>
        {!showNew && !editingId && (
          <Button size="sm" variant="outline" onClick={startNew}><Plus className="h-3.5 w-3.5" /> Agregar</Button>
        )}
      </div>

      {isLoading && <div className="space-y-2">{[0, 1].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div>}
      {!isLoading && contacts?.length === 0 && !showNew && <p className="text-sm text-muted">Sin contactos registrados.</p>}

      {contacts?.map((c) => (
        editingId === c.id ? (
          <ContactForm key={c.id} form={form} setForm={setForm} onSave={save} onCancel={cancel} saving={saving} />
        ) : (
          <div key={c.id} className="rounded-xl border border-border p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-medium text-fg">
                  {c.nombre}
                  <Badge>{TIPO_LABELS[c.tipo]}</Badge>
                </p>
                {c.cargo && <p className="text-xs text-muted">{c.cargo}</p>}
                {c.email && <p className="truncate text-xs text-muted">{c.email}</p>}
                {c.telefono && <p className="text-xs text-muted">{c.telefono}</p>}
                {c.notas && <p className="mt-1 text-xs text-muted">{c.notas}</p>}
              </div>
              <div className="flex shrink-0 gap-1">
                <button onClick={() => startEdit(c)} className="btn-ghost h-7 w-7"><Pencil className="h-3.5 w-3.5" /></button>
                <button onClick={() => remove(c.id)} className="btn-ghost h-7 w-7 text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          </div>
        )
      ))}

      {showNew && <ContactForm form={form} setForm={setForm} onSave={save} onCancel={cancel} saving={saving} />}
    </div>
  )
}

function ContactForm({
  form, setForm, onSave, onCancel, saving,
}: {
  form: typeof emptyForm
  setForm: (f: typeof emptyForm) => void
  onSave: () => void
  onCancel: () => void
  saving: boolean
}) {
  return (
    <div className="space-y-2 rounded-xl border border-primary-500/30 bg-primary-500/5 p-3">
      <input className="input" placeholder="Nombre *" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input className="input" placeholder="Cargo" value={form.cargo} onChange={(e) => setForm({ ...form, cargo: e.target.value })} />
        <select className="input" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as ContactType })}>
          {Object.entries(TIPO_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input className="input" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <input className="input" placeholder="Teléfono" value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} />
      </div>
      <textarea className="input" placeholder="Notas" rows={2} value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} />
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={onCancel}>Cancelar</Button>
        <Button size="sm" onClick={onSave} disabled={saving}>{saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Guardar</Button>
      </div>
    </div>
  )
}

function MessagesTab({ leadId }: { leadId: string }) {
  const { data: allMessages, isLoading } = useMessages()
  const messages = (allMessages ?? [])
    .filter((m) => m.idLead === leadId)
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1))

  if (isLoading) return <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
  if (!messages.length) return <p className="text-sm text-muted">Sin mensajes registrados para este lead.</p>

  return (
    <div className="space-y-2">
      {messages.map((m, i) => {
        const Icon = channelIcon[m.canal] ?? MessageSquare
        const recibido = m.direccion === 'recibido'
        return (
          <div key={`${leadId}-${i}`} className={cn('rounded-xl border border-border p-3 text-sm', recibido && 'bg-primary-500/5')}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-fg">
                <Icon className="h-3.5 w-3.5" /> {m.tipo || (recibido ? 'Respuesta recibida' : 'Mensaje enviado')}
              </div>
              <span className="text-[11px] text-muted">{new Date(m.fecha).toLocaleString('es')}</span>
            </div>
            {m.contenido && <p className="mt-1.5 whitespace-pre-wrap text-fg">{htmlToText(m.contenido)}</p>}
            {m.estadoEnvio && <p className="mt-1 text-[11px] text-muted">Estado: {m.estadoEnvio}</p>}
          </div>
        )
      })}
    </div>
  )
}

function NotesTab({ leadId }: { leadId: string }) {
  const { data: notes, isLoading } = useNotes(leadId)
  const createNote = useCreateNote()
  const updateNote = useUpdateNote()
  const deleteNote = useDeleteNote()
  const [text, setText] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')

  const add = async () => {
    if (!text.trim()) return
    try {
      await createNote.mutateAsync({ leadId, texto: text.trim() })
      setText('')
    } catch {
      toast.error('No se pudo agregar la nota')
    }
  }

  const startEdit = (n: Note) => {
    setEditingId(n.id)
    setEditText(n.texto)
  }

  const saveEdit = async () => {
    if (!editingId || !editText.trim()) return
    try {
      await updateNote.mutateAsync({ leadId, id: editingId, texto: editText.trim() })
      setEditingId(null)
    } catch {
      toast.error('No se pudo editar la nota')
    }
  }

  const remove = async (id: string) => {
    try {
      await deleteNote.mutateAsync({ leadId, id })
      toast.success('Nota eliminada')
    } catch {
      toast.error('No se pudo eliminar la nota')
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <textarea
          className="input flex-1"
          rows={2}
          placeholder="Escribe una nota…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button size="sm" onClick={add} disabled={createNote.isPending || !text.trim()}>
          {createNote.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
        </Button>
      </div>

      {isLoading && <div className="space-y-2">{[0, 1].map((i) => <Skeleton key={i} className="h-16 w-full" />)}</div>}
      {!isLoading && notes?.length === 0 && <p className="text-sm text-muted">Sin notas registradas.</p>}

      <div className="space-y-2">
        {notes?.map((n) => (
          <div key={n.id} className="rounded-xl border border-border p-3">
            {editingId === n.id ? (
              <div className="space-y-2">
                <textarea className="input" rows={2} value={editText} onChange={(e) => setEditText(e.target.value)} />
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>Cancelar</Button>
                  <Button size="sm" onClick={saveEdit} disabled={updateNote.isPending}>Guardar</Button>
                </div>
              </div>
            ) : (
              <>
                <p className="whitespace-pre-wrap text-sm text-fg">{n.texto}</p>
                <div className="mt-2 flex items-center justify-between">
                  <p className="text-xs text-muted">
                    {n.autor} · {new Date(n.creado).toLocaleString('es')}
                    {n.fueEditado && n.editado && <span> · editado {new Date(n.editado).toLocaleString('es')}</span>}
                  </p>
                  <div className="flex gap-1">
                    <button onClick={() => startEdit(n)} className="btn-ghost h-6 w-6"><Pencil className="h-3 w-3" /></button>
                    <button onClick={() => remove(n.id)} className="btn-ghost h-6 w-6 text-red-500"><Trash2 className="h-3 w-3" /></button>
                  </div>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

