import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { ArrowDownCircle, ArrowUpCircle, Paperclip, Repeat, Search, Trash2 } from 'lucide-react'
import { Input, Select } from '@/components/ui'
import { cn, formatMontos } from '@/lib/utils'
import { CATEGORIAS_GASTO, dinero, etiquetaCategoria, valorEn, type Movimiento } from '@/lib/finanzas'
import { finanzasService } from '@/services/finanzasService'
import type { DatosFinanzas } from './datos'

/**
 * El registro de movimientos (lo que QuickBooks llama «Transacciones»): todo
 * lo que entró y salió en el periodo, con buscador y filtros.
 */

type Filtro = 'todos' | 'ingreso' | 'gasto'

const fechaCorta = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })

export function Movimientos({ d }: { d: DatosFinanzas }) {
  const qc = useQueryClient()
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [cat, setCat] = useState('')

  const gastoPorId = useMemo(() => new Map(d.gastos.map((g) => [g.id, g])), [d.gastos])

  const filas = d.movs.filter((x) => {
    if (x.fecha < d.per.desde || x.fecha > d.per.hasta) return false
    if (filtro !== 'todos' && x.tipo !== filtro) return false
    if (cat && x.categoria !== cat) return false
    if (q.trim() && !`${x.concepto} ${etiquetaCategoria(x.categoria)}`.toLowerCase().includes(q.trim().toLowerCase())) return false
    return true
  })

  let entra = 0
  let sale = 0
  for (const x of filas) {
    const v = valorEn(x, d.mon, d.tasa)
    if (v === null) continue
    if (x.tipo === 'ingreso') entra += v
    else sale += v
  }

  const refrescar = (clave: string) => qc.invalidateQueries({ queryKey: [clave] })
  const borrar = useMutation({
    mutationFn: (x: Movimiento) => (x.origen === 'gasto' ? finanzasService.borrarGasto(x.id!) : finanzasService.borrarIngreso(x.id!)),
    onSuccess: (_r, x) => { refrescar(x.origen === 'gasto' ? 'fin-gastos' : 'fin-extras'); toast.success('Movimiento quitado') },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'No se pudo quitar'),
  })
  const pedirBorrar = (x: Movimiento) => { if (window.confirm(`¿Quitar «${x.concepto}»?`)) borrar.mutate(x) }

  const verComprobante = async (path: string) => {
    const v = window.open('', '_blank')
    try { const url = await finanzasService.enlaceComprobante(path); if (v) v.location.href = url } catch (e) { v?.close(); toast.error(e instanceof Error ? e.message : 'No se pudo abrir') }
  }

  return (
    <div className="card p-0">
      {/* Filtros en una fila, encima de la tabla */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-3 sm:p-4">
        <div className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar concepto…" className="pl-9" />
        </div>
        <div className="flex rounded-xl border border-border p-0.5">
          {([['todos', 'Todo'], ['ingreso', 'Ingresos'], ['gasto', 'Gastos']] as const).map(([id, label]) => (
            <button key={id} onClick={() => setFiltro(id)}
              className={cn('rounded-lg px-3 py-1.5 text-sm transition', filtro === id ? 'bg-surface-2 font-medium text-fg' : 'text-muted hover:text-fg')}>
              {label}
            </button>
          ))}
        </div>
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-auto">
          <option value="">Todas las categorías</option>
          <option value="proyectos">Cobros de proyectos</option>
          <option value="otros ingresos">Otros ingresos</option>
          {CATEGORIAS_GASTO.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </Select>
      </div>

      {filas.length === 0 ? (
        <p className="p-8 text-center text-sm text-muted">No hay movimientos con estos filtros en <span className="capitalize">{d.per.titulo}</span>.</p>
      ) : (
        <>
          {/* Escritorio: tabla */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="t-eyebrow px-4 py-2.5">Fecha</th>
                  <th className="t-eyebrow px-4 py-2.5">Concepto</th>
                  <th className="t-eyebrow px-4 py-2.5">Categoría</th>
                  <th className="t-eyebrow px-4 py-2.5 text-right">Importe</th>
                  <th className="w-20" />
                </tr>
              </thead>
              <tbody>
                {filas.map((x, i) => {
                  const g = x.origen === 'gasto' && x.id ? gastoPorId.get(x.id) : undefined
                  return (
                    <tr key={`${x.origen}-${x.id ?? i}-${x.fecha}`} className="group border-b border-border/60 last:border-0 hover:bg-surface-2/50">
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted">{fechaCorta(x.fecha)}</td>
                      <td className="max-w-[22rem] px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          {x.tipo === 'ingreso' ? <ArrowDownCircle className="h-4 w-4 shrink-0 text-emerald-600" /> : <ArrowUpCircle className="h-4 w-4 shrink-0 text-[#ff7448]" />}
                          {x.proyectoId
                            ? <Link to={`/proyectos/${x.proyectoId}`} className="truncate hover:text-primary-600 hover:underline">{x.concepto}</Link>
                            : <span className="truncate">{x.concepto}</span>}
                          {g?.suscripcionId && <Repeat className="h-3 w-3 shrink-0 text-muted" aria-label="Suscripción" />}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted">{nombreCategoria(x)}</td>
                      <td className={cn('whitespace-nowrap px-4 py-2.5 text-right font-medium tabular-nums', x.tipo === 'ingreso' ? 'text-emerald-700 dark:text-emerald-400' : 'text-fg')}>
                        {x.tipo === 'gasto' ? '−' : '+'}{formatMontos({ [x.moneda]: x.monto })}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <Acciones x={x} comprobante={g?.comprobantePath} onVer={verComprobante} onBorrar={pedirBorrar} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Móvil: lista */}
          <ul className="divide-y divide-border md:hidden">
            {filas.map((x, i) => {
              const g = x.origen === 'gasto' && x.id ? gastoPorId.get(x.id) : undefined
              return (
                <li key={`${x.origen}-${x.id ?? i}-${x.fecha}`} className="flex items-center gap-3 px-3 py-3">
                  {x.tipo === 'ingreso' ? <ArrowDownCircle className="h-5 w-5 shrink-0 text-emerald-600" /> : <ArrowUpCircle className="h-5 w-5 shrink-0 text-[#ff7448]" />}
                  <div className="min-w-0 flex-1">
                    {x.proyectoId
                      ? <Link to={`/proyectos/${x.proyectoId}`} className="block truncate text-sm">{x.concepto}</Link>
                      : <p className="truncate text-sm">{x.concepto}</p>}
                    <p className="truncate text-xs text-muted">{fechaCorta(x.fecha)} · {nombreCategoria(x)}</p>
                  </div>
                  <span className={cn('shrink-0 text-sm font-medium tabular-nums', x.tipo === 'ingreso' && 'text-emerald-700 dark:text-emerald-400')}>
                    {x.tipo === 'gasto' ? '−' : '+'}{formatMontos({ [x.moneda]: x.monto })}
                  </span>
                  <Acciones x={x} comprobante={g?.comprobantePath} onVer={verComprobante} onBorrar={pedirBorrar} siempre />
                </li>
              )
            })}
          </ul>

          {/* Totales del filtro */}
          <div className="flex flex-wrap justify-end gap-x-6 gap-y-1 border-t border-border bg-surface-2/40 px-4 py-3 text-sm">
            <span className="text-muted">{filas.length} movimiento{filas.length === 1 ? '' : 's'}</span>
            <span>Entró <b className="tabular-nums text-emerald-700 dark:text-emerald-400">{dinero(entra, d.mon)}</b></span>
            <span>Salió <b className="tabular-nums">{dinero(sale, d.mon)}</b></span>
            <span>Neto <b className={cn('tabular-nums', entra - sale < 0 && 'text-red-600 dark:text-red-400')}>{dinero(entra - sale, d.mon)}</b></span>
          </div>
        </>
      )}
    </div>
  )
}

function nombreCategoria(x: Movimiento) {
  if (x.tipo === 'ingreso') return x.origen === 'proyecto' ? 'Cobro de proyecto' : 'Otro ingreso'
  return etiquetaCategoria(x.categoria)
}

function Acciones({ x, comprobante, onVer, onBorrar, siempre }: {
  x: Movimiento; comprobante?: string; onVer: (p: string) => void; onBorrar: (x: Movimiento) => void; siempre?: boolean
}) {
  return (
    <span className={cn('inline-flex items-center', !siempre && 'opacity-0 transition group-hover:opacity-100 focus-within:opacity-100')}>
      {comprobante && (
        <button onClick={() => onVer(comprobante)} className="p-1.5 text-muted hover:text-fg" title="Ver comprobante"><Paperclip className="h-3.5 w-3.5" /></button>
      )}
      {x.origen !== 'proyecto' && x.id && (
        <button onClick={() => onBorrar(x)} className="p-1.5 text-muted hover:text-red-500" aria-label="Quitar"><Trash2 className="h-3.5 w-3.5" /></button>
      )}
    </span>
  )
}
