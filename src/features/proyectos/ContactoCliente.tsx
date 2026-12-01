import { useQuery } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Copy, Globe, Mail, MapPin, MessageCircle, Phone, User } from 'lucide-react'
import { Skeleton } from '@/components/ui'
import { leadsService } from '@/services/leadsService'
import { numeroWhatsApp, urlWhatsApp } from '@/lib/agenda'
import { copiarAlPortapapeles } from '@/lib/utils'

/**
 * Los datos de contacto del cliente, leídos de la ficha del lead en vivo.
 *
 * No se copian al proyecto a propósito: si se corrige el correo o la web en
 * la ficha, el proyecto lo ve al momento y no hay dos versiones que se
 * contradigan. Vale también para los proyectos creados antes de esto.
 */

const conHttp = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`)

/** «https://www.ejemplo.com/inicio» → «ejemplo.com»: lo que hay que pedir en el registrador. */
function dominioDe(web: string): string {
  try {
    return new URL(conHttp(web.trim())).hostname.replace(/^www\./i, '')
  } catch {
    return web.trim()
  }
}

export function ContactoCliente({ leadId }: { leadId: string }) {
  const { data: lead, isLoading } = useQuery({
    queryKey: ['lead', leadId],
    queryFn: () => leadsService.getLead(leadId),
    staleTime: 60_000,
  })

  if (isLoading) return <Skeleton className="mb-5 h-28 w-full" />
  if (!lead) return null

  const emails = Array.from(new Set([lead.email, ...(lead.emails ?? [])].filter(Boolean) as string[]))
  const telefonos = Array.from(new Set([lead.telefono, lead.telefono2, ...(lead.telefonos ?? [])].filter(Boolean) as string[]))
  const wa = numeroWhatsApp(lead)
  const web = lead.web?.trim()

  const copiar = async (texto: string, que: string) => {
    if (await copiarAlPortapapeles(texto)) toast.success(`${que} copiado`)
    else toast.error('No se pudo copiar')
  }

  const filas: { icon: React.ReactNode; label: string; valor: string; href?: string; copiar: string }[] = []
  if (lead.cargo) filas.push({ icon: <User className="h-4 w-4" />, label: 'Cargo', valor: lead.cargo, copiar: lead.cargo })
  for (const e of emails) filas.push({ icon: <Mail className="h-4 w-4" />, label: 'Correo', valor: e, href: `mailto:${e}`, copiar: e })
  for (const t of telefonos) filas.push({ icon: <Phone className="h-4 w-4" />, label: 'Teléfono', valor: t, href: `tel:${t.replace(/[^\d+]/g, '')}`, copiar: t })
  if (wa) filas.push({ icon: <MessageCircle className="h-4 w-4" />, label: 'WhatsApp', valor: `+${wa}`, href: urlWhatsApp(wa), copiar: `+${wa}` })
  if (web) {
    filas.push({ icon: <Globe className="h-4 w-4" />, label: 'Web actual', valor: web, href: conHttp(web), copiar: web })
    filas.push({ icon: <Globe className="h-4 w-4" />, label: 'Dominio', valor: dominioDe(web), copiar: dominioDe(web) })
  }
  const direccion = [lead.direccion, lead.ciudad, lead.pais].filter(Boolean).join(', ')
  if (direccion) {
    filas.push({
      icon: <MapPin className="h-4 w-4" />, label: 'Dirección', valor: direccion,
      href: lead.googleMaps || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccion)}`,
      copiar: direccion,
    })
  }

  return (
    <div className="card mb-5 p-4">
      <p className="t-eyebrow mb-2">Contacto del cliente</p>
      {filas.length === 0 ? (
        <p className="text-sm text-muted">La ficha del lead no tiene correo, teléfono ni web.</p>
      ) : (
        <ul className="grid gap-1 sm:grid-cols-2">
          {filas.map((f, i) => (
            <li key={`${f.label}-${i}`} className="flex min-w-0 items-center gap-2 rounded-lg px-1 py-1">
              <span className="shrink-0 text-muted">{f.icon}</span>
              <span className="w-20 shrink-0 text-xs text-muted">{f.label}</span>
              {f.href ? (
                <a
                  href={f.href}
                  target={f.href.startsWith('http') ? '_blank' : undefined}
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate text-sm text-primary-600 hover:underline dark:text-primary-400"
                  title={f.valor}
                >
                  {f.valor}
                </a>
              ) : (
                <span className="min-w-0 flex-1 truncate text-sm" title={f.valor}>{f.valor}</span>
              )}
              <button
                onClick={() => copiar(f.copiar, f.label)}
                className="shrink-0 rounded-md p-2 text-muted hover:bg-surface-2 hover:text-fg"
                title={`Copiar ${f.label.toLowerCase()}`}
                aria-label={`Copiar ${f.label.toLowerCase()}`}
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
