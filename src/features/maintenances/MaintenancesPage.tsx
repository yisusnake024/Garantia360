import * as React from 'react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CheckCircle2, Edit3, Plus, Search, Trash2 } from 'lucide-react';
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
import { formatCop, formatDateCO } from '../../lib/utils.ts';
import {
  type CreateMaintenanceInput,
  type UpdateMaintenanceInput,
  createMaintenanceSchema,
  updateMaintenanceSchema,
} from '../../../shared/schemas/maintenances.ts';
import {
  MAINTENANCE_STATUSES,
  MAINTENANCE_TYPES,
  type MaintenanceStatus,
  type MaintenanceType,
} from '../../../shared/types/domain.ts';

interface MaintenanceListItem {
  id: number;
  productId: number;
  maintenanceType: MaintenanceType;
  title: string;
  description: string;
  performedByName: string;
  serviceCenterId: number | null;
  serviceCenterName: string | null;
  serviceDate: string;
  nextDueDate: string | null;
  costCop: number;
  status: MaintenanceStatus;
  dueState: 'SIN_PROXIMO' | 'AL_DIA' | 'PROXIMO' | 'VENCIDO';
  daysUntilNextDue: number | null;
  canManage: boolean;
  productName: string;
  productBrand: string;
  productModel: string;
  categoryName: string;
}

interface MaintenancesResponse {
  items: MaintenanceListItem[];
  total: number;
  page: number;
  pageSize: number;
  summary: {
    totalAll: number;
    completedCount: number;
    scheduledCount: number;
    upcomingDueCount: number;
    overdueCount: number;
    totalCostCop: number;
  };
}

interface ProductOption {
  id: number;
  name: string;
  brand: string;
  model: string;
}

interface DirectoryCompany {
  id: number;
  tradeName: string;
  serviceCenters: Array<{ id: number; name: string; city: string }>;
}

function MaintenanceStatusText({ status }: { status: MaintenanceStatus }) {
  const styles: Record<MaintenanceStatus, string> = {
    COMPLETADO: 'text-emerald-700',
    PROGRAMADO: 'text-blue-700',
    CANCELADO: 'text-slate-500',
  };
  return (
    <span className={`text-xs font-semibold ${styles[status]}`}>
      {status === 'COMPLETADO'
        ? 'Completado'
        : status === 'PROGRAMADO'
          ? 'Programado'
          : 'Cancelado'}
    </span>
  );
}

function DueStateLabel({
  dueState,
  days,
  nextDueDate,
}: {
  dueState: MaintenanceListItem['dueState'];
  days: number | null;
  nextDueDate: string | null;
}) {
  if (!nextDueDate || dueState === 'SIN_PROXIMO') {
    return <span className="text-slate-400">Sin próximo</span>;
  }
  const color =
    dueState === 'VENCIDO'
      ? 'text-red-700'
      : dueState === 'PROXIMO'
        ? 'text-amber-700'
        : 'text-slate-600';

  const suffix =
    days === null
      ? ''
      : days < 0
        ? ` (vencido hace ${Math.abs(days)} d)`
        : days === 0
          ? ' (hoy)'
          : ` (en ${days} d)`;

  return (
    <span className={`tabular-nums ${color}`}>
      {formatDateCO(nextDueDate)}
      {suffix}
    </span>
  );
}

export function MaintenancesPage() {
  const { session } = useAuth();
  const roleCode = session?.profile?.roleCode;
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'' | MaintenanceStatus>('');
  const [dueFilter, setDueFilter] = React.useState<'' | 'PROXIMO' | 'VENCIDO'>('');
  const [typeFilter, setTypeFilter] = React.useState('');
  const [page, setPage] = React.useState(1);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);
  const [editTarget, setEditTarget] = React.useState<MaintenanceListItem | null>(null);
  const [editError, setEditError] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const queryParams = new URLSearchParams({
    page: String(page),
    pageSize: '15',
  });
  if (search.trim()) queryParams.set('search', search.trim());
  if (statusFilter) queryParams.set('status', statusFilter);
  if (dueFilter) queryParams.set('dueFilter', dueFilter);
  if (typeFilter) queryParams.set('maintenanceType', typeFilter);

  const maintenancesQuery = useQuery({
    queryKey: ['maintenances', page, search, statusFilter, dueFilter, typeFilter],
    queryFn: () =>
      apiRequest<MaintenancesResponse>(
        `/maintenances?${queryParams.toString()}`
      ),
  });

  const canCreate =
    roleCode === 'CONSUMIDOR' ||
    roleCode === 'CENTRO_SERVICIO' ||
    roleCode === 'ADMIN';

  const productsQuery = useQuery({
    queryKey: ['products', 'for-maintenances'],
    queryFn: () =>
      apiRequest<{ items: ProductOption[] }>('/products?page=1&pageSize=100'),
    enabled: canCreate && createOpen,
  });

  const directoryQuery = useQuery({
    queryKey: ['companies', 'directory'],
    queryFn: () => apiRequest<{ items: DirectoryCompany[] }>('/companies/directory'),
    enabled: canCreate && createOpen,
  });

  const serviceCenterOptions = React.useMemo(() => {
    const companies = directoryQuery.data?.items || [];
    return companies.flatMap((c) =>
      (c.serviceCenters || []).map((sc) => ({
        id: sc.id,
        label: `${c.tradeName} — ${sc.name} (${sc.city})`,
      }))
    );
  }, [directoryQuery.data]);

  const createForm = useForm<
    z.input<typeof createMaintenanceSchema>,
    unknown,
    CreateMaintenanceInput
  >({
    resolver: zodResolver(createMaintenanceSchema),
    defaultValues: {
      productId: 0,
      serviceCenterId: null,
      maintenanceType: 'PREVENTIVO',
      title: '',
      description: '',
      performedByName: '',
      serviceDate: new Date().toISOString().slice(0, 10),
      nextDueDate: '',
      costCop: 0,
      status: 'COMPLETADO',
    },
  });

  const editForm = useForm<
    z.input<typeof updateMaintenanceSchema>,
    unknown,
    UpdateMaintenanceInput
  >({
    resolver: zodResolver(updateMaintenanceSchema),
    values: {
      title: editTarget?.title || '',
      description: editTarget?.description || '',
      performedByName: editTarget?.performedByName || '',
      serviceDate: editTarget?.serviceDate
        ? editTarget.serviceDate.slice(0, 10)
        : '',
      nextDueDate: editTarget?.nextDueDate
        ? editTarget.nextDueDate.slice(0, 10)
        : '',
      costCop: editTarget?.costCop ?? 0,
      status: editTarget?.status || 'COMPLETADO',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateMaintenanceInput) =>
      apiRequest('/maintenances', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['maintenances'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      createForm.reset();
      setCreateOpen(false);
    },
    onError: (err) => {
      setCreateError(
        err instanceof ApiError
          ? err.message
          : 'No fue posible registrar el mantenimiento.'
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: number;
      payload: UpdateMaintenanceInput;
    }) =>
      apiRequest(`/maintenances/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['maintenances'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      setEditTarget(null);
    },
    onError: (err) => {
      setEditError(
        err instanceof ApiError
          ? err.message
          : 'No fue posible actualizar el mantenimiento.'
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/maintenances/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['maintenances'] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'No fue posible eliminar el registro.'
      );
    },
  });

  const summary = maintenancesQuery.data?.summary;
  const totalPages = Math.max(
    1,
    Math.ceil(
      (maintenancesQuery.data?.total ?? 0) /
        (maintenancesQuery.data?.pageSize ?? 15)
    )
  );

  return (
    <AppShell
      breadcrumb="GARANTÍA360 / Mantenimientos"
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
            <span>Registrar mantenimiento</span>
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Bitácora y agenda de mantenimientos
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Registra mantenimientos preventivos, correctivos e inspecciones para
              conservar la validez de tus garantías y recibir alertas de próximos
              servicios.
            </p>
          </div>
          {summary && (
            <p className="text-xs text-slate-500 tabular-nums">
              {summary.totalAll} registros en total
            </p>
          )}
        </div>

        {actionError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {actionError}
          </div>
        )}

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Completados</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
              {summary ? summary.completedCount : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Programados</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-blue-700">
              {summary ? summary.scheduledCount : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">
              Próximos (≤ 30 días)
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-700">
              {summary ? summary.upcomingDueCount : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">
              Inversión acumulada
            </p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
              {summary ? formatCop(summary.totalCostCop) : '—'}
            </p>
          </div>
        </div>

        {/* Filters */}
        <Card className="bg-white">
          <CardContent className="pt-6 space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="md:col-span-8 relative">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Buscar por actividad, producto, marca o taller..."
                  className="pl-9"
                  aria-label="Buscar mantenimientos"
                />
              </div>

              <div className="md:col-span-4">
                <select
                  aria-label="Filtrar por tipo de mantenimiento"
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value);
                    setPage(1);
                  }}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Todos los tipos</option>
                  {MAINTENANCE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
              {[
                { label: 'Todos', status: '' as const, due: '' as const },
                { label: 'Completados', status: 'COMPLETADO' as const, due: '' as const },
                { label: 'Programados', status: 'PROGRAMADO' as const, due: '' as const },
                { label: 'Próximos (≤ 30d)', status: '' as const, due: 'PROXIMO' as const },
                { label: 'Vencidos', status: '' as const, due: 'VENCIDO' as const },
              ].map((opt) => {
                const active =
                  statusFilter === opt.status && dueFilter === opt.due;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      setStatusFilter(opt.status);
                      setDueFilter(opt.due);
                      setPage(1);
                    }}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Table */}
        <Card className="bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Historial de mantenimientos</CardTitle>
          </CardHeader>
          <CardContent>
            {maintenancesQuery.isLoading ? (
              <div className="space-y-3 py-4">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-11 w-full" />
                ))}
              </div>
            ) : maintenancesQuery.isError ? (
              <div className="py-8 text-center text-sm text-red-700">
                No fue posible cargar los mantenimientos.
              </div>
            ) : (maintenancesQuery.data?.items || []).length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm font-medium text-slate-900">
                  No hay mantenimientos registrados para este criterio.
                </p>
                <p className="text-xs text-slate-500">
                  Registra revisiones preventivas o programas periódicos para mantener
                  al día tus equipos.
                </p>
                {canCreate && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setCreateError(null);
                      setCreateOpen(true);
                    }}
                  >
                    Registrar primer mantenimiento
                  </Button>
                )}
              </div>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Producto</TableHead>
                      <TableHead>Actividad y responsable</TableHead>
                      <TableHead>Fecha servicio</TableHead>
                      <TableHead>Próximo servicio</TableHead>
                      <TableHead className="text-right">Costo (COP)</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(maintenancesQuery.data?.items || []).map((m) => (
                      <TableRow key={m.id}>
                        <TableCell>
                          <Link
                            to={`/app/productos/${m.productId}`}
                            className="font-medium text-slate-900 hover:text-blue-700 hover:underline"
                          >
                            {m.productName}
                          </Link>
                          <div className="text-xs text-slate-500">
                            {m.productBrand} · {m.productModel}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs font-medium text-slate-900">
                            {m.maintenanceType} · {m.title}
                          </div>
                          <div className="text-xs text-slate-500">
                            {m.performedByName}
                            {m.serviceCenterName ? ` (${m.serviceCenterName})` : ''}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs tabular-nums text-slate-700">
                          {formatDateCO(m.serviceDate)}
                        </TableCell>
                        <TableCell className="text-xs">
                          <DueStateLabel
                            dueState={m.dueState}
                            days={m.daysUntilNextDue}
                            nextDueDate={m.nextDueDate}
                          />
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums text-slate-900">
                          {formatCop(m.costCop)}
                        </TableCell>
                        <TableCell>
                          <MaintenanceStatusText status={m.status} />
                        </TableCell>
                        <TableCell className="text-right">
                          {m.canManage && (
                            <div className="inline-flex items-center gap-1.5">
                              {m.status === 'PROGRAMADO' && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  aria-label={`Marcar ${m.title} como completado`}
                                  disabled={updateMutation.isPending}
                                  onClick={() =>
                                    updateMutation.mutate({
                                      id: m.id,
                                      payload: { status: 'COMPLETADO' },
                                    })
                                  }
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                                  <span>Completar</span>
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={`Editar ${m.title}`}
                                onClick={() => {
                                  setEditError(null);
                                  setEditTarget(m);
                                }}
                              >
                                <Edit3 className="h-3.5 w-3.5 text-slate-700" />
                              </Button>
                              {(roleCode === 'CONSUMIDOR' || roleCode === 'ADMIN') && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Eliminar ${m.title}`}
                                  disabled={deleteMutation.isPending}
                                  onClick={() => deleteMutation.mutate(m.id)}
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-red-600" />
                                </Button>
                              )}
                            </div>
                          )}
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

      {/* Modal: Create Maintenance */}
      {canCreate && (
        <Dialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          title="Registrar mantenimiento"
          description="Si dejas vacío el próximo servicio en un mantenimiento completado, calcularemos la fecha recomendada según la categoría del equipo."
          className="max-w-2xl max-h-[90vh] overflow-y-auto"
        >
          <form
            onSubmit={createForm.handleSubmit((values) => {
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
              <div className="space-y-1.5">
                <Label htmlFor="m-product">Producto</Label>
                <select
                  id="m-product"
                  {...createForm.register('productId')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value={0}>Selecciona un producto</option>
                  {(productsQuery.data?.items || []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.brand} {p.model}
                    </option>
                  ))}
                </select>
                {createForm.formState.errors.productId && (
                  <p className="text-xs text-red-600">
                    {createForm.formState.errors.productId.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="m-type">Tipo de mantenimiento</Label>
                <select
                  id="m-type"
                  {...createForm.register('maintenanceType')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {MAINTENANCE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="m-title">Título o actividad</Label>
                <Input
                  id="m-title"
                  placeholder="Ej. Limpieza de condensador y cambio de filtro"
                  {...createForm.register('title')}
                />
                {createForm.formState.errors.title && (
                  <p className="text-xs text-red-600">
                    {createForm.formState.errors.title.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="m-center">Centro autorizado (opcional)</Label>
                <select
                  id="m-center"
                  {...createForm.register('serviceCenterId')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Taller externo o mantenimiento propio</option>
                  {serviceCenterOptions.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="m-performed">Ejecutado por (técnico / taller)</Label>
                <Input
                  id="m-performed"
                  placeholder="Ej. Centro Técnico Andino S.A.S."
                  {...createForm.register('performedByName')}
                />
                {createForm.formState.errors.performedByName && (
                  <p className="text-xs text-red-600">
                    {createForm.formState.errors.performedByName.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="m-date">Fecha del servicio</Label>
                <Input
                  id="m-date"
                  type="date"
                  {...createForm.register('serviceDate')}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="m-next">Próximo mantenimiento (opcional)</Label>
                <Input
                  id="m-next"
                  type="date"
                  {...createForm.register('nextDueDate')}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="m-cost">Costo (COP)</Label>
                <Input
                  id="m-cost"
                  type="number"
                  min={0}
                  {...createForm.register('costCop')}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="m-status">Estado</Label>
                <select
                  id="m-status"
                  {...createForm.register('status')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {MAINTENANCE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="m-desc">Detalle técnico</Label>
              <textarea
                id="m-desc"
                rows={3}
                placeholder="Describe las revisiones, repuestos o recomendaciones realizadas..."
                {...createForm.register('description')}
                className="flex w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
              {createForm.formState.errors.description && (
                <p className="text-xs text-red-600">
                  {createForm.formState.errors.description.message}
                </p>
              )}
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
                {createMutation.isPending
                  ? 'Guardando...'
                  : 'Guardar mantenimiento'}
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      {/* Modal: Edit Maintenance */}
      <Dialog
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title="Editar mantenimiento"
        description={
          editTarget
            ? `${editTarget.productName} · ${editTarget.maintenanceType}`
            : undefined
        }
      >
        <form
          onSubmit={editForm.handleSubmit((values) => {
            if (!editTarget) return;
            setEditError(null);
            updateMutation.mutate({ id: editTarget.id, payload: values });
          })}
          className="space-y-4"
        >
          {editError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {editError}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="em-title">Título</Label>
            <Input id="em-title" {...editForm.register('title')} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="em-performed">Responsable</Label>
              <Input id="em-performed" {...editForm.register('performedByName')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="em-cost">Costo (COP)</Label>
              <Input
                id="em-cost"
                type="number"
                min={0}
                {...editForm.register('costCop')}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="em-date">Fecha servicio</Label>
              <Input
                id="em-date"
                type="date"
                {...editForm.register('serviceDate')}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="em-next">Próximo servicio</Label>
              <Input
                id="em-next"
                type="date"
                {...editForm.register('nextDueDate')}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="em-status">Estado</Label>
            <select
              id="em-status"
              {...editForm.register('status')}
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {MAINTENANCE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="em-desc">Descripción</Label>
            <textarea
              id="em-desc"
              rows={3}
              {...editForm.register('description')}
              className="flex w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditTarget(null)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={updateMutation.isPending}>
              {updateMutation.isPending ? 'Guardando...' : 'Guardar cambios'}
            </Button>
          </div>
        </form>
      </Dialog>
    </AppShell>
  );
}
