import * as React from 'react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell.tsx';
import { Button } from '../../components/ui/button.tsx';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../../components/ui/card.tsx';
import { Dialog } from '../../components/ui/dialog.tsx';
import { Input } from '../../components/ui/input.tsx';
import { Label } from '../../components/ui/label.tsx';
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
import { ApiError, apiRequest } from '../../lib/api-client.ts';
import { formatDateCO } from '../../lib/utils.ts';
import {
  type CreateServiceRequestInput,
  createServiceRequestSchema,
} from '../../../shared/schemas/service-requests.ts';
import {
  SERVICE_REQUEST_PRIORITIES,
  SERVICE_REQUEST_STATUSES,
  SERVICE_REQUEST_TYPES,
  type ServiceRequestPriority,
  type ServiceRequestStatus,
  type ServiceRequestType,
} from '../../../shared/types/domain.ts';

interface ServiceRequestItem {
  id: number;
  ticketCode: string;
  productId: number;
  requestType: ServiceRequestType;
  priority: ServiceRequestPriority;
  status: ServiceRequestStatus;
  issueTitle: string;
  requestedAt: string;
  productName: string;
  productBrand: string;
  productModel: string;
  categoryName: string;
  requesterName: string;
  serviceCenterName: string | null;
  assignedCompanyName: string | null;
}

interface ServiceRequestsResponse {
  items: ServiceRequestItem[];
  total: number;
  page: number;
  pageSize: number;
  summary: {
    totalAll: number;
    openCount: number;
    inRepairCount: number;
    readyCount: number;
    closedCount: number;
  };
}

interface ProductOption {
  id: number;
  name: string;
  brand: string;
  model: string;
}

interface WarrantyOption {
  id: number;
  productId: number;
  warrantyType: string;
  providerName: string;
  status: string;
}

interface DirectoryCompany {
  id: number;
  tradeName: string;
  serviceCenters: Array<{ id: number; name: string; city: string }>;
}

function RequestStatusLabel({ status }: { status: ServiceRequestStatus }) {
  const styles: Record<ServiceRequestStatus, string> = {
    RADICADA: 'text-blue-700',
    EN_REVISION: 'text-blue-700',
    DIAGNOSTICADA: 'text-amber-700',
    EN_REPARACION: 'text-amber-700',
    LISTA_PARA_ENTREGA: 'text-emerald-700',
    CERRADA: 'text-slate-600',
    RECHAZADA: 'text-red-700',
    CANCELADA: 'text-slate-500',
  };
  return (
    <span className={`text-xs font-semibold ${styles[status]}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function ServiceRequestsPage() {
  const { session } = useAuth();
  const roleCode = session?.profile?.roleCode;
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [typeFilter, setTypeFilter] = React.useState('');
  const [page, setPage] = React.useState(1);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);

  const queryParams = new URLSearchParams({
    page: String(page),
    pageSize: '15',
  });
  if (search.trim()) queryParams.set('search', search.trim());
  if (statusFilter) queryParams.set('status', statusFilter);
  if (typeFilter) queryParams.set('requestType', typeFilter);

  const requestsQuery = useQuery({
    queryKey: ['service-requests', page, search, statusFilter, typeFilter],
    queryFn: () =>
      apiRequest<ServiceRequestsResponse>(
        `/service-requests?${queryParams.toString()}`
      ),
  });

  const canCreate = roleCode === 'CONSUMIDOR' || roleCode === 'ADMIN';

  const productsQuery = useQuery({
    queryKey: ['products', 'for-requests'],
    queryFn: () =>
      apiRequest<{ items: ProductOption[] }>('/products?page=1&pageSize=100'),
    enabled: canCreate && createOpen,
  });

  const warrantiesQuery = useQuery({
    queryKey: ['warranties', 'for-requests'],
    queryFn: () =>
      apiRequest<{ items: WarrantyOption[] }>('/warranties?page=1&pageSize=100'),
    enabled: canCreate && createOpen,
  });

  const directoryQuery = useQuery({
    queryKey: ['companies', 'directory'],
    queryFn: () => apiRequest<{ items: DirectoryCompany[] }>('/companies/directory'),
    enabled: canCreate && createOpen,
  });

  const serviceCenters = React.useMemo(() => {
    const companies = directoryQuery.data?.items || [];
    return companies.flatMap((c) =>
      (c.serviceCenters || []).map((sc) => ({
        id: sc.id,
        label: `${c.tradeName} — ${sc.name} (${sc.city})`,
      }))
    );
  }, [directoryQuery.data]);

  const form = useForm<
    z.input<typeof createServiceRequestSchema>,
    unknown,
    CreateServiceRequestInput
  >({
    resolver: zodResolver(createServiceRequestSchema),
    defaultValues: {
      productId: 0,
      warrantyId: null,
      serviceCenterId: null,
      requestType: 'GARANTIA',
      priority: 'MEDIA',
      issueTitle: '',
      issueDescription: '',
    },
  });

  const selectedProductId = Number(form.watch('productId') || 0);
  const productWarranties = React.useMemo(
    () =>
      (warrantiesQuery.data?.items || []).filter(
        (w) => w.productId === selectedProductId && w.status !== 'ANULADA'
      ),
    [warrantiesQuery.data, selectedProductId]
  );

  const createMutation = useMutation({
    mutationFn: (payload: CreateServiceRequestInput) =>
      apiRequest('/service-requests', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['service-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['warranties'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      form.reset();
      setCreateOpen(false);
    },
    onError: (err) => {
      setCreateError(
        err instanceof ApiError
          ? err.message
          : 'No fue posible radicar la solicitud.'
      );
    },
  });

  const summary = requestsQuery.data?.summary;
  const totalPages = Math.max(
    1,
    Math.ceil(
      (requestsQuery.data?.total ?? 0) / (requestsQuery.data?.pageSize ?? 15)
    )
  );

  return (
    <AppShell
      breadcrumb="GARANTÍA360 / Servicio técnico"
      actions={
        canCreate ? (
          <Button
            size="sm"
            onClick={() => {
              setCreateError(null);
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            <span>Nueva solicitud</span>
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              {roleCode === 'CENTRO_SERVICIO'
                ? 'Órdenes y solicitudes asignadas'
                : roleCode === 'COMERCIO'
                  ? 'Seguimiento posventa de ventas autorizadas'
                  : 'Solicitudes de servicio técnico y reparaciones'}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Flujo completo de radicación, diagnóstico técnico, reparación en taller y
              cierre con trazabilidad de garantía.
            </p>
          </div>
          {summary && (
            <p className="text-xs text-slate-500 tabular-nums">
              {summary.totalAll} solicitudes en total
            </p>
          )}
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">En diagnóstico / inicio</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-blue-700">
              {summary ? summary.openCount : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">En reparación</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-700">
              {summary ? summary.inRepairCount : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Listas para entrega</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
              {summary ? summary.readyCount : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Cerradas / finalizadas</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {summary ? summary.closedCount : '—'}
            </p>
          </div>
        </div>

        {/* Filters */}
        <Card className="bg-white">
          <CardContent className="pt-6">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="md:col-span-6 relative">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Buscar por radicado (SR-...), producto o falla..."
                  className="pl-9"
                  aria-label="Buscar solicitudes"
                />
              </div>

              <div className="md:col-span-3">
                <select
                  aria-label="Filtrar por tipo de solicitud"
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value);
                    setPage(1);
                  }}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Todos los tipos</option>
                  {SERVICE_REQUEST_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <select
                  aria-label="Filtrar por estado"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Todos los estados</option>
                  {SERVICE_REQUEST_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Table */}
        <Card className="bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Tickets de servicio técnico</CardTitle>
          </CardHeader>
          <CardContent>
            {requestsQuery.isLoading ? (
              <div className="space-y-3 py-4">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-11 w-full" />
                ))}
              </div>
            ) : requestsQuery.isError ? (
              <div className="py-8 text-center text-sm text-red-700">
                No fue posible cargar las solicitudes.
              </div>
            ) : (requestsQuery.data?.items || []).length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm font-medium text-slate-900">
                  No hay solicitudes registradas para este criterio.
                </p>
                <p className="text-xs text-slate-500">
                  {canCreate
                    ? 'Radica una solicitud cuando necesites revisión, garantía o reparación de un producto.'
                    : 'Aquí aparecerán las órdenes técnicas asignadas a tu organización.'}
                </p>
                {canCreate && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setCreateError(null);
                      setCreateOpen(true);
                    }}
                  >
                    Radicar primera solicitud
                  </Button>
                )}
              </div>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Radicado / Asunto</TableHead>
                      <TableHead>Producto</TableHead>
                      <TableHead>Tipo / Prioridad</TableHead>
                      <TableHead>Centro asignado</TableHead>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Acción</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(requestsQuery.data?.items || []).map((sr) => (
                      <TableRow key={sr.id}>
                        <TableCell>
                          <div className="font-mono text-xs font-semibold text-slate-900">
                            {sr.ticketCode}
                          </div>
                          <div className="text-xs text-slate-700">{sr.issueTitle}</div>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs font-medium text-slate-900">
                            {sr.productName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {sr.productBrand} · {sr.productModel}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-slate-700">
                          {sr.requestType.replace(/_/g, ' ')} · {sr.priority}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {sr.serviceCenterName ||
                            sr.assignedCompanyName ||
                            'Pendiente de asignar'}
                        </TableCell>
                        <TableCell className="text-xs tabular-nums text-slate-600">
                          {formatDateCO(sr.requestedAt)}
                        </TableCell>
                        <TableCell>
                          <RequestStatusLabel status={sr.status} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Link
                            to={`/app/solicitudes/${sr.id}`}
                            className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                          >
                            Gestionar caso
                          </Link>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-600">
                  <span className="tabular-nums">
                    Página {page} de {totalPages}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Anterior
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Siguiente
                    </Button>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Modal: Create Service Request */}
      {canCreate && (
        <Dialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          title="Radicar solicitud de servicio técnico"
          description="Si seleccionas una garantía activa, el término de garantía quedará protegido durante la atención en taller (Ley 1480)."
          className="max-w-2xl max-h-[90vh] overflow-y-auto"
        >
          <form
            onSubmit={form.handleSubmit((values) => {
              setCreateError(null);
              createMutation.mutate(values);
            })}
            className="space-y-4"
          >
            {createError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {createError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="sr-product">Producto afectado</Label>
                <select
                  id="sr-product"
                  {...form.register('productId')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value={0}>Selecciona un producto</option>
                  {(productsQuery.data?.items || []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.brand} {p.model}
                    </option>
                  ))}
                </select>
                {form.formState.errors.productId && (
                  <p className="text-xs text-red-600">
                    {form.formState.errors.productId.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sr-type">Tipo de atención</Label>
                <select
                  id="sr-type"
                  {...form.register('requestType')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {SERVICE_REQUEST_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sr-priority">Prioridad</Label>
                <select
                  id="sr-priority"
                  {...form.register('priority')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {SERVICE_REQUEST_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sr-warranty">Garantía asociada (opcional)</Label>
                <select
                  id="sr-warranty"
                  {...form.register('warrantyId')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Sin garantía vinculada</option>
                  {productWarranties.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.warrantyType} · {w.providerName} ({w.status})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sr-center">Centro de servicio (opcional)</Label>
                <select
                  id="sr-center"
                  {...form.register('serviceCenterId')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Asignación posterior por comercio</option>
                  {serviceCenters.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="sr-title">Resumen de la falla</Label>
                <Input
                  id="sr-title"
                  placeholder="Ej. El equipo no enciende después de corte eléctrico"
                  {...form.register('issueTitle')}
                />
                {form.formState.errors.issueTitle && (
                  <p className="text-xs text-red-600">
                    {form.formState.errors.issueTitle.message}
                  </p>
                )}
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="sr-desc">Descripción detallada</Label>
                <textarea
                  id="sr-desc"
                  rows={4}
                  placeholder="Describe los síntomas, códigos de error, frecuencia de falla y condiciones de uso..."
                  {...form.register('issueDescription')}
                  className="flex w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
                {form.formState.errors.issueDescription && (
                  <p className="text-xs text-red-600">
                    {form.formState.errors.issueDescription.message}
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Radicando...' : 'Radicar solicitud'}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </AppShell>
  );
}
