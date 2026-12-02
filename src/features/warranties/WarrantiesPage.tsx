import * as React from 'react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CalendarPlus, Edit3, Plus, Search } from 'lucide-react';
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
  type CreateWarrantyInput,
  type ExtendWarrantyRepairInput,
  type UpdateWarrantyInput,
  createWarrantySchema,
  extendWarrantyRepairSchema,
  updateWarrantySchema,
} from '../../../shared/schemas/warranties.ts';
import { WARRANTY_TYPES, type WarrantyStatus } from '../../../shared/types/domain.ts';

interface WarrantyListItem {
  id: number;
  productId: number;
  warrantyType: 'LEGAL' | 'FABRICANTE' | 'EXTENDIDA';
  providerName: string;
  certificateNumber: string | null;
  startDate: string;
  originalEndDate: string;
  extendedDaysByRepair: number;
  effectiveEndDate: string;
  status: WarrantyStatus;
  remainingDays: number;
  coverageTerms: string;
  exclusions: string | null;
  productName: string;
  productBrand: string;
  productModel: string;
  productSerial: string | null;
  categoryName: string;
  issuerTradeName: string | null;
}

interface WarrantiesResponse {
  items: WarrantyListItem[];
  total: number;
  page: number;
  pageSize: number;
  summary: {
    totalAll: number;
    vigenteCount: number;
    porVencerCount: number;
    suspendidaCount: number;
    vencidaCount: number;
    anuladaCount: number;
  };
}

interface ProductOption {
  id: number;
  name: string;
  brand: string;
  model: string;
}

const STATUS_FILTER_OPTIONS: Array<{ value: '' | WarrantyStatus; label: string }> = [
  { value: '', label: 'Todas' },
  { value: 'VIGENTE', label: 'Vigentes' },
  { value: 'POR_VENCER', label: 'Por vencer' },
  { value: 'SUSPENDIDA_EN_REPARACION', label: 'En reparación' },
  { value: 'VENCIDA', label: 'Vencidas' },
];

function WarrantyStatusText({ status }: { status: WarrantyStatus }) {
  const styles: Record<WarrantyStatus, string> = {
    VIGENTE: 'text-emerald-700',
    POR_VENCER: 'text-amber-700',
    SUSPENDIDA_EN_REPARACION: 'text-blue-700',
    VENCIDA: 'text-red-700',
    ANULADA: 'text-slate-500',
  };
  const labels: Record<WarrantyStatus, string> = {
    VIGENTE: 'Vigente',
    POR_VENCER: 'Por vencer',
    SUSPENDIDA_EN_REPARACION: 'Suspendida en reparación',
    VENCIDA: 'Vencida',
    ANULADA: 'Anulada',
  };
  return (
    <span className={`text-xs font-semibold ${styles[status]}`}>
      {labels[status]}
    </span>
  );
}

function formatRemainingDaysText(status: WarrantyStatus, remainingDays: number): string {
  if (status === 'ANULADA') return 'Anulada';
  if (status === 'SUSPENDIDA_EN_REPARACION') return 'En pausa legal';
  if (remainingDays < 0) {
    const abs = Math.abs(remainingDays);
    return `Vencida hace ${abs} ${abs === 1 ? 'día' : 'días'}`;
  }
  if (remainingDays === 0) return 'Vence hoy';
  return `${remainingDays} ${remainingDays === 1 ? 'día' : 'días'}`;
}

export function WarrantiesPage() {
  const { session } = useAuth();
  const roleCode = session?.profile?.roleCode;
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'' | WarrantyStatus>('');
  const [typeFilter, setTypeFilter] = React.useState('');
  const [page, setPage] = React.useState(1);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);

  const [extendTarget, setExtendTarget] = React.useState<WarrantyListItem | null>(null);
  const [extendError, setExtendError] = React.useState<string | null>(null);

  const [editTarget, setEditTarget] = React.useState<WarrantyListItem | null>(null);
  const [editError, setEditError] = React.useState<string | null>(null);

  const queryParams = new URLSearchParams({
    page: String(page),
    pageSize: '15',
  });
  if (search.trim()) queryParams.set('search', search.trim());
  if (statusFilter) queryParams.set('status', statusFilter);
  if (typeFilter) queryParams.set('warrantyType', typeFilter);

  const warrantiesQuery = useQuery({
    queryKey: ['warranties', page, search, statusFilter, typeFilter],
    queryFn: () =>
      apiRequest<WarrantiesResponse>(`/warranties?${queryParams.toString()}`),
  });

  const canCreate =
    roleCode === 'CONSUMIDOR' || roleCode === 'COMERCIO' || roleCode === 'ADMIN';

  const productsQuery = useQuery({
    queryKey: ['products', 'for-warranties'],
    queryFn: () =>
      apiRequest<{ items: ProductOption[] }>('/products?page=1&pageSize=100'),
    enabled: canCreate && createOpen,
  });

  const createForm = useForm<
    z.input<typeof createWarrantySchema>,
    unknown,
    CreateWarrantyInput
  >({
    resolver: zodResolver(createWarrantySchema),
    defaultValues: {
      productId: 0,
      warrantyType: 'FABRICANTE',
      providerName: '',
      certificateNumber: '',
      startDate: new Date().toISOString().slice(0, 10),
      durationMonths: 12,
      coverageTerms: '',
      exclusions: '',
    },
  });

  const extendForm = useForm<
    z.input<typeof extendWarrantyRepairSchema>,
    unknown,
    ExtendWarrantyRepairInput
  >({
    resolver: zodResolver(extendWarrantyRepairSchema),
    defaultValues: {
      extraDays: 5,
      reason: '',
      resumeWarranty: true,
    },
  });

  const editForm = useForm<
    z.input<typeof updateWarrantySchema>,
    unknown,
    UpdateWarrantyInput
  >({
    resolver: zodResolver(updateWarrantySchema),
    values: {
      providerName: editTarget?.providerName || '',
      certificateNumber: editTarget?.certificateNumber || '',
      coverageTerms: editTarget?.coverageTerms || '',
      exclusions: editTarget?.exclusions || '',
      status:
        editTarget?.status === 'SUSPENDIDA_EN_REPARACION' ||
        editTarget?.status === 'ANULADA'
          ? editTarget.status
          : 'VIGENTE',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateWarrantyInput) =>
      apiRequest('/warranties', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['warranties'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      createForm.reset();
      setCreateOpen(false);
    },
    onError: (err) => {
      setCreateError(
        err instanceof ApiError ? err.message : 'No fue posible registrar la garantía.'
      );
    },
  });

  const extendMutation = useMutation({
    mutationFn: ({
      warrantyId,
      payload,
    }: {
      warrantyId: number;
      payload: ExtendWarrantyRepairInput;
    }) =>
      apiRequest(`/warranties/${warrantyId}/extend-repair`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['warranties'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      extendForm.reset();
      setExtendTarget(null);
    },
    onError: (err) => {
      setExtendError(
        err instanceof ApiError
          ? err.message
          : 'No fue posible registrar la extensión por reparación.'
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      warrantyId,
      payload,
    }: {
      warrantyId: number;
      payload: UpdateWarrantyInput;
    }) =>
      apiRequest(`/warranties/${warrantyId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['warranties'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      setEditTarget(null);
    },
    onError: (err) => {
      setEditError(
        err instanceof ApiError ? err.message : 'No fue posible actualizar la garantía.'
      );
    },
  });

  const summary = warrantiesQuery.data?.summary;
  const totalPages = Math.max(
    1,
    Math.ceil(
      (warrantiesQuery.data?.total ?? 0) / (warrantiesQuery.data?.pageSize ?? 15)
    )
  );

  return (
    <AppShell
      breadcrumb="GARANTÍA360 / Garantías"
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
            <span>Registrar garantía</span>
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Control de garantías y vigencias
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Seguimiento de garantías legales, de fabricante y extendidas con cálculo de
              suspensión por reparación según la Ley 1480 de 2011.
            </p>
          </div>
          {summary && (
            <p className="text-xs text-slate-500 tabular-nums">
              {summary.totalAll} garantías registradas
            </p>
          )}
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Vigentes</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
              {summary ? summary.vigenteCount : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Por vencer (≤ 30 días)</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-700">
              {summary ? summary.porVencerCount : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Suspendidas en reparación</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-blue-700">
              {summary ? summary.suspendidaCount : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Vencidas</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-700">
              {summary ? summary.vencidaCount : '—'}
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
                  placeholder="Buscar por producto, marca, responsable o número de certificado..."
                  className="pl-9"
                  aria-label="Buscar garantías"
                />
              </div>

              <div className="md:col-span-4">
                <select
                  aria-label="Filtrar por tipo de garantía"
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value);
                    setPage(1);
                  }}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Todos los tipos</option>
                  {WARRANTY_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
              {STATUS_FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => {
                    setStatusFilter(opt.value);
                    setPage(1);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === opt.value
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Warranties Table */}
        <Card className="bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Coberturas registradas</CardTitle>
          </CardHeader>
          <CardContent>
            {warrantiesQuery.isLoading ? (
              <div className="space-y-3 py-4">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-11 w-full" />
                ))}
              </div>
            ) : warrantiesQuery.isError ? (
              <div className="py-8 text-center text-sm text-red-700">
                No fue posible cargar las garantías. Intenta nuevamente.
              </div>
            ) : (warrantiesQuery.data?.items || []).length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm font-medium text-slate-900">
                  No hay garantías registradas para este filtro.
                </p>
                <p className="text-xs text-slate-500">
                  Puedes agregar garantías adicionales de fabricante o extendidas sobre
                  tus productos registrados.
                </p>
                {canCreate && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setCreateError(null);
                      setCreateOpen(true);
                    }}
                  >
                    Registrar primera garantía
                  </Button>
                )}
              </div>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Producto</TableHead>
                      <TableHead>Cobertura y responsable</TableHead>
                      <TableHead>Vigencia efectiva</TableHead>
                      <TableHead>Plazo restante</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(warrantiesQuery.data?.items || []).map((w) => (
                      <TableRow key={w.id}>
                        <TableCell>
                          <Link
                            to={`/app/productos/${w.productId}`}
                            className="font-medium text-slate-900 hover:text-blue-700 hover:underline"
                          >
                            {w.productName}
                          </Link>
                          <div className="text-xs text-slate-500">
                            {w.productBrand} · {w.productModel} · {w.categoryName}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs font-medium text-slate-900">
                            {w.warrantyType} · {w.providerName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {w.certificateNumber
                              ? `Cert. ${w.certificateNumber}`
                              : 'Sin certificado'}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs tabular-nums text-slate-700">
                          <div>
                            {formatDateCO(w.startDate)} — {formatDateCO(w.effectiveEndDate)}
                          </div>
                          {w.extendedDaysByRepair > 0 && (
                            <div className="text-blue-700">
                              +{w.extendedDaysByRepair} días por reparación
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums text-slate-700">
                          {formatRemainingDaysText(w.status, w.remainingDays)}
                        </TableCell>
                        <TableCell>
                          <WarrantyStatusText status={w.status} />
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-2">
                            {w.status !== 'ANULADA' && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setExtendError(null);
                                  extendForm.reset({
                                    extraDays: 5,
                                    reason: '',
                                    resumeWarranty: true,
                                  });
                                  setExtendTarget(w);
                                }}
                              >
                                <CalendarPlus className="h-3.5 w-3.5" />
                                <span>Extender</span>
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`Editar garantía de ${w.productName}`}
                              onClick={() => {
                                setEditError(null);
                                setEditTarget(w);
                              }}
                            >
                              <Edit3 className="h-3.5 w-3.5 text-slate-700" />
                            </Button>
                          </div>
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

      {/* Modal: Create Warranty */}
      {canCreate && (
        <Dialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          title="Registrar cobertura de garantía"
          description="Asocia una garantía legal, de fabricante o extendida a un producto registrado."
          className="max-w-xl max-h-[90vh] overflow-y-auto"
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

            <div className="space-y-1.5">
              <Label htmlFor="w-product">Producto</Label>
              <select
                id="w-product"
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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="w-type">Tipo de garantía</Label>
                <select
                  id="w-type"
                  {...createForm.register('warrantyType')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {WARRANTY_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="w-provider">Responsable / Aseguradora</Label>
                <Input
                  id="w-provider"
                  placeholder="Ej. Samsung Colombia S.A."
                  {...createForm.register('providerName')}
                />
                {createForm.formState.errors.providerName && (
                  <p className="text-xs text-red-600">
                    {createForm.formState.errors.providerName.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="w-cert">Número de certificado (opcional)</Label>
                <Input
                  id="w-cert"
                  placeholder="Ej. POL-2026-991"
                  {...createForm.register('certificateNumber')}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="w-start">Fecha de inicio</Label>
                <Input id="w-start" type="date" {...createForm.register('startDate')} />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="w-months">Duración en meses</Label>
                <Input
                  id="w-months"
                  type="number"
                  min={1}
                  max={120}
                  {...createForm.register('durationMonths')}
                />
                {createForm.formState.errors.durationMonths && (
                  <p className="text-xs text-red-600">
                    {createForm.formState.errors.durationMonths.message}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="w-terms">Términos de cobertura</Label>
              <textarea
                id="w-terms"
                rows={3}
                placeholder="Describe qué cubre la garantía (piezas, mano de obra, reposición...)"
                {...createForm.register('coverageTerms')}
                className="flex w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
              {createForm.formState.errors.coverageTerms && (
                <p className="text-xs text-red-600">
                  {createForm.formState.errors.coverageTerms.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="w-exclusions">Exclusiones (opcional)</Label>
              <Input
                id="w-exclusions"
                placeholder="Ej. Daños por humedad o variaciones de voltaje sin estabilizador"
                {...createForm.register('exclusions')}
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Guardando...' : 'Guardar garantía'}
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      {/* Modal: Ley 1480 Repair Suspension Extension */}
      <Dialog
        open={Boolean(extendTarget)}
        onClose={() => setExtendTarget(null)}
        title="Extender vigencia por reparación (Ley 1480 Art. 9)"
        description={
          extendTarget
            ? `Suma los días que ${extendTarget.productName} estuvo en taller bajo garantía.`
            : undefined
        }
      >
        <form
          onSubmit={extendForm.handleSubmit((values) => {
            if (!extendTarget) return;
            setExtendError(null);
            extendMutation.mutate({
              warrantyId: extendTarget.id,
              payload: values,
            });
          })}
          className="space-y-4"
        >
          {extendError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {extendError}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="ext-days">Días calendario en reparación</Label>
            <Input
              id="ext-days"
              type="number"
              min={1}
              max={365}
              {...extendForm.register('extraDays')}
            />
            {extendForm.formState.errors.extraDays && (
              <p className="text-xs text-red-600">
                {extendForm.formState.errors.extraDays.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ext-reason">Soporte o número de orden técnica</Label>
            <Input
              id="ext-reason"
              placeholder="Ej. Orden ST-2026-041 cambio de tarjeta principal"
              {...extendForm.register('reason')}
            />
            {extendForm.formState.errors.reason && (
              <p className="text-xs text-red-600">
                {extendForm.formState.errors.reason.message}
              </p>
            )}
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              {...extendForm.register('resumeWarranty')}
              className="h-4 w-4 rounded border-slate-300 text-blue-700"
            />
            <span>Reanudar vigencia automáticamente después de la reparación</span>
          </label>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setExtendTarget(null)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={extendMutation.isPending}>
              {extendMutation.isPending ? 'Aplicando...' : 'Aplicar extensión'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Modal: Edit / Update Warranty Status */}
      <Dialog
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title="Actualizar cobertura o estado"
        description={
          editTarget
            ? `${editTarget.productName} · ${editTarget.warrantyType}`
            : undefined
        }
      >
        <form
          onSubmit={editForm.handleSubmit((values) => {
            if (!editTarget) return;
            setEditError(null);
            updateMutation.mutate({
              warrantyId: editTarget.id,
              payload: values,
            });
          })}
          className="space-y-4"
        >
          {editError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {editError}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="ew-provider">Responsable / Aseguradora</Label>
            <Input id="ew-provider" {...editForm.register('providerName')} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ew-cert">Número de certificado</Label>
            <Input id="ew-cert" {...editForm.register('certificateNumber')} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ew-status">Estado operativo</Label>
            <select
              id="ew-status"
              {...editForm.register('status')}
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="VIGENTE">Activa (cálculo automático por fecha)</option>
              <option value="SUSPENDIDA_EN_REPARACION">
                Suspendida en reparación (Ley 1480)
              </option>
              {roleCode !== 'CENTRO_SERVICIO' && (
                <option value="ANULADA">Anulada</option>
              )}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ew-terms">Términos de cobertura</Label>
            <textarea
              id="ew-terms"
              rows={3}
              {...editForm.register('coverageTerms')}
              className="flex w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ew-exclusions">Exclusiones</Label>
            <Input id="ew-exclusions" {...editForm.register('exclusions')} />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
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
