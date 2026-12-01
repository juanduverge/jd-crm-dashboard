import { lazy, Suspense, useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { useAuthStore } from './store/authStore'
import { AppLayout } from './components/layout/AppLayout'
import { LoginPage } from './features/auth/LoginPage'

const DashboardPage = lazy(() => import('./features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const LeadsPage = lazy(() => import('./features/leads/LeadsPage').then((m) => ({ default: m.LeadsPage })))
const CampaignsPage = lazy(() => import('./features/campaigns/CampaignsPage').then((m) => ({ default: m.CampaignsPage })))
const MapaPage = lazy(() => import('./features/mapa/MapaPage').then((m) => ({ default: m.MapaPage })))
const PipelinePage = lazy(() => import('./features/pipeline/PipelinePage').then((m) => ({ default: m.PipelinePage })))
const InboxPage = lazy(() => import('./features/inbox/InboxPage').then((m) => ({ default: m.InboxPage })))
const WebLeadsPage = lazy(() => import('./features/webleads/WebLeadsPage').then((m) => ({ default: m.WebLeadsPage })))
const ContenidoPage = lazy(() => import('./features/contenido/ContenidoPage'))
const ContenidoGrupoPage = lazy(() => import('./features/contenido/GrupoPage'))
const ContenidoEditorPage = lazy(() => import('./features/contenido/EditorPage'))
// Productividad: cada módulo es su propio chunk. Antes las seis vistas
// compartían uno solo de ~50KB que se cargaba entero para ver una.
const MiDiaPage = lazy(() => import('./features/productividad/hoy/MiDiaPage'))
const MetasPage = lazy(() => import('./features/productividad/metas/MetasMesPage'))
const HorarioPage = lazy(() => import('./features/productividad/horario/HorarioPage'))
const CalendarioPage = lazy(() => import('./features/productividad/calendario/CalendarioPage'))
const TareasPage = lazy(() => import('./features/productividad/tareas/TareasPage'))
const TiempoPage = lazy(() => import('./features/productividad/tiempo/TiempoPage'))
const RendimientoPage = lazy(() => import('./features/productividad/rendimiento/RendimientoPage'))
const FollowUpsPage = lazy(() => import('./features/followups/FollowUpsPage').then((m) => ({ default: m.FollowUpsPage })))
const ProyectosPage = lazy(() => import('./features/proyectos/ProyectosPage').then((m) => ({ default: m.ProyectosPage })))
const ProyectoPage = lazy(() => import('./features/proyectos/ProyectoPage').then((m) => ({ default: m.ProyectoPage })))
const FinanzasPage = lazy(() => import('./features/finanzas/FinanzasPage').then((m) => ({ default: m.FinanzasPage })))
const ArchivoPage = lazy(() => import('./features/archivo/ArchivoPage').then((m) => ({ default: m.ArchivoPage })))
const MessagesPage = lazy(() => import('./features/messages/MessagesPage').then((m) => ({ default: m.MessagesPage })))
const CorreosProgramadosPage = lazy(() => import('./features/correos/CorreosProgramadosPage').then((m) => ({ default: m.CorreosProgramadosPage })))
const AnalyticsPage = lazy(() => import('./features/analytics/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const ServidorPage = lazy(() => import('./features/servidor/ServidorPage').then((m) => ({ default: m.ServidorPage })))
const TrashPage = lazy(() => import('./features/trash/TrashPage').then((m) => ({ default: m.TrashPage })))

function RequireAuth({ children }: { children: JSX.Element }) {
  const isAuth = useAuthStore((s) => s.isAuthenticated)
  const initializing = useAuthStore((s) => s.initializing)
  if (initializing) return <RouteFallback />
  return isAuth ? children : <Navigate to="/login" replace />
}

function RouteFallback() {
  return (
    <div className="flex h-[60vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary-400 border-t-transparent" />
    </div>
  )
}

export default function App() {
  const init = useAuthStore((s) => s.init)
  useEffect(() => {
    init()
  }, [init])

  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/"
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route index element={<Suspense fallback={<RouteFallback />}><DashboardPage /></Suspense>} />
          <Route path="leads" element={<Suspense fallback={<RouteFallback />}><LeadsPage /></Suspense>} />
          <Route path="campaigns" element={<Suspense fallback={<RouteFallback />}><CampaignsPage /></Suspense>} />
          <Route path="mapa" element={<Suspense fallback={<RouteFallback />}><MapaPage /></Suspense>} />
          <Route path="pipeline" element={<Suspense fallback={<RouteFallback />}><PipelinePage /></Suspense>} />
          <Route path="inbox" element={<Suspense fallback={<RouteFallback />}><InboxPage /></Suspense>} />
          <Route path="web-leads" element={<Suspense fallback={<RouteFallback />}><WebLeadsPage /></Suspense>} />
          <Route path="contenido" element={<Suspense fallback={<RouteFallback />}><ContenidoPage /></Suspense>} />
          <Route path="contenido/grupo/:groupId" element={<Suspense fallback={<RouteFallback />}><ContenidoGrupoPage /></Suspense>} />
          <Route path="contenido/item/:itemId" element={<Suspense fallback={<RouteFallback />}><ContenidoEditorPage /></Suspense>} />

          {/* Productividad */}
          <Route path="productividad" element={<Navigate to="/productividad/hoy" replace />} />
          <Route path="productividad/hoy" element={<Suspense fallback={<RouteFallback />}><MiDiaPage /></Suspense>} />
          <Route path="productividad/metas" element={<Suspense fallback={<RouteFallback />}><MetasPage /></Suspense>} />
          {/* Las metas de semana y día en cascada se retiraron (20-nov); los enlaces viejos van a Metas. */}
          <Route path="productividad/metas/:periodo" element={<Navigate to="/productividad/metas" replace />} />
          <Route path="productividad/horario" element={<Suspense fallback={<RouteFallback />}><HorarioPage /></Suspense>} />
          <Route path="productividad/calendario" element={<Suspense fallback={<RouteFallback />}><CalendarioPage /></Suspense>} />
          <Route path="productividad/tareas" element={<Suspense fallback={<RouteFallback />}><TareasPage /></Suspense>} />
          <Route path="productividad/tiempo" element={<Suspense fallback={<RouteFallback />}><TiempoPage /></Suspense>} />
          <Route path="productividad/rendimiento" element={<Suspense fallback={<RouteFallback />}><RendimientoPage /></Suspense>} />
          <Route path="productividad/metricas" element={<Navigate to="/productividad/rendimiento" replace />} />
          {/* La ruta antigua sigue viva para no romper enlaces ya guardados. */}
          <Route path="tareas" element={<Navigate to="/productividad/tareas" replace />} />

          <Route path="seguimientos" element={<Suspense fallback={<RouteFallback />}><FollowUpsPage /></Suspense>} />
          <Route path="proyectos" element={<Suspense fallback={<RouteFallback />}><ProyectosPage /></Suspense>} />
          <Route path="proyectos/:id" element={<Suspense fallback={<RouteFallback />}><ProyectoPage /></Suspense>} />
          <Route path="finanzas" element={<Suspense fallback={<RouteFallback />}><FinanzasPage /></Suspense>} />
          <Route path="archivo" element={<Suspense fallback={<RouteFallback />}><ArchivoPage /></Suspense>} />
          <Route path="messages" element={<Suspense fallback={<RouteFallback />}><MessagesPage /></Suspense>} />
          <Route path="correos" element={<Suspense fallback={<RouteFallback />}><CorreosProgramadosPage /></Suspense>} />
          <Route path="analytics" element={<Suspense fallback={<RouteFallback />}><AnalyticsPage /></Suspense>} />
          <Route path="settings" element={<Suspense fallback={<RouteFallback />}><SettingsPage /></Suspense>} />
          <Route path="servidor" element={<Suspense fallback={<RouteFallback />}><ServidorPage /></Suspense>} />
          <Route path="papelera" element={<Suspense fallback={<RouteFallback />}><TrashPage /></Suspense>} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: { borderRadius: '12px', fontSize: '14px' },
          success: { iconTheme: { primary: '#ff7448', secondary: '#fff' } },
        }}
      />
    </>
  )
}
