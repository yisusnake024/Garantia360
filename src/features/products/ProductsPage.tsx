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
import { formatCop, formatDateCO } from '../../lib/utils.ts';
import {
  type CreateCommerceSaleProductInput,
  type CreateConsumerProductInput,
  createCommerceSaleProductSchema,
  createConsumerProductSchema,
} from '../../../shared/schemas/products.ts';
import { PRODUCT_STATUSES } from '../../../shared/types/domain.ts';
import {
  type ProductImageAnalysisResult,
  ProductImageScanner,
} from './ProductImageScanner.tsx';

interface ProductListItem {
  id: number;
  name: string;
  brand: string;
  model: string;
  serialNumber: string | null;
  invoiceNumber: string | null;
  purchaseDate: string;
  purchasePriceCop: number;
  status: string;
  categoryId: number;
  categoryName: string;
  storeName: string | null;
  sellerCompanyName: string | null;
}

interface ProductsResponse {
  items: ProductListItem[];
  total: number;
  page: number;
  pageSize: number;
}

interface CategoryItem {
  id: number;
  name: string;
  defaultWarrantyMonths: number;
}

interface DirectoryCompany {
  id: number;
  tradeName: string;
  companyType: string;
  stores: Array<{ id: number; name: string; city: string }>;
}

interface StoreItem {
  id: number;
  code: string;
  name: string;
  city: string;
}

function StatusLabel({ status }: { status: string }) {
  const styles: Record<string, string> = {
    ACTIVO: 'text-emerald-700',
    EN_SERVICIO: 'text-amber-700',
    TRANSFERIDO: 'text-slate-600',
    DADO_DE_BAJA: 'text-red-700',
  };
  return (
    <span className={`text-xs font-medium ${styles[status] || 'text-slate-700'}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function ProductsPage() {
  const { session } = useAuth();
  const roleCode = session?.profile?.roleCode;
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [modalError, setModalError] = React.useState<string | null>(null);
  const [scannedFile, setScannedFile] = React.useState<File | null>(null);
  const [scannedAnalysis, setScannedAnalysis] =
    React.useState<ProductImageAnalysisResult | null>(null);
  const [saveImageAsDocument, setSaveImageAsDocument] = React.useState(true);

  const queryParams = new URLSearchParams({
    page: String(page),
    pageSize: '15',
  });
  if (search.trim()) queryParams.set('search', search.trim());
  if (categoryFilter) queryParams.set('categoryId', categoryFilter);
  if (statusFilter) queryParams.set('status', statusFilter);

  const productsQuery = useQuery({
    queryKey: ['products', page, search, categoryFilter, statusFilter],
    queryFn: () => apiRequest<ProductsResponse>(`/products?${queryParams.toString()}`),
  });

  const categoriesQuery = useQuery({
    queryKey: ['catalogs', 'categories'],
    queryFn: () => apiRequest<{ items: CategoryItem[] }>('/catalogs/categories'),
  });

  const directoryQuery = useQuery({
    queryKey: ['companies', 'directory'],
    queryFn: () => apiRequest<{ items: DirectoryCompany[] }>('/companies/directory'),
    enabled: roleCode === 'CONSUMIDOR' && modalOpen,
  });

  const myStoresQuery = useQuery({
    queryKey: ['companies', 'my-stores'],
    queryFn: () => apiRequest<{ items: StoreItem[] }>('/companies/my-stores'),
    enabled: roleCode === 'COMERCIO' && modalOpen,
  });

  const consumerForm = useForm<
    z.input<typeof createConsumerProductSchema>,
    unknown,
    CreateConsumerProductInput
  >({
    resolver: zodResolver(createConsumerProductSchema),
    defaultValues: {
      categoryId: 1,
      storeId: null,
      name: '',
      brand: '',
      model: '',
      serialNumber: '',
      sku: '',
      invoiceNumber: '',
      purchaseDate: new Date().toISOString().slice(0, 10),
      purchasePriceCop: 0,
      notes: '',
      createLegalWarranty: true,
      warrantyMonths: 12,
    },
  });

  const commerceForm = useForm<
    z.input<typeof createCommerceSaleProductSchema>,
    unknown,
    CreateCommerceSaleProductInput
  >({
    resolver: zodResolver(createCommerceSaleProductSchema),
    defaultValues: {
      consumerIdentifier: '',
      storeId: 0,
      categoryId: 1,
      name: '',
      brand: '',
      model: '',
      serialNumber: '',
      sku: '',
      invoiceNumber: '',
      purchaseDate: new Date().toISOString().slice(0, 10),
      purchasePriceCop: 0,
      notes: '',
      warrantyMonths: 12,
    },
  });

  const attachScannedImageIfRequested = async (productId: number) => {
    if (!scannedFile || !saveImageAsDocument) {
      return;
    }
    const formData = new FormData();
    formData.append('productId', String(productId));
    formData.append(
      'documentType',
      scannedAnalysis?.detectedSourceType === 'FACTURA' ? 'FACTURA' : 'OTRO'
    );
    formData.append('file', scannedFile);
    await apiRequest('/documents', {
      method: 'POST',
      body: formData,
    }).catch(() => undefined);
  };

  const applyAnalysisToConsumerForm = (
    analysis: ProductImageAnalysisResult,
    file: File
  ) => {
    setScannedFile(file);
    setScannedAnalysis(analysis);
    if (analysis.categoryId) {
      consumerForm.setValue('categoryId', analysis.categoryId, {
        shouldValidate: true,
      });
    }
    if (analysis.warrantyMonths) {
      consumerForm.setValue('warrantyMonths', analysis.warrantyMonths, {
        shouldValidate: true,
      });
    }
    if (analysis.name) {
      consumerForm.setValue('name', analysis.name, { shouldValidate: true });
    }
    if (analysis.brand) {
      consumerForm.setValue('brand', analysis.brand, { shouldValidate: true });
    }
    if (analysis.model) {
      consumerForm.setValue('model', analysis.model, { shouldValidate: true });
    }
    if (analysis.serialNumber) {
      consumerForm.setValue('serialNumber', analysis.serialNumber);
    }
    if (analysis.sku) {
      consumerForm.setValue('sku', analysis.sku);
    }
    if (analysis.invoiceNumber) {
      consumerForm.setValue('invoiceNumber', analysis.invoiceNumber);
    }
    if (analysis.purchaseDate) {
      consumerForm.setValue('purchaseDate', analysis.purchaseDate, {
        shouldValidate: true,
      });
    }
    if (analysis.purchasePriceCop !== null) {
      consumerForm.setValue('purchasePriceCop', analysis.purchasePriceCop, {
        shouldValidate: true,
      });
    }
  };

  const applyAnalysisToCommerceForm = (
    analysis: ProductImageAnalysisResult,
    file: File
  ) => {
    setScannedFile(file);
    setScannedAnalysis(analysis);
    if (analysis.categoryId) {
      commerceForm.setValue('categoryId', analysis.categoryId, {
        shouldValidate: true,
      });
    }
    if (analysis.warrantyMonths) {
      commerceForm.setValue('warrantyMonths', analysis.warrantyMonths, {
        shouldValidate: true,
      });
    }
    if (analysis.name) {
      commerceForm.setValue('name', analysis.name, { shouldValidate: true });
    }
    if (analysis.brand) {
      commerceForm.setValue('brand', analysis.brand, { shouldValidate: true });
    }
    if (analysis.model) {
      commerceForm.setValue('model', analysis.model, { shouldValidate: true });
    }
    if (analysis.serialNumber) {
      commerceForm.setValue('serialNumber', analysis.serialNumber);
    }
    if (analysis.sku) {
      commerceForm.setValue('sku', analysis.sku);
    }
    if (analysis.invoiceNumber) {
      commerceForm.setValue('invoiceNumber', analysis.invoiceNumber, {
        shouldValidate: true,
      });
    }
    if (analysis.purchaseDate) {
      commerceForm.setValue('purchaseDate', analysis.purchaseDate, {
        shouldValidate: true,
      });
    }
    if (analysis.purchasePriceCop !== null) {
      commerceForm.setValue('purchasePriceCop', analysis.purchasePriceCop, {
        shouldValidate: true,
      });
    }
  };

  const resetScannerState = () => {
    setScannedFile(null);
    setScannedAnalysis(null);
    setSaveImageAsDocument(true);
  };

  const createConsumerMutation = useMutation({
    mutationFn: (payload: CreateConsumerProductInput) =>
      apiRequest<{ product: { id: number } }>('/products', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: async (data) => {
      await attachScannedImageIfRequested(data.product.id);
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
      consumerForm.reset();
      resetScannerState();
      setModalOpen(false);
    },
    onError: (err) => {
      setModalError(err instanceof ApiError ? err.message : 'Error al registrar el producto.');
    },
  });

  const createCommerceMutation = useMutation({
    mutationFn: (payload: CreateCommerceSaleProductInput) =>
      apiRequest<{ product: { id: number } }>('/products/store-sale', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: async (data) => {
      await attachScannedImageIfRequested(data.product.id);
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
      commerceForm.reset();
      resetScannerState();
      setModalOpen(false);
    },
    onError: (err) => {
      setModalError(err instanceof ApiError ? err.message : 'Error al registrar la venta.');
    },
  });

  const availableStores = React.useMemo(() => {
    const companies = directoryQuery.data?.items || [];
    return companies.flatMap((company) =>
      company.stores.map((s) => ({
        id: s.id,
        label: `${company.tradeName} — ${s.name} (${s.city})`,
      }))
    );
  }, [directoryQuery.data]);

  const canCreate = roleCode === 'CONSUMIDOR' || roleCode === 'COMERCIO';
  const totalPages = Math.max(
    1,
    Math.ceil((productsQuery.data?.total ?? 0) / (productsQuery.data?.pageSize ?? 15))
  );

  return (
    <AppShell
      breadcrumb="GARANTÍA360 / Productos"
      actions={
        canCreate ? (
          <Button
            size="sm"
            onClick={() => {
              setModalError(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            <span>{roleCode === 'COMERCIO' ? 'Registrar venta' : 'Registrar producto'}</span>
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              {roleCode === 'COMERCIO'
                ? 'Ventas y productos autorizados'
                : roleCode === 'CENTRO_SERVICIO'
                  ? 'Productos con solicitudes asignadas'
                  : 'Mis productos registrados'}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {roleCode === 'COMERCIO'
                ? 'Productos vendidos por tu establecimiento con autorización vigente del consumidor.'
                : 'Consulta seriales, facturas asociadas, valores en COP y accede al historial de cada equipo.'}
            </p>
          </div>
          {productsQuery.data && (
            <p className="text-xs text-slate-500 tabular-nums">
              {productsQuery.data.total} productos en total
            </p>
          )}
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
                  placeholder="Buscar por nombre, marca, modelo, serial o factura..."
                  className="pl-9"
                  aria-label="Buscar productos"
                />
              </div>

              <div className="md:col-span-3">
                <select
                  aria-label="Filtrar por categoría"
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <option value="">Todas las categorías</option>
                  {(categoriesQuery.data?.items || []).map((cat) => (
                    <option key={cat.id} value={String(cat.id)}>
                      {cat.name}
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
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <option value="">Todos los estados</option>
                  {PRODUCT_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Data Table */}
        <Card className="bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Inventario registrado</CardTitle>
          </CardHeader>
          <CardContent>
            {productsQuery.isLoading ? (
              <div className="space-y-3 py-4">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-11 w-full" />
                ))}
              </div>
            ) : productsQuery.isError ? (
              <div className="py-8 text-center text-sm text-red-700">
                No fue posible cargar la lista de productos. Intenta nuevamente.
              </div>
            ) : (productsQuery.data?.items || []).length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm font-medium text-slate-900">
                  Aún no hay productos que coincidan con tu consulta.
                </p>
                <p className="text-xs text-slate-500">
                  {roleCode === 'COMERCIO'
                    ? 'Asegúrate de que el consumidor haya otorgado autorización a tu comercio antes de registrar la venta.'
                    : 'Registra tu primer producto para controlar garantías, documentos y mantenimientos.'}
                </p>
                {canCreate && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setModalError(null);
                      setModalOpen(true);
                    }}
                  >
                    {roleCode === 'COMERCIO' ? 'Registrar primera venta' : 'Registrar primer producto'}
                  </Button>
                )}
              </div>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Producto</TableHead>
                      <TableHead>Categoría</TableHead>
                      <TableHead>Serial / Factura</TableHead>
                      <TableHead>Compra</TableHead>
                      <TableHead className="text-right">Valor (COP)</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Acción</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(productsQuery.data?.items || []).map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>
                          <div className="font-medium text-slate-900">{item.name}</div>
                          <div className="text-xs text-slate-500">
                            {item.brand} · {item.model}
                            {item.sellerCompanyName ? ` · ${item.sellerCompanyName}` : ''}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {item.categoryName}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-slate-700">
                          <div>{item.serialNumber || 'Sin serial'}</div>
                          {item.invoiceNumber && (
                            <div className="text-slate-500">Fac. {item.invoiceNumber}</div>
                          )}
                        </TableCell>
                        <TableCell className="text-xs tabular-nums text-slate-600">
                          {formatDateCO(item.purchaseDate)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums text-slate-900">
                          {formatCop(item.purchasePriceCop)}
                        </TableCell>
                        <TableCell>
                          <StatusLabel status={item.status} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Link
                            to={`/app/productos/${item.id}`}
                            className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                          >
                            Ver ficha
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

      {/* Modal: Consumer Create Product */}
      {roleCode === 'CONSUMIDOR' && (
        <Dialog
          open={modalOpen}
          onClose={() => {
            resetScannerState();
            setModalOpen(false);
          }}
          title="Registrar producto"
          description="Captura o sube una foto para autocompletar con IA, o ingresa los datos de compra manualmente."
          className="max-w-2xl max-h-[90vh] overflow-y-auto"
        >
          <form
            onSubmit={consumerForm.handleSubmit((values) => {
              setModalError(null);
              createConsumerMutation.mutate({
                ...values,
                storeId: values.storeId ? Number(values.storeId) : null,
              });
            })}
            className="space-y-4"
          >
            {modalError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {modalError}
              </div>
            )}

            <ProductImageScanner
              onAnalysisComplete={applyAnalysisToConsumerForm}
              onClearFile={() => {
                setScannedFile(null);
                setScannedAnalysis(null);
              }}
              saveAsDocument={saveImageAsDocument}
              onSaveAsDocumentChange={setSaveImageAsDocument}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="c-name">Nombre del producto</Label>
                <Input
                  id="c-name"
                  placeholder="Ej. Nevera No Frost 400L"
                  {...consumerForm.register('name')}
                />
                {consumerForm.formState.errors.name && (
                  <p className="text-xs text-red-600">
                    {consumerForm.formState.errors.name.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="c-category">Categoría</Label>
                <select
                  id="c-category"
                  {...consumerForm.register('categoryId')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {(categoriesQuery.data?.items || []).map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="c-store">Comercio vendedor (opcional)</Label>
                <select
                  id="c-store"
                  {...consumerForm.register('storeId')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Compra directa / comercio no listado</option>
                  {availableStores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="c-brand">Marca</Label>
                <Input id="c-brand" placeholder="Ej. Haceb" {...consumerForm.register('brand')} />
                {consumerForm.formState.errors.brand && (
                  <p className="text-xs text-red-600">
                    {consumerForm.formState.errors.brand.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="c-model">Modelo / Referencia</Label>
                <Input id="c-model" placeholder="Ej. N400-TITAN" {...consumerForm.register('model')} />
                {consumerForm.formState.errors.model && (
                  <p className="text-xs text-red-600">
                    {consumerForm.formState.errors.model.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="c-serial">Número de serie / IMEI</Label>
                <Input id="c-serial" placeholder="Opcional" {...consumerForm.register('serialNumber')} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="c-invoice">Número de factura</Label>
                <Input id="c-invoice" placeholder="Ej. FE-10459" {...consumerForm.register('invoiceNumber')} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="c-date">Fecha de compra</Label>
                <Input id="c-date" type="date" {...consumerForm.register('purchaseDate')} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="c-price">Valor de compra (COP)</Label>
                <Input
                  id="c-price"
                  type="number"
                  min={0}
                  {...consumerForm.register('purchasePriceCop')}
                />
                {consumerForm.formState.errors.purchasePriceCop && (
                  <p className="text-xs text-red-600">
                    {consumerForm.formState.errors.purchasePriceCop.message}
                  </p>
                )}
              </div>

              <div className="sm:col-span-2 flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    {...consumerForm.register('createLegalWarranty')}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  <span>Activar garantía legal inicial</span>
                </label>
                <div className="flex items-center gap-2">
                  <Label htmlFor="c-months" className="text-xs text-slate-600">
                    Meses:
                  </Label>
                  <Input
                    id="c-months"
                    type="number"
                    min={1}
                    max={120}
                    className="w-20 h-8"
                    {...consumerForm.register('warrantyMonths')}
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={createConsumerMutation.isPending}>
                {createConsumerMutation.isPending ? 'Guardando...' : 'Guardar producto'}
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      {/* Modal: Commerce Register Authorized Sale */}
      {roleCode === 'COMERCIO' && (
        <Dialog
          open={modalOpen}
          onClose={() => {
            resetScannerState();
            setModalOpen(false);
          }}
          title="Registrar venta a consumidor autorizado"
          description="El consumidor debe haber autorizado previamente a tu comercio."
          className="max-w-2xl max-h-[90vh] overflow-y-auto"
        >
          <form
            onSubmit={commerceForm.handleSubmit((values) => {
              setModalError(null);
              createCommerceMutation.mutate(values);
            })}
            className="space-y-4"
          >
            {modalError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {modalError}
              </div>
            )}

            <ProductImageScanner
              onAnalysisComplete={applyAnalysisToCommerceForm}
              onClearFile={() => {
                setScannedFile(null);
                setScannedAnalysis(null);
              }}
              saveAsDocument={saveImageAsDocument}
              onSaveAsDocumentChange={setSaveImageAsDocument}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="s-consumer">Correo o documento del consumidor</Label>
                <Input
                  id="s-consumer"
                  placeholder="cliente@correo.com o 1020304050"
                  {...commerceForm.register('consumerIdentifier')}
                />
                {commerceForm.formState.errors.consumerIdentifier && (
                  <p className="text-xs text-red-600">
                    {commerceForm.formState.errors.consumerIdentifier.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="s-store">Sede vendedora</Label>
                <select
                  id="s-store"
                  {...commerceForm.register('storeId')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value={0}>Selecciona una sede</option>
                  {(myStoresQuery.data?.items || []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} · {s.name} ({s.city})
                    </option>
                  ))}
                </select>
                {commerceForm.formState.errors.storeId && (
                  <p className="text-xs text-red-600">
                    {commerceForm.formState.errors.storeId.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="s-category">Categoría</Label>
                <select
                  id="s-category"
                  {...commerceForm.register('categoryId')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {(categoriesQuery.data?.items || []).map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="s-name">Nombre del producto</Label>
                <Input id="s-name" {...commerceForm.register('name')} />
                {commerceForm.formState.errors.name && (
                  <p className="text-xs text-red-600">
                    {commerceForm.formState.errors.name.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="s-brand">Marca</Label>
                <Input id="s-brand" {...commerceForm.register('brand')} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="s-model">Modelo</Label>
                <Input id="s-model" {...commerceForm.register('model')} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="s-serial">Serial / IMEI</Label>
                <Input id="s-serial" {...commerceForm.register('serialNumber')} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="s-invoice">Número de factura DIAN</Label>
                <Input id="s-invoice" {...commerceForm.register('invoiceNumber')} />
                {commerceForm.formState.errors.invoiceNumber && (
                  <p className="text-xs text-red-600">
                    {commerceForm.formState.errors.invoiceNumber.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="s-date">Fecha de venta</Label>
                <Input id="s-date" type="date" {...commerceForm.register('purchaseDate')} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="s-price">Valor venta (COP)</Label>
                <Input id="s-price" type="number" min={0} {...commerceForm.register('purchasePriceCop')} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="s-months">Garantía (meses)</Label>
                <Input id="s-months" type="number" min={1} max={120} {...commerceForm.register('warrantyMonths')} />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={createCommerceMutation.isPending}>
                {createCommerceMutation.isPending ? 'Registrando...' : 'Registrar venta'}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </AppShell>
  );
}
