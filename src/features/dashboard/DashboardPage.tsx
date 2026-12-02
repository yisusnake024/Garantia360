import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Bell,
  Building2,
  CalendarCheck2,
  Package,
  Plus,
  Shield,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell.tsx';
import { Button } from '../../components/ui/button.tsx';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../components/ui/card.tsx';
import { Skeleton } from '../../components/ui/skeleton.tsx';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../components/ui/table.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest } from '../../lib/api-client.ts';
import { formatCop, formatDateCO } from '../../lib/utils.ts';
import type {
  ServiceRequestPriority,
  ServiceRequestStatus,
  WarrantyStatus,
  WarrantyType,
} from '../../../shared/types/domain.ts';

interface ConsumidorDashboardData {
  roleCode: 'CONSUMIDOR';
  kpis: {
    totalProducts: number;
    totalInsuredValueCop: number;
    activeWarrantiesCount: number;
    expiringWarrantiesCount: number;
    warrantyCoverageRatePct: number;
    upcomingMaintenancesCount: number;
    openServiceRequestsCount: number;
    unreadNotificationsCount: number;
  };
  expiringWarranties: Array<{
    id: number;
    productId: number;
    productName: string;
    warrantyType: WarrantyType;
    providerName: string;
    effectiveEndDate: string;
    status: WarrantyStatus;
    remainingDays: number;
  }>;
  upcomingMaintenances: Array<{
    id: number;
    productId: number;
    productName: string;
    title: string;
    nextDueDate: string | null;
    dueState: 'AL_DIA' | 'PROXIMO' | 'VENCIDO' | 'SIN_PROXIMO';
    daysUntilDue: number | null;
  }>;
  openRequests: Array<{
    id: number;
    ticketCode: string;
    productId: number;
    productName: string;
    issueTitle: string;
    status: ServiceRequestStatus;
    requestedAt: string;
  }>;
  recentEvents: Array<{
    id: number;
    productId: number;
    productName: string;
    eventType: string;
    title: string;
    summary: string;
    occurredAt: string;
  }>;
}

interface ComercioDashboardData {
  roleCode: 'COMERCIO';
  kpis: {
    authorizedConsumersCount: number;
    storesCount: number;
    soldProductsCount: number;
    totalSalesCop: number;
    activeWarrantiesCount: number;
    openServiceRequestsCount: number;
  };
  requestsByStatus: Record<string, number>;
  topCategories: Array<{ name: string; count: number }>;
  recentProducts: Array<{
    id: number;
    name: string;
    brand: string;
    purchasePriceCop: number;
    purchaseDate: string;
    categoryName: string;
  }>;
}

interface CentroServicioDashboardData {
  roleCode: 'CENTRO_SERVICIO';
  kpis: {
    assignedRequestsCount: number;
    inRepairCount: number;
    completedRepairsCount: number;
    averageTurnaroundDays: number;
    totalBilledCop: number;
    warrantyCoveredCount: number;
  };
  requestsByStatus: Record<string, number>;
  priorityQueue: Array<{
    id: number;
    ticketCode: string;
    issueTitle: string;
    priority: ServiceRequestPriority;
    status: ServiceRequestStatus;
    requestedAt: string;
    productName: string;
    productBrand: string;
  }>;
}

interface AdminDashboardData {
  roleCode: 'ADMIN';
  kpis: {
    usersCount: number;
    pendingCompaniesCount: number;
    activeCompaniesCount: number;
    productsCount: number;
    warrantiesCount: number;
    openRequestsCount: number;
    documentsCount: number;
  };
}

type DashboardAnalyticsResponse =
  | ConsumidorDashboardData
  | ComercioDashboardData
  | CentroServicioDashboardData
  | AdminDashboardData;

const SR_STATUS_LABELS: Record<string, string> = {
  RADICADA: 'Radicada',
  EN_REVISION: 'En revisión',
  DIAGNOSTICADA: 'Diagnosticada',
  EN_REPARACION: 'En reparación',
  LISTA_PARA_ENTREGA: 'Lista para entrega',
  CERRADA: 'Cerrada',
  RECHAZADA: 'Rechazada',
  CANCELADA: 'Cancelada',
};

const PRIORITY_LABELS: Record<ServiceRequestPriority, string> = {
  BAJA: 'Baja',
  MEDIA: 'Media',
  ALTA: 'Alta',
  URGENTE: 'Urgente',
};

const PRIORITY_CLASSES: Record<ServiceRequestPriority, string> = {
  BAJA: 'text-slate-600',
  MEDIA: 'text-blue-700',
  ALTA: 'text-amber-700',
  URGENTE: 'text-red-700',
};

function KpiCard({
  label,
  value,
  subtext,
}: {
  label: string;
  value: string | number;
  subtext: string;
}) {
  return (
    <Card className="bg-white">
      <CardContent className="p-5">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <p className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
          {value}
        </p>
        <p className="mt-1 text-xs text-slate-500 tabular-nums">{subtext}</p>
      </CardContent>
    </Card>
  );
}

export function DashboardPage() {
  const { session } = useAuth();
  const profile = session?.profile;

  const dashboardQuery = useQuery({
    queryKey: ['analytics', 'dashboard'],
    queryFn: () => apiRequest<DashboardAnalyticsResponse>('/analytics/dashboard'),
    enabled: Boolean(profile),
  });

  const data = dashboardQuery.data;

  const headerAction = (() => {
    if (profile?.roleCode === 'CONSUMIDOR') {
      return (
        <Link to="/app/productos">
          <Button size="sm">
            <Plus className="h-4 w-4" />
            <span>Registrar producto</span>
          </Button>
        </Link>
      );
    }
    if (profile?.roleCode === 'COMERCIO') {
      return (
        <Link to="/app/autorizaciones">
          <Button size="sm">
            <Building2 className="h-4 w-4" />
            <span>Sedes y autorizaciones</span>
          </Button>
        </Link>
      );
    }
    if (profile?.roleCode === 'CENTRO_SERVICIO') {
      return (
        <Link to="/app/solicitudes">
          <Button size="sm">
            <Wrench className="h-4 w-4" />
            <span>Ver solicitudes</span>
          </Button>
        </Link>
      );
    }
    if (profile?.roleCode === 'ADMIN') {
      return (
        <Link to="/app/admin">
          <Button size="sm">
            <Shield className="h-4 w-4" />
            <span>Administrar plataforma</span>
          </Button>
        </Link>
      );
    }
    return null;
  })();

  return (
    <AppShell breadcrumb="GARANTÍA360 / Resumen" actions={headerAction}>
      <div className="max-w-6xl space-y-6">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Hola, {profile?.fullName || 'Usuario'}
          </h1>
          <p className="text-sm text-slate-600">
            {profile?.roleName || 'Usuario'}
            {profile?.company
              ? ` · ${profile.company.tradeName} · NIT ${profile.company.nit}`
              : ''}
          </p>
        </div>

        {profile?.company && profile.company.status !== 'ACTIVA' && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="font-semibold">
                Empresa en estado {profile.company.status}
              </p>
              <p className="mt-0.5 text-amber-800">
                Un administrador de GARANTÍA360 debe verificar tu empresa para
                habilitar todas las operaciones comerciales o técnicas.
              </p>
            </div>
            <Link to="/app/autorizaciones">
              <Button variant="outline" size="sm">
                Ver estado empresarial
              </Button>
            </Link>
          </div>
        )}

        {dashboardQuery.isLoading && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Skeleton className="h-28 w-full rounded-xl" />
              <Skeleton className="h-28 w-full rounded-xl" />
              <Skeleton className="h-28 w-full rounded-xl" />
              <Skeleton className="h-28 w-full rounded-xl" />
            </div>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Skeleton className="h-64 w-full rounded-xl" />
              <Skeleton className="h-64 w-full rounded-xl" />
            </div>
          </div>
        )}

        {dashboardQuery.isError && (
          <Card className="bg-white">
            <CardContent className="p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <p className="font-medium text-slate-900">
                  No fue posible cargar las métricas del resumen
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  Verifica tu conexión e intenta nuevamente.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void dashboardQuery.refetch()}
              >
                Reintentar
              </Button>
            </CardContent>
          </Card>
        )}

        {data?.roleCode === 'CONSUMIDOR' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                label="Mis productos"
                value={data.kpis.totalProducts}
                subtext={`Valor asegurado: ${formatCop(data.kpis.totalInsuredValueCop)}`}
              />
              <KpiCard
                label="Garantías activas"
                value={data.kpis.activeWarrantiesCount}
                subtext={`${data.kpis.warrantyCoverageRatePct}% cobertura · ${data.kpis.expiringWarrantiesCount} por vencer`}
              />
              <KpiCard
                label="Mantenimientos pendientes"
                value={data.kpis.upcomingMaintenancesCount}
                subtext="Próximos o vencidos"
              />
              <KpiCard
                label="Solicitudes abiertas"
                value={data.kpis.openServiceRequestsCount}
                subtext={`${data.kpis.unreadNotificationsCount} notificaciones sin leer`}
              />
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card className="bg-white">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                  <div>
                    <CardTitle className="text-base">
                      Garantías próximas a vencer
                    </CardTitle>
                    <CardDescription>
                      Coberturas dentro de los próximos 30 días
                    </CardDescription>
                  </div>
                  <Link
                    to="/app/garantias"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
                  >
                    <span>Ver todas</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </CardHeader>
                <CardContent>
                  {data.expiringWarranties.length === 0 ? (
                    <div className="py-6 text-sm text-slate-500">
                      No tienes garantías próximas a vencer en los siguientes 30 días.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {data.expiringWarranties.map((w) => (
                        <Link
                          key={w.id}
                          to={`/app/productos/${w.productId}`}
                          className="flex items-center justify-between gap-4 py-3 hover:bg-slate-50 -mx-2 px-2 rounded-lg transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {w.productName}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {w.warrantyType} · {w.providerName}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs font-semibold text-amber-700 tabular-nums">
                              {w.remainingDays} días restantes
                            </p>
                            <p className="text-xs text-slate-500 tabular-nums">
                              Vence {formatDateCO(w.effectiveEndDate)}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="bg-white">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                  <div>
                    <CardTitle className="text-base">
                      Mantenimientos próximos o vencidos
                    </CardTitle>
                    <CardDescription>
                      Conserva tus garantías realizando el cuidado a tiempo
                    </CardDescription>
                  </div>
                  <Link
                    to="/app/mantenimientos"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
                  >
                    <span>Ir al calendario</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </CardHeader>
                <CardContent>
                  {data.upcomingMaintenances.length === 0 ? (
                    <div className="py-6 text-sm text-slate-500">
                      Tus productos están al día sin mantenimientos pendientes.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {data.upcomingMaintenances.map((m) => (
                        <Link
                          key={m.id}
                          to={`/app/productos/${m.productId}`}
                          className="flex items-center justify-between gap-4 py-3 hover:bg-slate-50 -mx-2 px-2 rounded-lg transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {m.title}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {m.productName}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p
                              className={`text-xs font-semibold ${
                                m.dueState === 'VENCIDO'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {m.dueState === 'VENCIDO' ? 'Vencido' : 'Próximo'}
                            </p>
                            <p className="text-xs text-slate-500 tabular-nums">
                              {m.nextDueDate ? formatDateCO(m.nextDueDate) : 'Sin fecha'}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="bg-white">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                  <div>
                    <CardTitle className="text-base">
                      Solicitudes de servicio activas
                    </CardTitle>
                    <CardDescription>
                      Seguimiento en tiempo real con centros autorizados
                    </CardDescription>
                  </div>
                  <Link
                    to="/app/solicitudes"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
                  >
                    <span>Ver solicitudes</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </CardHeader>
                <CardContent>
                  {data.openRequests.length === 0 ? (
                    <div className="py-6 text-sm text-slate-500">
                      No tienes solicitudes de garantía o soporte abiertas.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {data.openRequests.map((req) => (
                        <Link
                          key={req.id}
                          to={`/app/solicitudes/${req.id}`}
                          className="flex items-center justify-between gap-4 py-3 hover:bg-slate-50 -mx-2 px-2 rounded-lg transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              <span className="font-mono text-xs text-slate-500 mr-2 tabular-nums">
                                {req.ticketCode}
                              </span>
                              {req.issueTitle}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {req.productName}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs font-semibold text-blue-700">
                              {SR_STATUS_LABELS[req.status] ?? req.status}
                            </p>
                            <p className="text-xs text-slate-500 tabular-nums">
                              {formatDateCO(req.requestedAt)}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="bg-white">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                  <div>
                    <CardTitle className="text-base">
                      Historial digital reciente
                    </CardTitle>
                    <CardDescription>
                      Últimos eventos verificados de tus bienes
                    </CardDescription>
                  </div>
                  <Link
                    to="/app/productos"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
                  >
                    <span>Mis productos</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </CardHeader>
                <CardContent>
                  {data.recentEvents.length === 0 ? (
                    <div className="py-6 text-sm text-slate-500">
                      Aún no hay eventos registrados. Registra tu primer producto para iniciar su hoja de vida digital.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {data.recentEvents.map((ev) => (
                        <Link
                          key={ev.id}
                          to={`/app/productos/${ev.productId}`}
                          className="block py-3 hover:bg-slate-50 -mx-2 px-2 rounded-lg transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {ev.title}
                            </p>
                            <span className="text-xs text-slate-500 shrink-0 tabular-nums">
                              {formatDateCO(ev.occurredAt)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600 truncate">
                            {ev.productName} · {ev.summary}
                          </p>
                        </Link>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <Link
                to="/app/productos"
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300 transition-colors"
              >
                <Package className="h-5 w-5 text-blue-700 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Productos</p>
                  <p className="text-xs text-slate-500">Inventario y facturas</p>
                </div>
              </Link>
              <Link
                to="/app/garantias"
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300 transition-colors"
              >
                <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Garantías</p>
                  <p className="text-xs text-slate-500">Ley 1480 y coberturas</p>
                </div>
              </Link>
              <Link
                to="/app/mantenimientos"
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300 transition-colors"
              >
                <CalendarCheck2 className="h-5 w-5 text-amber-700 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Mantenimientos</p>
                  <p className="text-xs text-slate-500">Preventivos y agenda</p>
                </div>
              </Link>
              <Link
                to="/app/notificaciones"
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300 transition-colors"
              >
                <Bell className="h-5 w-5 text-slate-700 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Alertas</p>
                  <p className="text-xs text-slate-500">
                    {data.kpis.unreadNotificationsCount} sin leer
                  </p>
                </div>
              </Link>
            </div>
          </div>
        )}

        {data?.roleCode === 'COMERCIO' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                label="Ventas autorizadas"
                value={data.kpis.soldProductsCount}
                subtext={`Total: ${formatCop(data.kpis.totalSalesCop)}`}
              />
              <KpiCard
                label="Consumidores autorizados"
                value={data.kpis.authorizedConsumersCount}
                subtext={`${data.kpis.storesCount} sedes registradas`}
              />
              <KpiCard
                label="Garantías activas"
                value={data.kpis.activeWarrantiesCount}
                subtext="Sobre clientes con permiso vigente"
              />
              <KpiCard
                label="Solicitudes abiertas"
                value={data.kpis.openServiceRequestsCount}
                subtext="Casos postventa en seguimiento"
              />
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card className="bg-white">
                <CardHeader>
                  <CardTitle className="text-base">
                    Categorías con mayor registro
                  </CardTitle>
                  <CardDescription>
                    Distribución de productos con autorización comercial activa
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {data.topCategories.length === 0 ? (
                    <p className="py-4 text-sm text-slate-500">
                      Aún no tienes ventas vinculadas con autorización de clientes.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {data.topCategories.map((cat) => {
                        const max = data.topCategories[0]?.count || 1;
                        const widthPct = Math.max(8, Math.round((cat.count / max) * 100));
                        return (
                          <div key={cat.name} className="space-y-1">
                            <div className="flex items-center justify-between text-sm">
                              <span className="font-medium text-slate-800">
                                {cat.name}
                              </span>
                              <span className="font-mono text-xs text-slate-600 tabular-nums">
                                {cat.count}
                              </span>
                            </div>
                            <div className="h-2 w-full rounded-full bg-slate-100">
                              <div
                                className="h-2 rounded-full bg-blue-600"
                                style={{ width: `${widthPct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="bg-white">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                  <div>
                    <CardTitle className="text-base">
                      Estado de solicitudes postventa
                    </CardTitle>
                    <CardDescription>
                      Casos de garantía o soporte vinculados a tus ventas
                    </CardDescription>
                  </div>
                  <Link
                    to="/app/solicitudes"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
                  >
                    <span>Ver casos</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </CardHeader>
                <CardContent>
                  {Object.keys(data.requestsByStatus).length === 0 ? (
                    <p className="py-4 text-sm text-slate-500">
                      No se han radicado solicitudes sobre los productos vendidos.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {Object.entries(data.requestsByStatus).map(([status, count]) => (
                        <div
                          key={status}
                          className="flex items-center justify-between py-2.5 text-sm"
                        >
                          <span className="text-slate-700">
                            {SR_STATUS_LABELS[status] ?? status}
                          </span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {count}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <Card className="bg-white">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                <div>
                  <CardTitle className="text-base">
                    Productos recientes con permiso de cliente
                  </CardTitle>
                  <CardDescription>
                    Solo se muestran compras donde el consumidor mantiene autorización activa
                  </CardDescription>
                </div>
                <Link
                  to="/app/productos"
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
                >
                  <span>Ir a productos</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </CardHeader>
              <CardContent>
                {data.recentProducts.length === 0 ? (
                  <p className="py-4 text-sm text-slate-500">
                    Sin productos recientes autorizados.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Producto</TableHead>
                        <TableHead>Categoría</TableHead>
                        <TableHead>Valor compra</TableHead>
                        <TableHead>Fecha</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.recentProducts.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell>
                            <Link
                              to={`/app/productos/${p.id}`}
                              className="font-medium text-slate-900 hover:text-blue-700"
                            >
                              {p.name}
                            </Link>
                            <p className="text-xs text-slate-500">{p.brand}</p>
                          </TableCell>
                          <TableCell className="text-sm text-slate-600">
                            {p.categoryName}
                          </TableCell>
                          <TableCell className="font-mono text-sm tabular-nums">
                            {formatCop(p.purchasePriceCop)}
                          </TableCell>
                          <TableCell className="text-sm text-slate-600 tabular-nums">
                            {formatDateCO(p.purchaseDate)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {data?.roleCode === 'CENTRO_SERVICIO' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                label="Órdenes asignadas"
                value={data.kpis.assignedRequestsCount}
                subtext="Total histórico en tu centro"
              />
              <KpiCard
                label="En diagnóstico / taller"
                value={data.kpis.inRepairCount}
                subtext="Órdenes en atención técnica"
              />
              <KpiCard
                label="Reparaciones completadas"
                value={data.kpis.completedRepairsCount}
                subtext={`${data.kpis.warrantyCoveredCount} cubiertas por garantía`}
              />
              <KpiCard
                label="Tiempo promedio"
                value={`${data.kpis.averageTurnaroundDays} días`}
                subtext={`Facturado: ${formatCop(data.kpis.totalBilledCop)}`}
              />
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <Card className="bg-white lg:col-span-2">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                  <div>
                    <CardTitle className="text-base">
                      Cola prioritaria de órdenes
                    </CardTitle>
                    <CardDescription>
                      Solicitudes activas asignadas a tu centro de servicio
                    </CardDescription>
                  </div>
                  <Link
                    to="/app/solicitudes"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
                  >
                    <span>Ver todas</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </CardHeader>
                <CardContent>
                  {data.priorityQueue.length === 0 ? (
                    <p className="py-6 text-sm text-slate-500">
                      No hay órdenes abiertas asignadas en este momento.
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Ticket</TableHead>
                          <TableHead>Producto y falla</TableHead>
                          <TableHead>Prioridad</TableHead>
                          <TableHead>Estado</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.priorityQueue.map((item) => (
                          <TableRow key={item.id}>
                            <TableCell>
                              <Link
                                to={`/app/solicitudes/${item.id}`}
                                className="font-mono text-xs font-semibold text-blue-700 hover:underline tabular-nums"
                              >
                                {item.ticketCode}
                              </Link>
                            </TableCell>
                            <TableCell>
                              <p className="text-sm font-medium text-slate-900">
                                {item.issueTitle}
                              </p>
                              <p className="text-xs text-slate-500">
                                {item.productName} · {item.productBrand}
                              </p>
                            </TableCell>
                            <TableCell>
                              <span
                                className={`text-xs font-semibold ${PRIORITY_CLASSES[item.priority]}`}
                              >
                                {PRIORITY_LABELS[item.priority]}
                              </span>
                            </TableCell>
                            <TableCell className="text-xs text-slate-700">
                              {SR_STATUS_LABELS[item.status] ?? item.status}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>

              <Card className="bg-white">
                <CardHeader>
                  <CardTitle className="text-base">
                    Órdenes por estado
                  </CardTitle>
                  <CardDescription>
                    Resumen operativo del taller
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {Object.keys(data.requestsByStatus).length === 0 ? (
                    <p className="py-4 text-sm text-slate-500">
                      Sin órdenes asignadas todavía.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {Object.entries(data.requestsByStatus).map(([status, count]) => (
                        <div
                          key={status}
                          className="flex items-center justify-between py-2.5 text-sm"
                        >
                          <span className="text-slate-700">
                            {SR_STATUS_LABELS[status] ?? status}
                          </span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {count}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {data?.roleCode === 'ADMIN' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                label="Usuarios registrados"
                value={data.kpis.usersCount}
                subtext="Consumidores, comercios, centros y admins"
              />
              <KpiCard
                label="Empresas activas"
                value={data.kpis.activeCompaniesCount}
                subtext={`${data.kpis.pendingCompaniesCount} pendientes por verificar`}
              />
              <KpiCard
                label="Productos y garantías"
                value={data.kpis.productsCount}
                subtext={`${data.kpis.warrantiesCount} garantías registradas`}
              />
              <KpiCard
                label="Solicitudes abiertas"
                value={data.kpis.openRequestsCount}
                subtext={`${data.kpis.documentsCount} documentos privados`}
              />
            </div>

            <Card className="bg-white">
              <CardHeader>
                <CardTitle>Centro de control administrativo</CardTitle>
                <CardDescription>
                  Verifica comercios y centros de servicio, parametriza categorías de
                  garantía legal y consulta la auditoría global de la plataforma.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-3">
                <Link to="/app/admin">
                  <Button size="sm">
                    <Shield className="h-4 w-4" />
                    <span>Abrir administración del sistema</span>
                  </Button>
                </Link>
                <Link to="/app/solicitudes">
                  <Button variant="outline" size="sm">
                    Supervisar solicitudes
                  </Button>
                </Link>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
