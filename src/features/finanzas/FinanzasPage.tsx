import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  ArrowDownCircle, ArrowUpCircle, ChevronLeft, ChevronRight, Download, Hourglass, Loader2, Paperclip,
  PauseCircle, PiggyBank, PlayCircle, Plus, Repeat, Settings2, Trash2, Wallet, X,
} from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button, EmptyState, Input, Select, Skeleton } from '@/components/ui'
import { useAuthStore } from '@/store/authStore'
import { useConfig, useUpdateConfig } from '@/hooks/useData'
import { useProyectos } from '@/features/proyectos/useProyectos'
import { today } from '@/lib/followUps'
import { cn, formatMontos, type Montos } from '@/lib/utils'
import { resumenCobros } from '@/lib/proyectos'
import {
  CATEGORIAS_GASTO, MONEDAS, costeMensual, csvMovimientos, enPesos, etiquetaCategoria, gastosPorCategoria,
  movimientos, periodo, porMoneda, resumir, subperiodos, type Vista,
} from '@/lib/finanzas'
import { finanzasService, type Gasto, type IngresoExtra, type Periodicidad } from '@/services/finanzasService'
import type { Proyecto } from '@/types'

/**
 * Finanzas (0080): cuánto entró, cuánto salió y cuánto quedó, por mes, año o
 * cinco años. Los cobros de proyectos se leen solos; lo único que se apunta a
 * mano son los gastos sueltos, porque las suscripciones también se apuntan
 * solas cada vez que vencen.
 */

const TABS = ['Resumen', 'Gastos', 'Suscripciones', 'Otros ingresos'] as const
type Tab = (typeof TABS)[number]

// Vacíos estables: un `?? []` nuevo en cada render rehace los cálculos.
const SIN_GASTOS: Gasto[] = []
const SIN_EXTRAS: IngresoExtra[] = []

const CLAVE_PCT = 'finanzas_apartar_pct'
const CLAVE_TASA = 'finanzas_tasa_usd'

const rd = (v: number) => `RD$${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(v)}`
const fecha = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })
const vacio = (m: Montos) => Object.values(m).every((v) => !v)
const negativo = (m: Montos) => Object.values(m).some((v) => v < 0)

export function FinanzasPage() {
  const rol = useAuthStore((s) => s.user?.role)
  if (rol && rol !== 'admin') {
    return <EmptyState title="Finanzas es solo para el administrador" description="Aquí se ve la ganancia de la empresa." />
  }
  return <Finanzas />
}

function Finanzas() {
  const qc = useQueryClient()
  const hoy = today()
  const [vista, setVista] = useState<Vista>('mes')
  const [desplaz, setDesplaz] = useState(0)
  const [tab, setTab] = useState<Tab>('Resumen')
  const [ajustes, setAjustes] = useState(false)

  const { data: proyectos = [], isLoading: cargandoP } = useProyectos()
  const gastosQ = useQuery({ queryKey: ['fin-gastos'], queryFn: finanzasService.gastos })
  const subsQ = useQuery({ queryKey: ['fin-subs'], queryFn: finanzasService.suscripciones })
  const extrasQ = useQuery({ queryKey: ['fin-extras'], queryFn: finanzasService.ingresosExtra })
  const { data: config = {} } = useConfig()

  // Al abrir, se apuntan las cuotas de suscripciones que ya vencieron.
  const alDia = useRef(false)
  useEffect(() => {
    if (alDia.current) return
    alDia.current = true
    finanzasService.ponerAlDia()
      .then((n) => {
        if (n > 0) {
          toast.success(n === 1 ? 'Se apuntó 1 cuota de suscripción' : `Se apuntaron ${n} cuotas de suscripciones`)
          qc.invalidateQueries({ queryKey: ['fin-gastos'] })
          qc.invalidateQueries({ queryKey: ['fin-subs'] })
        }
      })
      .catch(() => { /* sin la 0080 aplicada falla; la pantalla avisa abajo */ })
  }, [qc])

  const pct = Number(config[CLAVE_PCT] || 15)
  const tasa = Number(config[CLAVE_TASA] || 0) || undefined

  const gastos = gastosQ.data ?? SIN_GASTOS
  const subs = subsQ.data ?? []
  const extras = extrasQ.data ?? SIN_EXTRAS
  const movs = useMemo(() => movimientos(proyectos, extras, gastos), [proyectos, extras, gastos])
  const per = periodo(vista, hoy, desplaz)
  const res = resumir(movs, per)
  const apartar = porMoneda(res.ingresos, (v) => (v * pct) / 100)

  const porCobrar = useMemo(() => {
    const m: Montos = {}
    for (const p of proyectos) {
      const r = resumenCobros(p, hoy)
      if (r.pendiente > 0) m[p.moneda] = (m[p.moneda] ?? 0) + r.pendiente
    }
    return m
  }, [proyectos, hoy])

  const sinTablas = gastosQ.isError || subsQ.isError || extrasQ.isError
  const cargando = cargandoP || gastosQ.isLoading || subsQ.isLoading || extrasQ.isLoading

  const exportar = () => {
    const filas = movs.filter((x) => x.fecha >= per.desde && x.fecha <= per.hasta)
    const blob = new Blob([csvMovimientos(filas)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `finanzas-${per.titulo.replace(/\s+/g, '-')}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Finanzas"
        subtitle="Lo que entra, lo que sale y lo que te queda"
        actions={
          <>
            <Button size="sm" variant="outline" onClick={exportar} title="Descargar para el contador (Excel)">
              <Download className="h-4 w-4" /> Excel
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAjustes((v) => !v)} title="Ajustes">
              <Settings2 className="h-4 w-4" />
            </Button>
          </>
        }
      />

      {sinTablas && (
        <div className="mb-4 rounded-xl border border-amber-400/50 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          Falta aplicar la migración 0080 en Supabase. Mientras, solo se ven los cobros de proyectos.
        </div>
      )}

      {ajustes && <Ajustes pct={pct} tasa={tasa} onCerrar={() => setAjustes(false)} />}

      {/* Periodo */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-xl border border-border p-0.5">
          {([['mes', 'Mes'], ['anio', 'Año'], ['cinco', '5 años']] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => { setVista(id); setDesplaz(0) }}
              className={cn('rounded-lg px-3 py-1.5 text-sm transition', vista === id ? 'bg-surface-2 font-medium text-fg' : 'text-muted hover:text-fg')}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Button size="icon" variant="ghost" onClick={() => setDesplaz((d) => d - 1)} aria-label="Anterior"><ChevronLeft className="h-4 w-4" /></Button>
          <span className="min-w-[9rem] text-center text-sm font-medium capitalize">{per.titulo}</span>
          <Button size="icon" variant="ghost" onClick={() => setDesplaz((d) => d + 1)} disabled={desplaz >= 0} aria-label="Siguiente"><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>

      {cargando ? (
        <div className="space-y-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>
      ) : (
        <>
          {/* La frase: lo primero que se lee */}
          <div className="card mb-4 p-4 text-[15px] leading-relaxed">
            {vacio(res.ingresos) && vacio(res.gastos) ? (
              <p className="text-muted">En <b className="capitalize">{per.titulo}</b> no hay cobros ni gastos apuntados.</p>
            ) : (
              <p>
                En <b className="capitalize">{per.titulo}</b> entraron <b className="text-emerald-600 dark:text-emerald-400">{formatMontos(res.ingresos)}</b>
                {' '}y salieron <b className="text-red-600 dark:text-red-400">{formatMontos(res.gastos)}</b>.
                {' '}{negativo(res.ganancia) ? 'Perdiste' : 'Te quedaron'} <b>{formatMontos(porMoneda(res.ganancia, Math.abs))}</b>.
                {!vacio(apartar) && <> Guarda <b>{formatMontos(apartar)}</b> para impuestos.</>}
              </p>
            )}
            {!vacio(porCobrar) && (
              <p className="mt-1 text-sm text-muted">Además, los clientes te deben <b className="text-fg">{formatMontos(porCobrar)}</b> en total.</p>
            )}
          </div>

          <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-5 sm:gap-3">
            <Tarjeta icon={<ArrowDownCircle className="h-3.5 w-3.5" />} label="Entró" montos={res.ingresos} tasa={tasa} cls="text-emerald-600 dark:text-emerald-400" />
            <Tarjeta icon={<ArrowUpCircle className="h-3.5 w-3.5" />} label="Salió" montos={res.gastos} tasa={tasa} cls="text-red-600 dark:text-red-400" />
            <Tarjeta icon={<Wallet className="h-3.5 w-3.5" />} label={negativo(res.ganancia) ? 'Perdiste' : 'Te quedó'} montos={porMoneda(res.ganancia, Math.abs)} tasa={tasa} />
            <Tarjeta icon={<PiggyBank className="h-3.5 w-3.5" />} label={`Apartar (${pct} %)`} montos={apartar} tasa={tasa} hint="para impuestos" />
            <Tarjeta icon={<Hourglass className="h-3.5 w-3.5" />} label="Falta por cobrar" montos={porCobrar} tasa={tasa} hint="todos los proyectos" className="col-span-2 sm:col-span-1" />
          </div>

          <div className="card overflow-hidden p-0">
            <div className="flex gap-1 overflow-x-auto border-b border-border px-3 sin-barra sm:px-4">
              {TABS.map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={cn('shrink-0 whitespace-nowrap border-b-2 px-3 py-3 text-sm transition',
                    tab === t ? 'border-primary-400 font-medium text-fg' : 'border-transparent text-muted hover:text-fg')}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="p-4 sm:p-5">
              {tab === 'Resumen' && (
                <ResumenTab vista={vista} per={per} movs={movs} proyectos={proyectos} gastos={gastos} subs={subs} hoy={hoy} tasa={tasa} />
              )}
              {tab === 'Gastos' && <GastosTab gastos={gastos.filter((g) => g.fecha >= per.desde && g.fecha <= per.hasta)} titulo={per.titulo} />}
              {tab === 'Suscripciones' && <SuscripcionesTab subs={subs} hoy={hoy} />}
              {tab === 'Otros ingresos' && <IngresosTab per={per} movs={movs} />}
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-muted">
            Es una estimación para organizarte, no una declaración. El % para impuestos lo cambias en <Settings2 className="inline h-3 w-3" />.
          </p>
        </>
      )}
    </div>
  )
}

function Tarjeta({ icon, label, montos, tasa, cls, hint, className }: {
  icon: React.ReactNode; label: string; montos: Montos; tasa?: number; cls?: string; hint?: string; className?: string
}) {
  const pesos = enPesos(montos, tasa)
  const mixto = Object.values(montos).filter(Boolean).length > 1
  return (
    <div className={cn('card p-3', className)}>
      <p className="t-eyebrow flex items-center gap-1.5 truncate">{icon}{label}</p>
      <p className={cn('t-num mt-1.5 text-lg leading-tight', cls)}>{formatMontos(montos)}</p>
      {mixto && pesos !== null && <p className="mt-0.5 text-[11px] text-muted">≈ {rd(pesos)} en total</p>}
      {hint && <p className="mt-0.5 text-[11px] text-muted">{hint}</p>}
    </div>
  )
}

function Ajustes({ pct, tasa, onCerrar }: { pct: number; tasa?: number; onCerrar: () => void }) {
  const guardar = useUpdateConfig()
  const [p, setP] = useState(String(pct))
  const [t, setT] = useState(tasa ? String(tasa) : '')
  const ok = async () => {
    try {
      await guardar.mutateAsync({ clave: CLAVE_PCT, valor: String(Math.min(60, Math.max(0, Number(p) || 0))) })
      await guardar.mutateAsync({ clave: CLAVE_TASA, valor: t.trim() ? String(Number(t.replace(',', '.')) || '') : '' })
      toast.success('Ajustes guardados')
      onCerrar()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo guardar')
    }
  }
  return (
    <div className="card mb-4 space-y-3 p-4">
      <div className="flex items-center justify-between">
        <p className="t-card">Ajustes</p>
        <button onClick={onCerrar} className="p-1 text-muted" aria-label="Cerrar"><X className="h-4 w-4" /></button>
      </div>
      <label className="block text-sm">
        ¿Qué % de cada cobro apartas para impuestos?
        <Input value={p} onChange={(e) => setP(e.target.value)} inputMode="decimal" className="mt-1 max-w-[8rem]" />
        <span className="mt-1 block text-xs text-muted">Si no lo sabes, 15 % es prudente. Pregúntale a un contador el número exacto.</span>
      </label>
      <label className="block text-sm">
        Tasa del dólar (pesos por cada US$1)
        <Input value={t} onChange={(e) => setT(e.target.value)} inputMode="decimal" placeholder="Ej.: 63" className="mt-1 max-w-[8rem]" />
        <span className="mt-1 block text-xs text-muted">Sirve para ver el total en pesos cuando hay dólares y pesos mezclados.</span>
      </label>
      <div className="flex justify-end">
        <Button size="sm" onClick={ok} disabled={guardar.isPending}>Guardar</Button>
      </div>
    </div>
  )
}

/* ------------------------------ Resumen ------------------------------ */

function ResumenTab({ vista, per, movs, proyectos, gastos, subs, hoy, tasa }: {
  vista: Vista; per: ReturnType<typeof periodo>; movs: ReturnType<typeof movimientos>
  proyectos: Proyecto[]; gastos: Gasto[]
  subs: Awaited<ReturnType<typeof finanzasService.suscripciones>>; hoy: string; tasa?: number
}) {
  const filas = subperiodos(vista, per)
  const cats = gastosPorCategoria(gastos, per)
  const en7 = new Date(Date.parse(`${hoy}T12:00:00`) + 7 * 86_400_000).toISOString().slice(0, 10)
  const renovaciones = subs.filter((s) => s.activa && s.proximaFecha <= en7)
  const listaProyectos = proyectos
    .map((p) => ({ p, r: resumenCobros(p, hoy) }))
    .filter(({ r }) => r.total > 0)
    .sort((a, b) => b.r.pendiente - a.r.pendiente || b.r.total - a.r.total)

  return (
    <div className="space-y-7">
      {filas.length > 0 && (
        <section>
          <h3 className="t-eyebrow mb-2">{vista === 'anio' ? 'Mes a mes' : 'Año a año'}</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[30rem] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-1.5 font-normal">{vista === 'anio' ? 'Mes' : 'Año'}</th>
                  <th className="py-1.5 font-normal">Entró</th>
                  <th className="py-1.5 font-normal">Salió</th>
                  <th className="py-1.5 font-normal">Te quedó</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => {
                  const r = resumir(movs, f)
                  const futuro = f.desde > hoy
                  return (
                    <tr key={f.desde} className={cn('border-t border-border', futuro && 'opacity-40')}>
                      <td className="py-2 capitalize">{f.titulo}</td>
                      <td className="py-2 text-emerald-600 dark:text-emerald-400">{vacio(r.ingresos) ? '—' : formatMontos(r.ingresos)}</td>
                      <td className="py-2 text-red-600 dark:text-red-400">{vacio(r.gastos) ? '—' : formatMontos(r.gastos)}</td>
                      <td className={cn('py-2 font-medium', negativo(r.ganancia) && 'text-red-600 dark:text-red-400')}>
                        {vacio(r.ganancia) ? '—' : formatMontos(r.ganancia)}
                        {(() => { const p = enPesos(r.ganancia, tasa); return p !== null && Object.keys(r.ganancia).length > 1 ? <span className="block text-[11px] font-normal text-muted">≈ {rd(p)}</span> : null })()}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section>
        <h3 className="t-eyebrow mb-2">Cada proyecto: lo que vale, lo cobrado y lo que falta</h3>
        {listaProyectos.length === 0 ? (
          <p className="text-sm text-muted">No hay proyectos con precio.</p>
        ) : (
          <ul className="space-y-2">
            {listaProyectos.map(({ p, r }) => (
              <li key={p.id}>
                <Link to={`/proyectos/${p.id}`} className="block rounded-xl border border-border p-3 transition hover:bg-surface-2/60">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="min-w-0 truncate text-sm font-medium">{p.nombre}</p>
                    <p className="shrink-0 text-xs text-muted">{formatMontos({ [p.moneda]: r.total })}</p>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                    <div className={cn('h-full rounded-full', r.porcentaje === 100 ? 'bg-emerald-500' : 'bg-primary-400')} style={{ width: `${r.porcentaje}%` }} />
                  </div>
                  <div className="mt-1.5 flex justify-between text-xs">
                    <span className="text-emerald-600 dark:text-emerald-400">Cobrado {formatMontos({ [p.moneda]: r.cobrado })}</span>
                    {r.pendiente > 0
                      ? <span className={cn('font-medium', r.vencidos ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400')}>
                          Falta {formatMontos({ [p.moneda]: r.pendiente })}{r.vencidos ? ' · vencido' : ''}
                        </span>
                      : <span className="text-muted">Pagado completo</span>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className="t-eyebrow mb-2">En qué se fue el dinero</h3>
        {cats.length === 0 ? (
          <p className="text-sm text-muted">Sin gastos en este periodo.</p>
        ) : (
          <ul className="space-y-2">
            {cats.map((c) => (
              <li key={c.categoria}>
                <div className="flex justify-between text-sm"><span>{etiquetaCategoria(c.categoria)}</span><span className="text-muted">{formatMontos(c.montos)}</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-red-400" style={{ width: `${Math.max(4, c.peso * 100)}%` }} /></div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {renovaciones.length > 0 && (
        <section>
          <h3 className="t-eyebrow mb-2">Se renuevan esta semana</h3>
          <ul className="space-y-1 text-sm">
            {renovaciones.map((s) => (
              <li key={s.id} className="flex justify-between"><span>{s.nombre} · {fecha(s.proximaFecha)}</span><span className="text-muted">{formatMontos({ [s.moneda]: s.monto })}</span></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

/* ------------------------------ Gastos ------------------------------ */

function GastosTab({ gastos, titulo }: { gastos: Gasto[]; titulo: string }) {
  const qc = useQueryClient()
  const [nuevo, setNuevo] = useState(false)
  const borrar = useMutation({
    mutationFn: finanzasService.borrarGasto,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['fin-gastos'] }); toast.success('Gasto quitado') },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'No se pudo quitar'),
  })
  const verComprobante = async (path: string) => {
    const v = window.open('', '_blank')
    try { const url = await finanzasService.enlaceComprobante(path); if (v) v.location.href = url } catch (e) { v?.close(); toast.error(e instanceof Error ? e.message : 'No se pudo abrir') }
  }
  return (
    <div className="space-y-3">
      {nuevo ? <GastoForm onCerrar={() => setNuevo(false)} /> : <Button size="sm" onClick={() => setNuevo(true)}><Plus className="h-4 w-4" /> Apuntar gasto</Button>}
      {gastos.length === 0 ? (
        <p className="text-sm text-muted">Sin gastos en <span className="capitalize">{titulo}</span>.</p>
      ) : (
        <ul className="divide-y divide-border">
          {gastos.map((g) => (
            <li key={g.id} className="flex items-center gap-2 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{g.concepto}{g.suscripcionId && <Repeat className="ml-1 inline h-3 w-3 text-muted" />}</p>
                <p className="text-xs text-muted">{fecha(g.fecha)} · {etiquetaCategoria(g.categoria)}</p>
              </div>
              {g.comprobantePath && (
                <button onClick={() => verComprobante(g.comprobantePath!)} className="p-2 text-muted hover:text-fg" title="Ver comprobante"><Paperclip className="h-3.5 w-3.5" /></button>
              )}
              <span className="shrink-0 text-sm font-medium text-red-600 dark:text-red-400">{formatMontos({ [g.moneda]: g.monto })}</span>
              <button onClick={() => { if (window.confirm(`¿Quitar «${g.concepto}»?`)) borrar.mutate(g.id) }} className="p-2 text-muted hover:text-red-500" aria-label="Quitar"><Trash2 className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function GastoForm({ onCerrar }: { onCerrar: () => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState({ fecha: today(), concepto: '', categoria: 'herramientas', monto: '', moneda: 'USD', proveedor: '' })
  const [archivo, setArchivo] = useState<File | null>(null)
  const [guardando, setGuardando] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const ok = async () => {
    const monto = Number(f.monto.replace(',', '.'))
    if (!f.concepto.trim() || !monto) { toast.error('Pon qué fue y cuánto costó'); return }
    setGuardando(true)
    try {
      await finanzasService.crearGasto({ fecha: f.fecha, concepto: f.concepto, categoria: f.categoria, monto, moneda: f.moneda, proveedor: f.proveedor }, archivo)
      qc.invalidateQueries({ queryKey: ['fin-gastos'] })
      toast.success('Gasto apuntado')
      onCerrar()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'No se pudo guardar') } finally { setGuardando(false) }
  }
  return (
    <Formulario titulo="Nuevo gasto" onCerrar={onCerrar} onGuardar={ok} guardando={guardando}>
      <Input value={f.concepto} onChange={(e) => setF({ ...f, concepto: e.target.value })} placeholder="¿Qué fue? (ej.: Dominio cliente X)" />
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        <Input value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} inputMode="decimal" placeholder="Cuánto" />
        <Select value={f.moneda} onChange={(e) => setF({ ...f, moneda: e.target.value })}>{MONEDAS.map((m) => <option key={m}>{m}</option>)}</Select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
          {CATEGORIAS_GASTO.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </Select>
        <Input type="date" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} />
      </div>
      <input ref={input} type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
      <Button size="sm" variant="outline" className="w-full" onClick={() => input.current?.click()}>
        <Paperclip className="h-4 w-4" /> {archivo ? archivo.name : 'Foto de la factura (opcional)'}
      </Button>
    </Formulario>
  )
}

/* ------------------------------ Suscripciones ------------------------------ */

function SuscripcionesTab({ subs, hoy }: { subs: Awaited<ReturnType<typeof finanzasService.suscripciones>>; hoy: string }) {
  const qc = useQueryClient()
  const [nuevo, setNuevo] = useState(false)
  const refrescar = () => qc.invalidateQueries({ queryKey: ['fin-subs'] })
  const pausar = useMutation({ mutationFn: ({ id, activa }: { id: string; activa: boolean }) => finanzasService.pausarSuscripcion(id, activa), onSuccess: refrescar })
  const borrar = useMutation({ mutationFn: finanzasService.borrarSuscripcion, onSuccess: () => { refrescar(); toast.success('Suscripción quitada') } })
  const mes = costeMensual(subs)
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Se apuntan solas como gasto el día que se cobran. {!vacio(mes) && <>Te cuestan unos <b className="text-fg">{formatMontos(mes)}</b> al mes.</>}
      </p>
      {nuevo ? <SuscripcionForm onCerrar={() => setNuevo(false)} /> : <Button size="sm" onClick={() => setNuevo(true)}><Plus className="h-4 w-4" /> Añadir suscripción</Button>}
      <ul className="divide-y divide-border">
        {subs.map((s) => (
          <li key={s.id} className={cn('flex items-center gap-2 py-2.5', !s.activa && 'opacity-50')}>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{s.nombre}</p>
              <p className="text-xs text-muted">
                {s.periodicidad === 'anual' ? 'Cada año' : 'Cada mes'} · {s.activa ? `próximo cobro ${fecha(s.proximaFecha)}` : 'en pausa'}
                {s.activa && s.proximaFecha <= hoy && ' · hoy'}
              </p>
            </div>
            <span className="shrink-0 text-sm font-medium">{formatMontos({ [s.moneda]: s.monto })}</span>
            <button onClick={() => pausar.mutate({ id: s.id, activa: !s.activa })} className="p-2 text-muted hover:text-fg" title={s.activa ? 'Pausar' : 'Reanudar'}>
              {s.activa ? <PauseCircle className="h-4 w-4" /> : <PlayCircle className="h-4 w-4" />}
            </button>
            <button onClick={() => { if (window.confirm(`¿Quitar «${s.nombre}»? Los gastos ya apuntados se quedan.`)) borrar.mutate(s.id) }} className="p-2 text-muted hover:text-red-500" aria-label="Quitar"><Trash2 className="h-3.5 w-3.5" /></button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function SuscripcionForm({ onCerrar }: { onCerrar: () => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState({ nombre: '', monto: '', moneda: 'USD', periodicidad: 'mensual' as Periodicidad, proximaFecha: today(), categoria: 'herramientas' })
  const [guardando, setGuardando] = useState(false)
  const ok = async () => {
    const monto = Number(f.monto.replace(',', '.'))
    if (!f.nombre.trim() || !monto) { toast.error('Pon el nombre y cuánto cuesta'); return }
    setGuardando(true)
    try {
      await finanzasService.crearSuscripcion({ ...f, monto })
      // Si el primer cobro es hoy o ya pasó, se apunta al momento.
      await finanzasService.ponerAlDia()
      qc.invalidateQueries({ queryKey: ['fin-subs'] })
      qc.invalidateQueries({ queryKey: ['fin-gastos'] })
      toast.success('Suscripción añadida')
      onCerrar()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'No se pudo guardar') } finally { setGuardando(false) }
  }
  return (
    <Formulario titulo="Nueva suscripción" onCerrar={onCerrar} onGuardar={ok} guardando={guardando}>
      <Input value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="Nombre (ej.: Webflow, Hostinger, Claude)" />
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        <Input value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} inputMode="decimal" placeholder="Cuánto" />
        <Select value={f.moneda} onChange={(e) => setF({ ...f, moneda: e.target.value })}>{MONEDAS.map((m) => <option key={m}>{m}</option>)}</Select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select value={f.periodicidad} onChange={(e) => setF({ ...f, periodicidad: e.target.value as Periodicidad })}>
          <option value="mensual">Cada mes</option>
          <option value="anual">Cada año</option>
        </Select>
        <Select value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
          {CATEGORIAS_GASTO.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </Select>
      </div>
      <label className="block text-xs text-muted">
        Próximo cobro
        <Input type="date" value={f.proximaFecha} onChange={(e) => setF({ ...f, proximaFecha: e.target.value })} className="mt-1" />
      </label>
    </Formulario>
  )
}

/* ------------------------------ Otros ingresos ------------------------------ */

function IngresosTab({ per, movs }: { per: ReturnType<typeof periodo>; movs: ReturnType<typeof movimientos> }) {
  const qc = useQueryClient()
  const [nuevo, setNuevo] = useState(false)
  const borrar = useMutation({ mutationFn: finanzasService.borrarIngreso, onSuccess: () => { qc.invalidateQueries({ queryKey: ['fin-extras'] }); toast.success('Ingreso quitado') } })
  const ingresos = movs.filter((x) => x.tipo === 'ingreso' && x.fecha >= per.desde && x.fecha <= per.hasta)
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Los cobros de proyectos salen solos (se marcan en Cobros de cada proyecto). Aquí apuntas lo demás: un mantenimiento, un hosting que revendes…</p>
      {nuevo ? <IngresoForm onCerrar={() => setNuevo(false)} /> : <Button size="sm" onClick={() => setNuevo(true)}><Plus className="h-4 w-4" /> Apuntar ingreso</Button>}
      <ul className="divide-y divide-border">
        {ingresos.length === 0 && <li className="py-2 text-sm text-muted">Sin ingresos en <span className="capitalize">{per.titulo}</span>.</li>}
        {ingresos.map((x, i) => (
            <li key={`${x.fecha}-${i}`} className="flex items-center gap-2 py-2.5">
              <div className="min-w-0 flex-1">
                {x.proyectoId
                  ? <Link to={`/proyectos/${x.proyectoId}`} className="block truncate text-sm hover:text-primary-600">{x.concepto}</Link>
                  : <p className="truncate text-sm">{x.concepto}</p>}
                <p className="text-xs text-muted">{fecha(x.fecha)} · {x.origen === 'proyecto' ? 'Cobro de proyecto' : 'Ingreso suelto'}</p>
              </div>
              <span className="shrink-0 text-sm font-medium text-emerald-600 dark:text-emerald-400">{formatMontos({ [x.moneda]: x.monto })}</span>
              {x.origen === 'extra' && x.id && <button onClick={() => { if (window.confirm(`¿Quitar «${x.concepto}»?`)) borrar.mutate(x.id!) }} className="p-2 text-muted hover:text-red-500" aria-label="Quitar"><Trash2 className="h-3.5 w-3.5" /></button>}
            </li>
        ))}
      </ul>
    </div>
  )
}

function IngresoForm({ onCerrar }: { onCerrar: () => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState({ fecha: today(), concepto: '', monto: '', moneda: 'USD', cliente: '' })
  const [guardando, setGuardando] = useState(false)
  const ok = async () => {
    const monto = Number(f.monto.replace(',', '.'))
    if (!f.concepto.trim() || !monto) { toast.error('Pon qué fue y cuánto entró'); return }
    setGuardando(true)
    try {
      await finanzasService.crearIngreso({ ...f, monto })
      qc.invalidateQueries({ queryKey: ['fin-extras'] })
      toast.success('Ingreso apuntado')
      onCerrar()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'No se pudo guardar') } finally { setGuardando(false) }
  }
  return (
    <Formulario titulo="Nuevo ingreso" onCerrar={onCerrar} onGuardar={ok} guardando={guardando}>
      <Input value={f.concepto} onChange={(e) => setF({ ...f, concepto: e.target.value })} placeholder="¿Qué fue? (ej.: Mantenimiento web diciembre)" />
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        <Input value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} inputMode="decimal" placeholder="Cuánto" />
        <Select value={f.moneda} onChange={(e) => setF({ ...f, moneda: e.target.value })}>{MONEDAS.map((m) => <option key={m}>{m}</option>)}</Select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Input value={f.cliente} onChange={(e) => setF({ ...f, cliente: e.target.value })} placeholder="Cliente (opcional)" />
        <Input type="date" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} />
      </div>
    </Formulario>
  )
}

function Formulario({ titulo, onCerrar, onGuardar, guardando, children }: {
  titulo: string; onCerrar: () => void; onGuardar: () => void; guardando: boolean; children: React.ReactNode
}) {
  return (
    <div className="space-y-2.5 rounded-xl border border-primary-300/60 bg-surface-2/40 p-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">{titulo}</p>
        <button onClick={onCerrar} className="p-1.5 text-muted" aria-label="Cerrar"><X className="h-4 w-4" /></button>
      </div>
      {children}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCerrar} disabled={guardando}>Cancelar</Button>
        <Button size="sm" onClick={onGuardar} disabled={guardando}>
          {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Guardar
        </Button>
      </div>
    </div>
  )
}
