import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileUp, Search, Trash2 } from 'lucide-react';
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
import { ApiError, apiRequest } from '../../lib/api-client.ts';
import { formatDateCO } from '../../lib/utils.ts';
import { PRODUCT_DOCUMENT_TYPES } from '../../../shared/types/domain.ts';
import { downloadPrivateDocument, formatBytes } from './DocumentAccessHelper.ts';

interface DocumentListItem {
  id: number;
  productId: number;
  productName: string;
  productBrand: string;
  documentType: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageProvider: string;
  uploadedByName: string;
  canDelete: boolean;
  createdAt: string;
}

interface DocumentsResponse {
  items: DocumentListItem[];
  total: number;
  page: number;
  pageSize: number;
}

interface ProductOption {
  id: number;
  name: string;
  brand: string;
  model: string;
}

export function DocumentsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = React.useState('');
  const [docTypeFilter, setDocTypeFilter] = React.useState('');
  const [productFilter, setProductFilter] = React.useState('');
  const [page, setPage] = React.useState(1);

  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [selectedProductId, setSelectedProductId] = React.useState('');
  const [selectedDocType, setSelectedDocType] = React.useState('FACTURA');
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const params = new URLSearchParams({ page: String(page), pageSize: '15' });
  if (search.trim()) params.set('search', search.trim());
  if (docTypeFilter) params.set('documentType', docTypeFilter);
  if (productFilter) params.set('productId', productFilter);

  const docsQuery = useQuery({
    queryKey: ['documents', page, search, docTypeFilter, productFilter],
    queryFn: () => apiRequest<DocumentsResponse>(`/documents?${params.toString()}`),
  });

  const productsQuery = useQuery({
    queryKey: ['products', 'for-documents'],
    queryFn: () =>
      apiRequest<{ items: ProductOption[] }>('/products?page=1&pageSize=100'),
  });

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!selectedProductId) {
        throw new Error('Selecciona un producto.');
      }
      if (!selectedFile) {
        throw new Error('Selecciona un archivo PDF, imagen o XML.');
      }
      const formData = new FormData();
      formData.append('productId', selectedProductId);
      formData.append('documentType', selectedDocType);
      formData.append('file', selectedFile);

      return apiRequest('/documents', {
        method: 'POST',
        body: formData,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      setSelectedFile(null);
      setUploadOpen(false);
    },
    onError: (err) => {
      setUploadError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Error al subir el documento.'
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (documentId: number) =>
      apiRequest(`/documents/${documentId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiError ? err.message : 'No fue posible eliminar el archivo.'
      );
    },
  });

  const handleDownload = async (documentId: number) => {
    setActionError(null);
    try {
      await downloadPrivateDocument(documentId);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo descargar el documento.'
      );
    }
  };

  const totalPages = Math.max(
    1,
    Math.ceil((docsQuery.data?.total ?? 0) / (docsQuery.data?.pageSize ?? 15))
  );

  return (
    <AppShell
      breadcrumb="GARANTÍA360 / Documentos privados"
      actions={
        <Button
          size="sm"
          onClick={() => {
            setUploadError(null);
            if (!selectedProductId && productsQuery.data?.items[0]) {
              setSelectedProductId(String(productsQuery.data.items[0].id));
            }
            setUploadOpen(true);
          }}
        >
          <FileUp className="h-4 w-4" />
          <span>Subir documento</span>
        </Button>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Repositorio documental privado
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Facturas electrónicas, certificados de garantía y evidencias protegidas por
              autorización de acceso.
            </p>
          </div>
          {docsQuery.data && (
            <p className="text-xs text-slate-500 tabular-nums">
              {docsQuery.data.total} archivos registrados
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

        <Card className="bg-white">
          <CardContent className="pt-6">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="md:col-span-5 relative">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Buscar por nombre de archivo..."
                  className="pl-9"
                  aria-label="Buscar documentos"
                />
              </div>

              <div className="md:col-span-4">
                <select
                  aria-label="Filtrar por producto"
                  value={productFilter}
                  onChange={(e) => {
                    setProductFilter(e.target.value);
                    setPage(1);
                  }}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Todos los productos</option>
                  {(productsQuery.data?.items || []).map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name} ({p.brand})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <select
                  aria-label="Filtrar por tipo de documento"
                  value={docTypeFilter}
                  onChange={(e) => {
                    setDocTypeFilter(e.target.value);
                    setPage(1);
                  }}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Todos los tipos</option>
                  {PRODUCT_DOCUMENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Archivos autorizados</CardTitle>
          </CardHeader>
          <CardContent>
            {docsQuery.isLoading ? (
              <div className="space-y-3 py-4">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-11 w-full" />
                ))}
              </div>
            ) : docsQuery.isError ? (
              <div className="py-8 text-center text-sm text-red-700">
                No fue posible cargar tus documentos.
              </div>
            ) : (docsQuery.data?.items || []).length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm font-medium text-slate-900">
                  No hay documentos privados cargados todavía.
                </p>
                <p className="text-xs text-slate-500">
                  Sube facturas en PDF, XML o fotografías nítidas para respaldar tus
                  garantías.
                </p>
                <Button
                  size="sm"
                  onClick={() => {
                    setUploadError(null);
                    setUploadOpen(true);
                  }}
                >
                  Subir primer documento
                </Button>
              </div>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Archivo</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Producto</TableHead>
                      <TableHead className="text-right">Tamaño</TableHead>
                      <TableHead>Cargado</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(docsQuery.data?.items || []).map((doc) => (
                      <TableRow key={doc.id}>
                        <TableCell>
                          <div className="font-medium text-slate-900">{doc.fileName}</div>
                          <div className="text-xs text-slate-500">
                            Por {doc.uploadedByName}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-slate-700">
                          {doc.documentType.replace(/_/g, ' ')}
                        </TableCell>
                        <TableCell className="text-xs text-slate-700">
                          {doc.productName} ({doc.productBrand})
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums text-slate-600">
                          {formatBytes(doc.sizeBytes)}
                        </TableCell>
                        <TableCell className="text-xs tabular-nums text-slate-600">
                          {formatDateCO(doc.createdAt)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => void handleDownload(doc.id)}
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>Descargar</span>
                            </Button>
                            {doc.canDelete && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={`Eliminar ${doc.fileName}`}
                                disabled={deleteMutation.isPending}
                                onClick={() => deleteMutation.mutate(doc.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-600" />
                              </Button>
                            )}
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

      <Dialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Subir documento privado"
        description="Se admiten archivos PDF, JPG, PNG, WebP o XML de hasta 10 MB."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setUploadError(null);
            uploadMutation.mutate();
          }}
          className="space-y-4"
        >
          {uploadError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {uploadError}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="doc-product">Producto asociado</Label>
            <select
              id="doc-product"
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="">Selecciona un producto</option>
              {(productsQuery.data?.items || []).map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name} — {p.brand} {p.model}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="doc-type">Tipo de documento</Label>
            <select
              id="doc-type"
              value={selectedDocType}
              onChange={(e) => setSelectedDocType(e.target.value)}
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {PRODUCT_DOCUMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="doc-file">Archivo</Label>
            <Input
              id="doc-file"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.xml"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setUploadOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={uploadMutation.isPending}>
              {uploadMutation.isPending ? 'Subiendo...' : 'Guardar documento'}
            </Button>
          </div>
        </form>
      </Dialog>
    </AppShell>
  );
}
