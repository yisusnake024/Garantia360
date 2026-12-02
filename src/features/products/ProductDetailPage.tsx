import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Edit3 } from 'lucide-react';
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
import { useAuth } from '../../context/AuthContext.tsx';
import { ApiError, apiRequest } from '../../lib/api-client.ts';
import { formatCop, formatDateCO } from '../../lib/utils.ts';
import {
  type UpdateProductInput,
  updateProductSchema,
} from '../../../shared/schemas/products.ts';
import { PRODUCT_STATUSES } from '../../../shared/types/domain.ts';

interface ProductDetailResponse {
  product: {
    id: number;
    ownerId: number;
    name: string;
    brand: string;
    model: string;
    serialNumber: string | null;
    sku: string | null;
    invoiceNumber: string | null;
    purchaseDate: string;
    purchasePriceCop: number;
    status: string;
    notes: string | null;
  };
  category: { id: number; name: string };
  store: { id: number; name: string; city: string } | null;
  sellerCompany: { id: number; tradeName: string; nit: string } | null;
  owner: { id: number; fullName: string; city: string | null; department: string | null };
  warranties: Array<{
    id: number;
    warrantyType: string;
    providerName: string;
    startDate: string;
    effectiveEndDate: string;
    extendedDaysByRepair: number;
    status: string;
    coverageTerms: string;
  }>;
  historyEvents: Array<{
    id: number;
    eventType: string;
    title: string;
    summary: string;
    occurredAt: string;
    actorName: string;
  }>;
  documentsCount: number;
}

export function ProductDetailPage() {
  const { id } = useParams();
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [editOpen, setEditOpen] = React.useState(false);
  const [editError, setEditError] = React.useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ['products', 'detail', id],
    queryFn: () => apiRequest<ProductDetailResponse>(`/products/${id}`),
    enabled: Boolean(id),
  });

  const product = detailQuery.data?.product;
  const canEdit =
    session?.profile?.roleCode === 'ADMIN' ||
    (product && session?.profile?.id === product.ownerId);

  const editForm = useForm<UpdateProductInput>({
    resolver: zodResolver(updateProductSchema),
    values: {
      name: product?.name || '',
      brand: product?.brand || '',
      model: product?.model || '',
      serialNumber: product?.serialNumber || '',
      sku: product?.sku || '',
      invoiceNumber: product?.invoiceNumber || '',
      status: (product?.status as UpdateProductInput['status']) || 'ACTIVO',
      notes: product?.notes || '',
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateProductInput) =>
      apiRequest(`/products/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      setEditOpen(false);
    },
    onError: (err) => {
      setEditError(err instanceof ApiError ? err.message : 'No fue posible actualizar.');
    },
  });

  return (
    <AppShell
      breadcrumb={`GARANTÍA360 / Productos / ${product?.name || 'Detalle'}`}
      actions={
        <div className="flex items-center gap-2">
          <Link to="/app/productos">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" />
              <span>Volver</span>
            </Button>
          </Link>
          {canEdit && (
            <Button
              size="sm"
              onClick={() => {
                setEditError(null);
                setEditOpen(true);
              }}
            >
              <Edit3 className="h-4 w-4" />
              <span>Editar ficha</span>
            </Button>
          )}
        </div>
      }
    >
      {detailQuery.isLoading ? (
        <div className="max-w-5xl space-y-4">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : detailQuery.isError || !detailQuery.data ? (
        <Card className="max-w-2xl bg-white">
          <CardContent className="py-8 text-sm text-red-700">
            No tienes permisos para ver este producto o el registro no existe.
          </CardContent>
        </Card>
      ) : (
        <div className="max-w-5xl space-y-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {detailQuery.data.category.name} · Estado {detailQuery.data.product.status.replace(/_/g, ' ')}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
                {detailQuery.data.product.name}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                {detailQuery.data.product.brand} · Modelo {detailQuery.data.product.model}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs text-slate-500">Valor de compra</p>
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900">
                {formatCop(detailQuery.data.product.purchasePriceCop)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Technical Summary */}
            <Card className="lg:col-span-5 bg-white">
              <CardHeader>
                <CardTitle className="text-base">Ficha del producto</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex justify-between border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Serial / IMEI</span>
                  <span className="font-mono text-slate-900">
                    {detailQuery.data.product.serialNumber || 'No registrado'}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Factura</span>
                  <span className="font-mono text-slate-900">
                    {detailQuery.data.product.invoiceNumber || 'Sin número'}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Fecha compra</span>
                  <span className="tabular-nums text-slate-900">
                    {formatDateCO(detailQuery.data.product.purchaseDate)}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Titular</span>
                  <span className="text-slate-900">{detailQuery.data.owner.fullName}</span>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Comercio</span>
                  <span className="text-slate-900">
                    {detailQuery.data.sellerCompany
                      ? `${detailQuery.data.sellerCompany.tradeName}${
                          detailQuery.data.store ? ` (${detailQuery.data.store.name})` : ''
                        }`
                      : 'Registro directo del consumidor'}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Documentos adjuntos</span>
                  <Link
                    to="/app/documentos"
                    className="font-mono tabular-nums text-blue-700 hover:underline"
                  >
                    {detailQuery.data.documentsCount} (Gestionar)
                  </Link>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Mantenimientos</span>
                  <Link
                    to="/app/mantenimientos"
                    className="text-blue-700 hover:underline"
                  >
                    Ver agenda
                  </Link>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Servicio técnico</span>
                  <Link
                    to="/app/solicitudes"
                    className="text-blue-700 hover:underline"
                  >
                    Solicitudes / Reparaciones
                  </Link>
                </div>
                {detailQuery.data.product.notes && (
                  <div className="border-t border-slate-100 pt-3">
                    <p className="text-xs text-slate-500">Notas</p>
                    <p className="mt-1 text-xs text-slate-700">
                      {detailQuery.data.product.notes}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Warranties & Digital Timeline */}
            <div className="lg:col-span-7 space-y-6">
              <Card className="bg-white">
                <CardHeader className="flex flex-row items-start justify-between gap-4">
                  <div>
                    <CardTitle className="text-base">Garantías asociadas</CardTitle>
                    <CardDescription>
                      Cobertura legal, de fabricante o extendida calculada sobre la fecha de compra.
                    </CardDescription>
                  </div>
                  <Link
                    to="/app/garantias"
                    className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    Gestionar garantías
                  </Link>
                </CardHeader>
                <CardContent className="space-y-3">
                  {detailQuery.data.warranties.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      Este producto aún no tiene garantías registradas.
                    </p>
                  ) : (
                    detailQuery.data.warranties.map((w) => (
                      <div
                        key={w.id}
                        className="rounded-lg border border-slate-200 p-4 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-sm text-slate-900">
                            Garantía {w.warrantyType} · {w.providerName}
                          </span>
                          <span className="text-xs font-semibold text-blue-700">
                            {w.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">{w.coverageTerms}</p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          Inicio: {formatDateCO(w.startDate)} · Vigente hasta:{' '}
                          {formatDateCO(w.effectiveEndDate)}
                          {w.extendedDaysByRepair > 0
                            ? ` (+${w.extendedDaysByRepair} días por reparación)`
                            : ''}
                        </p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card className="bg-white">
                <CardHeader>
                  <CardTitle className="text-base">Historial digital del producto</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {detailQuery.data.historyEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3 last:border-0 last:pb-0"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-900">{ev.title}</p>
                        <p className="text-xs text-slate-600">{ev.summary}</p>
                        <p className="mt-1 text-xs text-slate-400">Por {ev.actorName}</p>
                      </div>
                      <span className="text-xs tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateCO(ev.occurredAt)}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}

      {canEdit && (
        <Dialog
          open={editOpen}
          onClose={() => setEditOpen(false)}
          title="Editar ficha del producto"
        >
          <form
            onSubmit={editForm.handleSubmit((values) => {
              setEditError(null);
              updateMutation.mutate(values);
            })}
            className="space-y-4"
          >
            {editError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {editError}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="e-name">Nombre</Label>
              <Input id="e-name" {...editForm.register('name')} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="e-brand">Marca</Label>
                <Input id="e-brand" {...editForm.register('brand')} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="e-model">Modelo</Label>
                <Input id="e-model" {...editForm.register('model')} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="e-serial">Serial</Label>
                <Input id="e-serial" {...editForm.register('serialNumber')} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="e-invoice">Factura</Label>
                <Input id="e-invoice" {...editForm.register('invoiceNumber')} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="e-status">Estado</Label>
              <select
                id="e-status"
                {...editForm.register('status')}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {PRODUCT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? 'Guardando...' : 'Guardar cambios'}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </AppShell>
  );
}
