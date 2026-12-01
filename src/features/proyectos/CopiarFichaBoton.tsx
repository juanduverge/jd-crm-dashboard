import { useQuery } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { ClipboardCopy } from 'lucide-react'
import { Button } from '@/components/ui'
import { leadsService } from '@/services/leadsService'
import { propuestasService } from '@/services/propuestasService'
import { copiarAlPortapapeles } from '@/lib/utils'
import { fichaProyectoMarkdown } from '@/lib/fichaProyecto'
import type { Proyecto } from '@/types'

/**
 * Copia la ficha del proyecto para pegarla al abrir su carpeta.
 *
 * El lead y las propuestas se cargan antes del clic (mismas claves de caché
 * que la ficha y el proyecto): en Safari del iPhone, copiar después de esperar
 * una petición falla porque el navegador ya no lo cuenta como gesto del usuario.
 */
export function CopiarFichaBoton({ proyecto, className, etiqueta = 'Copiar ficha' }: {
  proyecto: Proyecto; className?: string; etiqueta?: string
}) {
  const leadId = proyecto.leadId
  const lead = useQuery({
    queryKey: ['lead', leadId],
    queryFn: () => leadsService.getLead(leadId!),
    enabled: !!leadId,
    staleTime: 60_000,
  })
  const propuestas = useQuery({
    queryKey: ['propuestas', leadId],
    queryFn: () => propuestasService.list(leadId!),
    enabled: !!leadId,
  })
  const cargando = !!leadId && (lead.isLoading || propuestas.isLoading)

  const copiar = async () => {
    const texto = fichaProyectoMarkdown(proyecto, lead.data, propuestas.data ?? [])
    if (await copiarAlPortapapeles(texto)) toast.success('Ficha copiada: pégala en la carpeta del proyecto')
    else toast.error('No se pudo copiar')
  }

  return (
    <Button
      size="sm"
      variant="outline"
      onClick={copiar}
      disabled={cargando}
      className={className}
      title="Copia tipo, cliente, páginas, alcance, enlaces y material para empezar a construir"
    >
      <ClipboardCopy className="h-4 w-4" /> {etiqueta}
    </Button>
  )
}
