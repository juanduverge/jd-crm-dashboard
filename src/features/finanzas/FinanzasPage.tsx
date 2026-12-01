import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { ChevronLeft, ChevronRight, Download, Settings2, X } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button, EmptyState, Input, Skeleton } from '@/components/ui'
import { useAuthStore } from '@/store/authStore'
import { useConfig, useUpdateConfig } from '@/hooks/useData'
import { useProyectos } from '@/features/proyectos/useProyectos'
import { today } from '@/lib/followUps'
import { cn } from '@/lib/utils'
import {
  csvMovimientos, monedasFuera, movimientos, periodo, periodoAnterior, type MonedaInforme, type Vista,
} from '@/lib/finanzas'
import { finanzasService, type Gasto, type IngresoExtra, type Suscripcion } from '@/services/finanzasService'
import type { DatosFinanzas } from './datos'
import { FormularioNuevo, NuevoMenu, type QueApuntar } from './Formularios'
import { Panel } from './Panel'
import { Movimientos } from './Movimientos'
import { PorCobrar } from './PorCobrar'
import { EstadoResultados } from './EstadoResultados'
import { Suscripciones } from './Suscripciones'

/**
 * Finanzas (0080), con la forma de las plataformas de contabilidad tipo
 * QuickBooks: un panel con gráficas, el registro de movimientos, lo que te
 * deben por antigüedad, el estado de resultados y las suscripciones.
 * Los cobros de proyectos se leen solos; las suscripciones se apuntan solas.
 */

const TABS = ['Panel', 'Movimientos', 'Por cobrar', 'Estado de resultados', 'Suscripciones'] as const
type Tab = (typeof TABS)[number]

// Vacíos estables: un `?? []` nuevo en cada render rehace los cálculos.
const SIN_GASTOS: Gasto[] = []
const SIN_EXTRAS: IngresoExtra[] = []
const SIN_SUBS: Suscripcion[] = []

const CLAVE_PCT = 'finanzas_apartar_pct'
const CLAVE_TASA = 'finanzas_tasa_usd'
const CLAVE_MONEDA = 'finanzas_moneda_informe'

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
  const [tab, setTab] = useState<Tab>('Panel')
  const [ajustes, setAjustes] = useState(false)
  const [nuevo, setNuevo] = useState<QueApuntar | null>(null)

  const { data: proyectos = [], isLoading: cargandoP } = useProyectos()
  const gastosQ = useQuery({ queryKey: ['fin-gastos'], queryFn: finanzasService.gastos })
  const subsQ = useQuery({ queryKey: ['fin-subs'], queryFn: finanzasService.suscripciones })
  const extrasQ = useQuery({ queryKey: ['fin-extras'], queryFn: finanzasService.ingresosExtra })
  const { data: config = {} } = useConfig()
  const guardarConfig = useUpdateConfig()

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
  const mon: MonedaInforme = config[CLAVE_MONEDA] === 'DOP' ? 'DOP' : 'USD'
  const cambiarMoneda = (m: MonedaInforme) => {
    guardarConfig.mutate({ clave: CLAVE_MONEDA, valor: m }, { onError: () => toast.error('No se pudo guardar la moneda') })
  }

  const gastos = gastosQ.data ?? SIN_GASTOS
  const subs = subsQ.data ?? SIN_SUBS
  const extras = extrasQ.data ?? SIN_EXTRAS
  const movs = useMemo(() => movimientos(proyectos, extras, gastos), [proyectos, extras, gastos])
  const per = periodo(vista, hoy, desplaz)
  const perAnt = periodoAnterior(vista, hoy, desplaz)

  // Lo que no se puede pasar a la moneda del informe: se avisa, no se esconde.
  const deudas = proyectos.flatMap((p) => p.pagos.filter((g) => !g.cobradoEn).map((g) => ({ monto: g.monto, moneda: p.moneda })))
  const fuera = monedasFuera([...movs, ...deudas, ...subs], mon, tasa)

  const sinTablas = gastosQ.isError || subsQ.isError || extrasQ.isError
  const cargando = cargandoP || gastosQ.isLoading || subsQ.isLoading || extrasQ.isLoading

  const d: DatosFinanzas = { movs, proyectos, gastos, subs, vista, per, perAnt, hoy, mon, tasa, pct }

  const exportar = () => {
    const filas = movs.filter((x) => x.fecha >= per.desde && x.fecha <= per.hasta)
    const blob = new Blob([csvMovimientos(filas)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `finanzas-${per.titulo.replace(/\s+/g, '-')}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  // El periodo no aplica a Por cobrar ni a Suscripciones: ahí se esconde.
  const usaPeriodo = tab === 'Panel' || tab === 'Movimientos' || tab === 'Estado de resultados'

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Finanzas"
        subtitle="Lo que entra, lo que sale y lo que te queda"
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={exportar} title="Descargar los movimientos del periodo para el contador (Excel)">
              <Download className="h-4 w-4" /><span className="hidden sm:inline">Excel</span>
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAjustes((v) => !v)} title="Ajustes" aria-label="Ajustes">
              <Settings2 className="h-4 w-4" />
            </Button>
            <NuevoMenu onElegir={setNuevo} />
          </>
        }
      />

      {sinTablas && (
        <div className="mb-4 rounded-xl border border-amber-400/50 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          Falta aplicar la migración 0080 en Supabase. Mientras, solo se ven los cobros de proyectos.
        </div>
      )}

      {ajustes && <Ajustes pct={pct} tasa={tasa} onCerrar={() => setAjustes(false)} />}

      {fuera.length > 0 && !ajustes && (
        <AvisoTasa fuera={fuera} mon={mon} onPoner={() => setAjustes(true)} />
      )}

      {/* Pestañas arriba, como la navegación de QuickBooks */}
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-border sin-barra">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn('shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm transition',
              tab === t ? 'border-primary-400 font-semibold text-fg' : 'border-transparent text-muted hover:text-fg')}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Periodo y moneda */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        {usaPeriodo ? (
          <div className="flex flex-wrap items-center gap-2">
            <Segmentado
              valor={vista}
              opciones={[['mes', 'Mes'], ['anio', 'Año'], ['cinco', '5 años']]}
              onCambio={(v) => { setVista(v); setDesplaz(0) }}
            />
            <div className="flex items-center">
              <Button size="icon" variant="ghost" onClick={() => setDesplaz((x) => x - 1)} aria-label="Anterior"><ChevronLeft className="h-4 w-4" /></Button>
              <span className="min-w-[8.5rem] text-center text-sm font-semibold capitalize">{per.titulo}</span>
              <Button size="icon" variant="ghost" onClick={() => setDesplaz((x) => x + 1)} disabled={desplaz >= 0} aria-label="Siguiente"><ChevronRight className="h-4 w-4" /></Button>
            </div>
            {desplaz !== 0 && <button onClick={() => setDesplaz(0)} className="text-xs font-medium text-primary-600 hover:underline">Volver a hoy</button>}
          </div>
        ) : <span />}
        <div className="flex items-center gap-2 text-xs text-muted">
          <span className="hidden sm:inline">Ver en</span>
          <Segmentado valor={mon} opciones={[['USD', 'US$'], ['DOP', 'RD$']]} onCambio={cambiarMoneda} />
        </div>
      </div>

      {cargando ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32 w-full" />)}</div>
          <Skeleton className="h-80 w-full" />
        </div>
      ) : (
        <>
          {tab === 'Panel' && <Panel d={d} onVer={setTab} />}
          {tab === 'Movimientos' && <Movimientos d={d} />}
          {tab === 'Por cobrar' && <PorCobrar d={d} />}
          {tab === 'Estado de resultados' && <EstadoResultados d={d} />}
          {tab === 'Suscripciones' && <Suscripciones d={d} onNueva={() => setNuevo('suscripcion')} />}
        </>
      )}

      <FormularioNuevo que={nuevo} onCerrar={() => setNuevo(null)} />
    </div>
  )
}

function Segmentado<T extends string>({ valor, opciones, onCambio }: { valor: T; opciones: readonly (readonly [T, string])[]; onCambio: (v: T) => void }) {
  return (
    <div className="flex rounded-xl border border-border bg-surface p-0.5">
      {opciones.map(([id, label]) => (
        <button
          key={id}
          onClick={() => onCambio(id)}
          className={cn('rounded-lg px-3 py-1.5 text-sm transition', valor === id ? 'bg-surface-2 font-semibold text-fg shadow-sm' : 'text-muted hover:text-fg')}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function AvisoTasa({ fuera, mon, onPoner }: { fuera: string[]; mon: MonedaInforme; onPoner: () => void }) {
  const nombres: Record<string, string> = { USD: 'dólares', DOP: 'pesos', EUR: 'euros' }
  const soloEur = fuera.every((m) => m === 'EUR')
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
      <span>
        Hay importes en {fuera.map((m) => nombres[m] ?? m).join(' y ')} que no entran en las cifras en {mon === 'USD' ? 'dólares' : 'pesos'}
        {soloEur ? ' (los euros todavía no se convierten).' : ' porque falta la tasa del dólar.'}
      </span>
      {!soloEur && <Button size="sm" variant="outline" onClick={onPoner}>Poner la tasa</Button>}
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
        <p className="t-card">Ajustes de finanzas</p>
        <button onClick={onCerrar} className="p-1 text-muted" aria-label="Cerrar"><X className="h-4 w-4" /></button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          Tasa del dólar (pesos por cada US$1)
          <Input value={t} onChange={(e) => setT(e.target.value)} inputMode="decimal" placeholder="Ej.: 63" className="mt-1 max-w-[8rem]" autoFocus={!tasa} />
          <span className="mt-1 block text-xs text-muted">Con ella se juntan dólares y pesos en las gráficas y totales.</span>
        </label>
        <label className="block text-sm">
          ¿Qué % de cada cobro apartas para impuestos?
          <Input value={p} onChange={(e) => setP(e.target.value)} inputMode="decimal" className="mt-1 max-w-[8rem]" />
          <span className="mt-1 block text-xs text-muted">Si no lo sabes, 15 % es prudente. Pregúntale a un contador el número exacto.</span>
        </label>
      </div>
      <div className="flex justify-end">
        <Button size="sm" onClick={ok} disabled={guardar.isPending}>Guardar</Button>
      </div>
    </div>
  )
}
