import * as React from 'react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Edit3, Plus, ShieldCheck } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell.tsx';
import { Button } from '../../components/ui/button.tsx';
import {
  Card,
  CardContent,
  CardDescription,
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
  type CreateCategoryInput,
  createCategorySchema,
} from '../../../shared/schemas/admin.ts';
import type { CompanyStatus } from '../../../shared/types/domain.ts';

interface AdminCompanyRow {
  id: number;
  companyType: 'COMERCIO' | 'CENTRO_SERVICIO' | 'MIXTA';
  legalName: string;
  tradeName: string;
  nit: string;
  email: string;
  phone: string;
  city: string;
  department: string;
  status: CompanyStatus;
  isVerified: boolean;
  storesCount: number;
  serviceCentersCount: number;
  usersCount: number;
  createdAt: string;
}

interface AdminCategoryRow {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  defaultWarrantyMonths: number;
  maintenanceIntervalDays: number | null;
  isActive: boolean;
}

interface AdminAuditLogRow {
  id: number;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
  actorName: string | null;
  actorEmail: string | null;
  companyName: string | null;
}

interface AuditLogsResponse {
  items: AdminAuditLogRow[];
  total: number;
  page: number;
  pageSize: number;
}

type AdminTab = 'companies' | 'categories' | 'audit';

const COMPANY_STATUS_FILTER_OPTIONS: Array<{
  value: '' | CompanyStatus;
  label: string;
}> = [
  { value: '', label: 'Todas' },
  { value: 'PENDIENTE', label: 'Pendientes' },
  { value: 'ACTIVA', label: 'Activas' },
  { value: 'SUSPENDIDA', label: 'Suspendidas' },
];

const COMPANY_STATUS_STYLES: Record<CompanyStatus, string> = {
  PENDIENTE: 'text-amber-700',
  ACTIVA: 'text-emerald-700',
  SUSPENDIDA: 'text-red-700',
};

function slugifyCategoryName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function AdminPage() {
  const { session } = useAuth();
  const profile = session?.profile;
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = React.useState<AdminTab>('companies');
  const [companyFilter, setCompanyFilter] = React.useState<'' | CompanyStatus>('');
  const [feedbackError, setFeedbackError] = React.useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = React.useState<string | null>(null);

  const [categoryDialogOpen, setCategoryDialogOpen] = React.useState(false);
  const [editingCategory, setEditingCategory] =
    React.useState<AdminCategoryRow | null>(null);
  const [slugTouched, setSlugTouched] = React.useState(false);

  const [auditActionFilter, setAuditActionFilter] = React.useState('');
  const [auditEntityFilter, setAuditEntityFilter] = React.useState('');
  const [auditPage, setAuditPage] = React.useState(1);

  const isAdmin = profile?.roleCode === 'ADMIN';

  const companiesQuery = useQuery({
    queryKey: ['admin', 'companies'],
    queryFn: () => apiRequest<{ items: AdminCompanyRow[] }>('/admin/companies'),
    enabled: isAdmin,
  });

  const categoriesQuery = useQuery({
    queryKey: ['admin', 'categories'],
    queryFn: () => apiRequest<{ items: AdminCategoryRow[] }>('/admin/categories'),
    enabled: isAdmin,
  });

  const auditQuery = useQuery({
    queryKey: [
      'admin',
      'audit-logs',
      auditPage,
      auditActionFilter,
      auditEntityFilter,
    ],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(auditPage),
        pageSize: '20',
      });
      if (auditActionFilter.trim()) {
        params.set('action', auditActionFilter.trim());
      }
      if (auditEntityFilter.trim()) {
        params.set('entityType', auditEntityFilter.trim());
      }
      return apiRequest<AuditLogsResponse>(`/admin/audit-logs?${params.toString()}`);
    },
    enabled: isAdmin && activeTab === 'audit',
  });

  const updateCompanyMutation = useMutation({
    mutationFn: ({
      companyId,
      status,
      isVerified,
    }: {
      companyId: number;
      status: CompanyStatus;
      isVerified: boolean;
    }) =>
      apiRequest(`/admin/companies/${companyId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, isVerified }),
      }),
    onSuccess: () => {
      setFeedbackError(null);
      setFeedbackSuccess('Estado empresarial actualizado y notificado.');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'companies'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics', 'dashboard'] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo actualizar el estado de la empresa.'
      );
    },
  });

  const categoryForm = useForm<
    z.input<typeof createCategorySchema>,
    unknown,
    CreateCategoryInput
  >({
    resolver: zodResolver(createCategorySchema),
    defaultValues: {
      name: '',
      slug: '',
      description: '',
      defaultWarrantyMonths: 12,
      maintenanceIntervalDays: null,
    },
  });

  const saveCategoryMutation = useMutation({
    mutationFn: (values: CreateCategoryInput) => {
      if (editingCategory) {
        return apiRequest(`/admin/categories/${editingCategory.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: values.name,
            description: values.description ?? '',
            defaultWarrantyMonths: values.defaultWarrantyMonths,
            maintenanceIntervalDays: values.maintenanceIntervalDays ?? null,
          }),
        });
      }
      return apiRequest('/admin/categories', {
        method: 'POST',
        body: JSON.stringify(values),
      });
    },
    onSuccess: () => {
      setFeedbackError(null);
      setFeedbackSuccess(
        editingCategory
          ? 'Categoría actualizada correctamente.'
          : 'Categoría creada correctamente.'
      );
      setCategoryDialogOpen(false);
      setEditingCategory(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] });
      void queryClient.invalidateQueries({ queryKey: ['catalogs', 'categories'] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo guardar la categoría.'
      );
    },
  });

  const toggleCategoryActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) =>
      apiRequest(`/admin/categories/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => {
      setFeedbackError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] });
      void queryClient.invalidateQueries({ queryKey: ['catalogs', 'categories'] });
    },
    onError: (err) => {
      setFeedbackError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo cambiar el estado de la categoría.'
      );
    },
  });

  const openCreateCategory = () => {
    setEditingCategory(null);
    setSlugTouched(false);
    categoryForm.reset({
      name: '',
      slug: '',
      description: '',
      defaultWarrantyMonths: 12,
      maintenanceIntervalDays: null,
    });
    setCategoryDialogOpen(true);
  };

  const openEditCategory = (cat: AdminCategoryRow) => {
    setEditingCategory(cat);
    setSlugTouched(true);
    categoryForm.reset({
      name: cat.name,
      slug: cat.slug,
      description: cat.description ?? '',
      defaultWarrantyMonths: cat.defaultWarrantyMonths,
      maintenanceIntervalDays: cat.maintenanceIntervalDays ?? '',
    });
    setCategoryDialogOpen(true);
  };

  if (!isAdmin) {
    return (
      <AppShell breadcrumb="GARANTÍA360 / Administración">
        <Card className="max-w-xl bg-white">
          <CardHeader>
            <CardTitle>Acceso restringido</CardTitle>
            <CardDescription>
              Esta sección está disponible únicamente para administradores de
              GARANTÍA360.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link to="/app">
              <Button size="sm">Volver al resumen</Button>
            </Link>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  const allCompanies = companiesQuery.data?.items ?? [];
  const filteredCompanies = companyFilter
    ? allCompanies.filter((c) => c.status === companyFilter)
    : allCompanies;
  const pendingCount = allCompanies.filter((c) => c.status === 'PENDIENTE').length;

  const categories = categoriesQuery.data?.items ?? [];
  const auditLogs = auditQuery.data?.items ?? [];
  const auditTotal = auditQuery.data?.total ?? 0;
  const auditTotalPages = Math.max(1, Math.ceil(auditTotal / 20));

  return (
    <AppShell
      breadcrumb="GARANTÍA360 / Administración"
      actions={
        activeTab === 'categories' ? (
          <Button size="sm" onClick={openCreateCategory}>
            <Plus className="h-4 w-4" />
            <span>Nueva categoría</span>
          </Button>
        ) : null
      }
    >
      <div className="max-w-6xl space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Administración del sistema
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Verificación de comercios y centros autorizados, catálogo de
              categorías y auditoría global.
            </p>
          </div>
          <p className="text-xs font-medium text-slate-600 tabular-nums">
            {pendingCount} empresas pendientes · {categories.length} categorías
          </p>
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Secciones de administración"
          className="flex flex-wrap gap-2 border-b border-slate-200 pb-3"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'companies'}
            onClick={() => setActiveTab('companies')}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
              activeTab === 'companies'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            Empresas ({allCompanies.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'categories'}
            onClick={() => setActiveTab('categories')}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
              activeTab === 'categories'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            Categorías ({categories.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'audit'}
            onClick={() => setActiveTab('audit')}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
              activeTab === 'audit'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            Auditoría global
          </button>
        </div>

        {feedbackError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {feedbackError}
          </div>
        )}
        {feedbackSuccess && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {feedbackSuccess}
          </div>
        )}

        {/* TAB 1: COMPANIES */}
        {activeTab === 'companies' && (
          <Card className="bg-white">
            <CardHeader className="space-y-3">
              <div>
                <CardTitle className="text-base">
                  Directorio y verificación de empresas
                </CardTitle>
                <CardDescription>
                  Al verificar un centro de servicio, sus talleres quedan
                  autorizados automáticamente para recibir órdenes en garantía.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                {COMPANY_STATUS_FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value || 'ALL'}
                    type="button"
                    onClick={() => setCompanyFilter(opt.value)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      companyFilter === opt.value
                        ? 'bg-blue-50 text-blue-700 border border-blue-200'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent>
              {companiesQuery.isLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : filteredCompanies.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No hay empresas que coincidan con este filtro.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Empresa / NIT</TableHead>
                      <TableHead>Tipo y ubicación</TableHead>
                      <TableHead>Operación</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredCompanies.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell>
                          <p className="font-medium text-slate-900">
                            {c.tradeName}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {c.legalName} · NIT {c.nit}
                          </p>
                        </TableCell>
                        <TableCell>
                          <p className="text-xs font-semibold text-slate-700">
                            {c.companyType === 'COMERCIO'
                              ? 'Comercio'
                              : c.companyType === 'CENTRO_SERVICIO'
                                ? 'Centro de servicio'
                                : 'Comercio y centro'}
                          </p>
                          <p className="text-xs text-slate-500">
                            {c.city}, {c.department}
                          </p>
                        </TableCell>
                        <TableCell className="text-xs text-slate-600 tabular-nums">
                          {c.usersCount} usuarios · {c.storesCount} sedes ·{' '}
                          {c.serviceCentersCount} talleres
                        </TableCell>
                        <TableCell>
                          <p
                            className={`text-xs font-semibold ${COMPANY_STATUS_STYLES[c.status]}`}
                          >
                            {c.status}
                          </p>
                          <p className="text-xs text-slate-500">
                            {c.isVerified ? 'Verificada' : 'Sin verificar'}
                          </p>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex flex-wrap justify-end gap-2">
                            {!(c.status === 'ACTIVA' && c.isVerified) && (
                              <Button
                                type="button"
                                size="sm"
                                disabled={updateCompanyMutation.isPending}
                                onClick={() =>
                                  updateCompanyMutation.mutate({
                                    companyId: c.id,
                                    status: 'ACTIVA',
                                    isVerified: true,
                                  })
                                }
                              >
                                <ShieldCheck className="h-3.5 w-3.5" />
                                <span>Verificar</span>
                              </Button>
                            )}
                            {c.status !== 'SUSPENDIDA' && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={updateCompanyMutation.isPending}
                                onClick={() =>
                                  updateCompanyMutation.mutate({
                                    companyId: c.id,
                                    status: 'SUSPENDIDA',
                                    isVerified: c.isVerified,
                                  })
                                }
                              >
                                Suspender
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        )}

        {/* TAB 2: CATEGORIES */}
        {activeTab === 'categories' && (
          <Card className="bg-white">
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="text-base">
                  Categorías de productos y reglas base
                </CardTitle>
                <CardDescription>
                  Define los meses de garantía legal sugeridos y la frecuencia de
                  mantenimiento preventivo por categoría.
                </CardDescription>
              </div>
              <Button size="sm" onClick={openCreateCategory}>
                <Plus className="h-4 w-4" />
                <span>Nueva categoría</span>
              </Button>
            </CardHeader>
            <CardContent>
              {categoriesQuery.isLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : categories.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No hay categorías configuradas.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Categoría</TableHead>
                      <TableHead>Garantía base</TableHead>
                      <TableHead>Mantenimiento</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {categories.map((cat) => (
                      <TableRow key={cat.id}>
                        <TableCell>
                          <p className="font-medium text-slate-900">
                            {cat.name}
                          </p>
                          <p className="font-mono text-xs text-slate-500">
                            {cat.slug}
                            {cat.description ? ` · ${cat.description}` : ''}
                          </p>
                        </TableCell>
                        <TableCell className="text-sm text-slate-700 tabular-nums">
                          {cat.defaultWarrantyMonths} meses
                        </TableCell>
                        <TableCell className="text-sm text-slate-700 tabular-nums">
                          {cat.maintenanceIntervalDays
                            ? `Cada ${cat.maintenanceIntervalDays} días`
                            : 'Sin intervalo'}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`text-xs font-semibold ${
                              cat.isActive
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {cat.isActive ? 'Activa' : 'Inactiva'}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openEditCategory(cat)}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>Editar</span>
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={toggleCategoryActiveMutation.isPending}
                              onClick={() =>
                                toggleCategoryActiveMutation.mutate({
                                  id: cat.id,
                                  isActive: !cat.isActive,
                                })
                              }
                            >
                              {cat.isActive ? 'Desactivar' : 'Activar'}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        )}

        {/* TAB 3: AUDIT LOGS */}
        {activeTab === 'audit' && (
          <Card className="bg-white">
            <CardHeader className="space-y-4">
              <div>
                <CardTitle className="text-base">
                  Auditoría global de eventos
                </CardTitle>
                <CardDescription>
                  Registro inmutable de acciones críticas sobre empresas,
                  garantías, documentos y solicitudes.
                </CardDescription>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <Label htmlFor="audit-action-filter">Filtrar por acción</Label>
                  <Input
                    id="audit-action-filter"
                    placeholder="Ej: ADMIN_COMPANY_STATUS_UPDATED"
                    value={auditActionFilter}
                    onChange={(e) => {
                      setAuditActionFilter(e.target.value);
                      setAuditPage(1);
                    }}
                  />
                </div>
                <div>
                  <Label htmlFor="audit-entity-filter">Filtrar por entidad</Label>
                  <Input
                    id="audit-entity-filter"
                    placeholder="Ej: companies, products, warranties"
                    value={auditEntityFilter}
                    onChange={(e) => {
                      setAuditEntityFilter(e.target.value);
                      setAuditPage(1);
                    }}
                  />
                </div>
                <div className="flex items-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setAuditActionFilter('');
                      setAuditEntityFilter('');
                      setAuditPage(1);
                    }}
                  >
                    Limpiar filtros
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {auditQuery.isLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : auditLogs.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No se encontraron eventos de auditoría con los filtros aplicados.
                </p>
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Fecha</TableHead>
                        <TableHead>Actor</TableHead>
                        <TableHead>Acción</TableHead>
                        <TableHead>Entidad</TableHead>
                        <TableHead>Empresa</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {auditLogs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            {formatDateCO(log.createdAt)}
                          </TableCell>
                          <TableCell>
                            <p className="text-sm font-medium text-slate-900">
                              {log.actorName || 'Sistema'}
                            </p>
                            <p className="text-xs text-slate-500">
                              {log.actorEmail || '—'}
                            </p>
                          </TableCell>
                          <TableCell className="font-mono text-xs text-slate-800">
                            {log.action}
                          </TableCell>
                          <TableCell className="font-mono text-xs text-slate-600 tabular-nums">
                            {log.entityType} · #{log.entityId}
                          </TableCell>
                          <TableCell className="text-xs text-slate-600">
                            {log.companyName || '—'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>

                  <div className="flex items-center justify-between pt-2 text-xs text-slate-600 tabular-nums">
                    <span>
                      Página {auditPage} de {auditTotalPages} · {auditTotal}{' '}
                      eventos
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={auditPage <= 1}
                        onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                      >
                        Anterior
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={auditPage >= auditTotalPages}
                        onClick={() =>
                          setAuditPage((p) => Math.min(auditTotalPages, p + 1))
                        }
                      >
                        Siguiente
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Category Create/Edit Dialog */}
      <Dialog
        open={categoryDialogOpen}
        onClose={() => {
          setCategoryDialogOpen(false);
          setEditingCategory(null);
        }}
        title={editingCategory ? 'Editar categoría' : 'Nueva categoría'}
        description="Configura los parámetros base de garantía y mantenimiento."
      >
        <form
          onSubmit={categoryForm.handleSubmit((vals) =>
            saveCategoryMutation.mutate(vals)
          )}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="cat-name">Nombre de la categoría</Label>
            <Input
              id="cat-name"
              placeholder="Ej: Electrodomésticos de cocina"
              {...categoryForm.register('name', {
                onChange: (e) => {
                  if (!editingCategory && !slugTouched) {
                    categoryForm.setValue(
                      'slug',
                      slugifyCategoryName(e.target.value),
                      { shouldValidate: true }
                    );
                  }
                },
              })}
            />
            {categoryForm.formState.errors.name && (
              <p className="text-xs text-red-600">
                {categoryForm.formState.errors.name.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cat-slug">Slug único</Label>
            <Input
              id="cat-slug"
              disabled={Boolean(editingCategory)}
              placeholder="electrodomesticos-cocina"
              {...categoryForm.register('slug', {
                onChange: () => setSlugTouched(true),
              })}
            />
            {categoryForm.formState.errors.slug && (
              <p className="text-xs text-red-600">
                {categoryForm.formState.errors.slug.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cat-desc">Descripción</Label>
            <Input
              id="cat-desc"
              placeholder="Cobertura típica y recomendaciones"
              {...categoryForm.register('description')}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cat-warranty-months">
                Garantía sugerida (meses)
              </Label>
              <Input
                id="cat-warranty-months"
                type="number"
                min={1}
                max={120}
                {...categoryForm.register('defaultWarrantyMonths')}
              />
              {categoryForm.formState.errors.defaultWarrantyMonths && (
                <p className="text-xs text-red-600">
                  {categoryForm.formState.errors.defaultWarrantyMonths.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cat-maint-days">
                Intervalo mantenimiento (días, opcional)
              </Label>
              <Input
                id="cat-maint-days"
                type="number"
                min={15}
                max={1825}
                placeholder="Ej: 180"
                {...categoryForm.register('maintenanceIntervalDays')}
              />
              {categoryForm.formState.errors.maintenanceIntervalDays && (
                <p className="text-xs text-red-600">
                  {categoryForm.formState.errors.maintenanceIntervalDays.message}
                </p>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCategoryDialogOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saveCategoryMutation.isPending}>
              {saveCategoryMutation.isPending
                ? 'Guardando...'
                : editingCategory
                  ? 'Guardar cambios'
                  : 'Crear categoría'}
            </Button>
          </div>
        </form>
      </Dialog>
    </AppShell>
  );
}
