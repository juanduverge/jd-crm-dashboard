import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { ArrowDownCircle, ArrowUpCircle, ChevronDown, Loader2, Paperclip, Plus, Repeat } from 'lucide-react'
import { Button, Input, Select } from '@/components/ui'
import { Modal } from '@/components/ui/Modal'
import { today } from '@/lib/followUps'
import { CATEGORIAS_GASTO, MONEDAS } from '@/lib/finanzas'
import { finanzasService, type Periodicidad } from '@/services/finanzasService'

/**
 * El botón «+ Nuevo» de QuickBooks: un solo sitio para apuntar cualquier
 * cosa. Los formularios se abren en ventana (en el móvil, hoja desde abajo).
 */

export type QueApuntar = 'gasto' | 'ingreso' | 'suscripcion'

export function NuevoMenu({ onElegir }: { onElegir: (q: QueApuntar) => void }) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false) }
    document.addEventListener('mousedown', fuera)
    return () => document.removeEventListener('mousedown', fuera)
  }, [abierto])

  const opcion = (q: QueApuntar, icono: React.ReactNode, titulo: string, sub: string) => (
    <button
      onClick={() => { setAbierto(false); onElegir(q) }}
      className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-surface-2"
    >
      <span className="mt-0.5">{icono}</span>
      <span>
        <span className="block text-sm font-medium text-fg">{titulo}</span>
        <span className="block text-xs text-muted">{sub}</span>
      </span>
    </button>
  )

  return (
    <div ref={caja} className="relative">
      <Button size="sm" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}>
        <Plus className="h-4 w-4" /> Nuevo <ChevronDown className="h-3.5 w-3.5 opacity-70" />
      </Button>
      {abierto && (
        <div className="absolute right-0 z-30 mt-1.5 w-64 rounded-xl border border-border bg-surface p-1.5 shadow-card-hover">
          {opcion('gasto', <ArrowUpCircle className="h-4 w-4 text-[#ff7448]" />, 'Gasto', 'Una compra, un pago a alguien')}
          {opcion('ingreso', <ArrowDownCircle className="h-4 w-4 text-emerald-600" />, 'Ingreso', 'Lo que no es cobro de proyecto')}
          {opcion('suscripcion', <Repeat className="h-4 w-4 text-[#6248ff]" />, 'Suscripción', 'Se apunta sola cada mes o año')}
          <p className="border-t border-border px-3 pb-1 pt-2 text-[11px] leading-snug text-muted">
            Los cobros de proyectos no se apuntan aquí: se marcan en Cobros de cada proyecto y salen solos.
          </p>
        </div>
      )}
    </div>
  )
}

export function FormularioNuevo({ que, onCerrar }: { que: QueApuntar | null; onCerrar: () => void }) {
  const titulo = que === 'gasto' ? 'Nuevo gasto' : que === 'ingreso' ? 'Nuevo ingreso' : 'Nueva suscripción'
  return (
    <Modal open={!!que} onClose={onCerrar} title={titulo}>
      {que === 'gasto' && <GastoForm onCerrar={onCerrar} />}
      {que === 'ingreso' && <IngresoForm onCerrar={onCerrar} />}
      {que === 'suscripcion' && <SuscripcionForm onCerrar={onCerrar} />}
    </Modal>
  )
}

const aNumero = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'))

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="t-label mb-1">{label}</span>{children}</label>
}

function Pie({ onCerrar, guardando }: { onCerrar: () => void; guardando: boolean }) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <Button type="button" variant="ghost" onClick={onCerrar} disabled={guardando}>Cancelar</Button>
      <Button type="submit" disabled={guardando}>
        {guardando && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
      </Button>
    </div>
  )
}

function GastoForm({ onCerrar }: { onCerrar: () => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState({ fecha: today(), concepto: '', categoria: 'herramientas', monto: '', moneda: 'USD', proveedor: '' })
  const [archivo, setArchivo] = useState<File | null>(null)
  const [guardando, setGuardando] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const ok = async (e: React.FormEvent) => {
    e.preventDefault()
    const monto = aNumero(f.monto)
    if (!f.concepto.trim() || !monto) { toast.error('Pon qué fue y cuánto costó'); return }
    setGuardando(true)
    try {
      await finanzasService.crearGasto({ fecha: f.fecha, concepto: f.concepto, categoria: f.categoria, monto, moneda: f.moneda, proveedor: f.proveedor }, archivo)
      qc.invalidateQueries({ queryKey: ['fin-gastos'] })
      toast.success('Gasto apuntado')
      onCerrar()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'No se pudo guardar') } finally { setGuardando(false) }
  }
  return (
    <form onSubmit={ok} className="space-y-3">
      <Campo label="¿Qué fue?">
        <Input autoFocus value={f.concepto} onChange={(e) => setF({ ...f, concepto: e.target.value })} placeholder="Ej.: Dominio del cliente X" />
      </Campo>
      <div className="grid grid-cols-[1fr_6.5rem] gap-2">
        <Campo label="Importe"><Input value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} inputMode="decimal" placeholder="0.00" /></Campo>
        <Campo label="Moneda"><Select value={f.moneda} onChange={(e) => setF({ ...f, moneda: e.target.value })}>{MONEDAS.map((m) => <option key={m}>{m}</option>)}</Select></Campo>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Campo label="Categoría">
          <Select value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
            {CATEGORIAS_GASTO.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </Select>
        </Campo>
        <Campo label="Fecha"><Input type="date" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></Campo>
      </div>
      <Campo label="Proveedor (opcional)">
        <Input value={f.proveedor} onChange={(e) => setF({ ...f, proveedor: e.target.value })} placeholder="Ej.: Hostinger" />
      </Campo>
      <input ref={input} type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
      <Button type="button" size="sm" variant="outline" className="w-full" onClick={() => input.current?.click()}>
        <Paperclip className="h-4 w-4" /> {archivo ? archivo.name : 'Foto de la factura (opcional)'}
      </Button>
      <Pie onCerrar={onCerrar} guardando={guardando} />
    </form>
  )
}

function IngresoForm({ onCerrar }: { onCerrar: () => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState({ fecha: today(), concepto: '', monto: '', moneda: 'USD', cliente: '' })
  const [guardando, setGuardando] = useState(false)
  const ok = async (e: React.FormEvent) => {
    e.preventDefault()
    const monto = aNumero(f.monto)
    if (!f.concepto.trim() || !monto) { toast.error('Pon qué fue y cuánto entró'); return }
    setGuardando(true)
    try {
      await finanzasService.crearIngreso({ ...f, monto })
      qc.invalidateQueries({ queryKey: ['fin-extras'] })
      toast.success('Ingreso apuntado')
      onCerrar()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'No se pudo guardar') } finally { setGuardando(false) }
  }
  return (
    <form onSubmit={ok} className="space-y-3">
      <Campo label="¿Qué fue?">
        <Input autoFocus value={f.concepto} onChange={(e) => setF({ ...f, concepto: e.target.value })} placeholder="Ej.: Mantenimiento web de diciembre" />
      </Campo>
      <div className="grid grid-cols-[1fr_6.5rem] gap-2">
        <Campo label="Importe"><Input value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} inputMode="decimal" placeholder="0.00" /></Campo>
        <Campo label="Moneda"><Select value={f.moneda} onChange={(e) => setF({ ...f, moneda: e.target.value })}>{MONEDAS.map((m) => <option key={m}>{m}</option>)}</Select></Campo>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Campo label="Cliente (opcional)"><Input value={f.cliente} onChange={(e) => setF({ ...f, cliente: e.target.value })} /></Campo>
        <Campo label="Fecha"><Input type="date" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></Campo>
      </div>
      <Pie onCerrar={onCerrar} guardando={guardando} />
    </form>
  )
}

function SuscripcionForm({ onCerrar }: { onCerrar: () => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState({ nombre: '', monto: '', moneda: 'USD', periodicidad: 'mensual' as Periodicidad, proximaFecha: today(), categoria: 'herramientas' })
  const [guardando, setGuardando] = useState(false)
  const ok = async (e: React.FormEvent) => {
    e.preventDefault()
    const monto = aNumero(f.monto)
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
    } catch (err) { toast.error(err instanceof Error ? err.message : 'No se pudo guardar') } finally { setGuardando(false) }
  }
  return (
    <form onSubmit={ok} className="space-y-3">
      <Campo label="Nombre">
        <Input autoFocus value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="Ej.: Webflow, Hostinger, Claude" />
      </Campo>
      <div className="grid grid-cols-[1fr_6.5rem] gap-2">
        <Campo label="Importe"><Input value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} inputMode="decimal" placeholder="0.00" /></Campo>
        <Campo label="Moneda"><Select value={f.moneda} onChange={(e) => setF({ ...f, moneda: e.target.value })}>{MONEDAS.map((m) => <option key={m}>{m}</option>)}</Select></Campo>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Campo label="Se cobra">
          <Select value={f.periodicidad} onChange={(e) => setF({ ...f, periodicidad: e.target.value as Periodicidad })}>
            <option value="mensual">Cada mes</option>
            <option value="anual">Cada año</option>
          </Select>
        </Campo>
        <Campo label="Categoría">
          <Select value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
            {CATEGORIAS_GASTO.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </Select>
        </Campo>
      </div>
      <Campo label="Próximo cobro"><Input type="date" value={f.proximaFecha} onChange={(e) => setF({ ...f, proximaFecha: e.target.value })} /></Campo>
      <Pie onCerrar={onCerrar} guardando={guardando} />
    </form>
  )
}
