import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Proyecto } from '@/types'

/**
 * Formulario de recopilación del cliente («JD Formularios»).
 *
 * Las respuestas y los archivos viven en el servidor de casa (recolector
 * jd-recoleccion). El CRM los lee en vivo por /formularios-api (nginx pone el
 * token) y solo guarda en Supabase el resumen en texto al cerrar.
 */

export interface ArchivoFormulario { id: string; nombre: string; tipo: string; descargado: boolean }
export interface VozFormulario { id: string; texto: string | null }
export interface CampoItem { etiqueta: string; tipo: string; texto: string; voz: VozFormulario | null; archivos?: ArchivoFormulario[] }
export interface PreguntaFormulario {
  id: string
  etiqueta: string
  tipo: string
  respondida: boolean
  texto: string
  voz: VozFormulario | null
  archivos?: ArchivoFormulario[]
  items?: { titulo: string; campos: CampoItem[] }[]
}
export type EstadoFormulario = 'sin_datos' | 'sin_empezar' | 'llenando' | 'enviado' | 'cerrado' | 'archivado'
export interface VistaFormulario {
  existe: boolean
  nombre?: string
  codigo?: string
  enlace?: string
  estado?: EstadoFormulario
  empezado?: string | null
  actualizado?: string | null
  enviadoEn?: string | null
  cerradoEn?: string | null
  sincronizado?: string | null
  avance?: number
  respondidas?: number
  total?: number
  archivos?: number
  faltanDescargar?: number
  checklist?: string[]
  pasos?: { titulo: string; preguntas: PreguntaFormulario[] }[]
  entrega?: string | null
  diasArchivo?: number
  descartes?: string[]
  archivado?: { archivadoEn: string; antes: number; despues: number; borrados: number; guardados: number } | null
}

export const URL_FORMULARIO = (pid: string, ruta = '') => `/formularios-api/${pid}${ruta ? `/${ruta}` : ''}`

async function pedir<T>(pid: string, ruta = '', init?: RequestInit): Promise<T> {
  const r = await fetch(URL_FORMULARIO(pid, ruta), { ...init, headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) } })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error((d as { error?: string }).error || `El servidor de formularios respondió ${r.status}`)
  return d as T
}

const clave = (pid: string) => ['formulario', pid] as const

export function useFormulario(pid: string | undefined) {
  return useQuery({
    queryKey: clave(pid ?? ''),
    queryFn: () => pedir<VistaFormulario>(pid!),
    enabled: !!pid,
    refetchInterval: 60_000,
    retry: 1,
    staleTime: 20_000,
  })
}

export function useAccionFormulario(pid: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ ruta, cuerpo }: { ruta: 'sincronizar' | 'cerrar' | 'descartar' | 'entrega'; cuerpo?: unknown }) =>
      pedir<VistaFormulario & { resumen?: string; cerradoEn?: string }>(pid, ruta, { method: 'POST', body: JSON.stringify(cuerpo ?? {}) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: clave(pid) }),
  })
}

/** Avisa al recolector de la fecha de entrega: 30 días después archiva y comprime. Sin formulario, no hace nada. */
export function avisarEntrega(pid: string, fecha: string | null) {
  return pedir(pid, 'entrega', { method: 'POST', body: JSON.stringify({ fecha }) }).catch(() => {})
}

/**
 * Mientras la ficha está abierta:
 * - lo que el cliente ya mandó marca «Recibido» en Material y accesos;
 * - la fecha de entrega del proyecto se mantiene al día en el servidor.
 */
export function useSincronizarFormulario(p: Proyecto | null | undefined, guardar: (patch: Partial<Proyecto>) => void) {
  const { data } = useFormulario(p?.id)
  const hecho = useRef('')

  useEffect(() => {
    if (!p || !data?.existe) return
    const recibidos = new Set(data.checklist ?? [])
    const cambia = p.checklist.some((i) => recibidos.has(i.label) && i.estado !== 'recibido')
    const firma = `${p.id}|${[...recibidos].sort().join(',')}`
    if (cambia && hecho.current !== firma) {
      hecho.current = firma
      guardar({ checklist: p.checklist.map((i) => (recibidos.has(i.label) ? { ...i, estado: 'recibido' } : i)) })
    }
  }, [p, data, guardar])

  useEffect(() => {
    if (!p || !data?.existe || data.estado === 'archivado') return
    const fecha = p.etapa === 'entregado' ? (p.fechaEntregado ?? p.etapaDesde.slice(0, 10)) : null
    if ((data.entrega ?? null) !== fecha) avisarEntrega(p.id, fecha)
  }, [p, data])
}
