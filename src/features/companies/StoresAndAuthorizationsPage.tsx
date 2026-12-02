import * as React from 'react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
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
  AUTHORIZATION_SCOPES,
  type CreateConsumerAuthorizationInput,
  type CreateStoreInput,
  createConsumerAuthorizationSchema,
  createStoreSchema,
} from '../../../shared/schemas/products.ts';
import { COLOMBIA_DEPARTMENTS } from '../../../shared/types/domain.ts';

interface DirectoryCompany {
  id: number;
  nit: string;
  tradeName: string;
  companyType: string;
  city: string;
}

interface AuthorizationItem {
  id: number;
  scope: string;
  status: string;
  grantedAt: string;
  companyName?: string;
  companyNit?: string;
  consumerId?: number;
  productName?: string | null;
}

interface StoreItem {
  id: number;
  code: string;
  name: string;
  department: string;
  city: string;
  address: string;
  isActive: boolean;
}

export function StoresAndAuthorizationsPage() {
  const { session } = useAuth();
  const roleCode = session?.profile?.roleCode;
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const directoryQuery = useQuery({
    queryKey: ['companies', 'directory'],
    queryFn: () => apiRequest<{ items: DirectoryCompany[] }>('/companies/directory'),
    enabled: roleCode === 'CONSUMIDOR',
  });

  const authsQuery = useQuery({
    queryKey: ['companies', 'authorizations'],
    queryFn: () => apiRequest<{ items: AuthorizationItem[] }>('/companies/authorizations'),
    enabled: roleCode === 'CONSUMIDOR' || roleCode === 'COMERCIO',
  });

  const storesQuery = useQuery({
    queryKey: ['companies', 'my-stores'],
    queryFn: () => apiRequest<{ items: StoreItem[] }>('/companies/my-stores'),
    enabled: roleCode === 'COMERCIO',
  });

  const authForm = useForm<
    z.input<typeof createConsumerAuthorizationSchema>,
    unknown,
    CreateConsumerAuthorizationInput
  >({
    resolver: zodResolver(createConsumerAuthorizationSchema),
    defaultValues: {
      companyId: 0,
      scope: 'REGISTRO_VENTA',
    },
  });

  const storeForm = useForm<CreateStoreInput>({
    resolver: zodResolver(createStoreSchema),
    defaultValues: {
      code: '',
      name: '',
      department: 'Bogotá D.C.',
      city: '',
      address: '',
      phone: '',
      email: '',
    },
  });

  const grantMutation = useMutation({
    mutationFn: (payload: CreateConsumerAuthorizationInput) =>
      apiRequest('/companies/authorizations', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['companies', 'authorizations'] });
      authForm.reset();
      setModalOpen(false);
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.message : 'No fue posible otorgar autorización.');
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/companies/authorizations/${id}/revoke`, { method: 'PATCH' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['companies', 'authorizations'] });
    },
  });

  const createStoreMutation = useMutation({
    mutationFn: (payload: CreateStoreInput) =>
      apiRequest('/companies/my-stores', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['companies', 'my-stores'] });
      storeForm.reset();
      setModalOpen(false);
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.message : 'No fue posible crear la sede.');
    },
  });

  return (
    <AppShell
      breadcrumb={
        roleCode === 'COMERCIO'
          ? 'GARANTÍA360 / Sedes y autorizaciones'
          : 'GARANTÍA360 / Autorizaciones de privacidad'
      }
      actions={
        roleCode === 'CONSUMIDOR' || roleCode === 'COMERCIO' ? (
          <Button
            size="sm"
            onClick={() => {
              setFormError(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            <span>
              {roleCode === 'COMERCIO' ? 'Nueva sede' : 'Autorizar comercio'}
            </span>
          </Button>
        ) : undefined
      }
    >
      <div className="max-w-5xl space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {roleCode === 'COMERCIO'
              ? 'Establecimientos y autorizaciones recibidas'
              : 'Autorizaciones a comercios y talleres'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {roleCode === 'COMERCIO'
              ? 'Administra tus sucursales registradas y consulta los consumidores que han autorizado ventas posventa.'
              : 'Controla qué empresas pueden registrar ventas o consultar tus garantías conforme a la Ley 1581 de 2012.'}
          </p>
        </div>

        {roleCode === 'COMERCIO' && (
          <Card className="bg-white">
            <CardHeader>
              <CardTitle className="text-base">Sedes del comercio</CardTitle>
              <CardDescription>
                Sucursales activas habilitadas para emitir facturas y garantías.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Código</TableHead>
                    <TableHead>Sede</TableHead>
                    <TableHead>Ciudad</TableHead>
                    <TableHead>Dirección</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(storesQuery.data?.items || []).map((store) => (
                    <TableRow key={store.id}>
                      <TableCell className="font-mono text-xs">{store.code}</TableCell>
                      <TableCell className="font-medium">{store.name}</TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {store.city}, {store.department}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">{store.address}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}

        <Card className="bg-white">
          <CardHeader>
            <CardTitle className="text-base">
              {roleCode === 'COMERCIO'
                ? 'Autorizaciones vigentes de consumidores'
                : 'Empresas autorizadas'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{roleCode === 'COMERCIO' ? 'Consumidor' : 'Empresa'}</TableHead>
                  <TableHead>Alcance</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Fecha</TableHead>
                  {roleCode === 'CONSUMIDOR' && (
                    <TableHead className="text-right">Acción</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {(authsQuery.data?.items || []).map((auth) => (
                  <TableRow key={auth.id}>
                    <TableCell>
                      {roleCode === 'COMERCIO' ? (
                        <span className="font-mono text-xs">Usuario #{auth.consumerId}</span>
                      ) : (
                        <div>
                          <div className="font-medium">{auth.companyName}</div>
                          <div className="font-mono text-xs text-slate-500">
                            NIT {auth.companyNit}
                          </div>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-slate-700">
                      {auth.scope.replace(/_/g, ' ')}
                    </TableCell>
                    <TableCell className="text-xs font-medium text-slate-800">
                      {auth.status}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums text-slate-600">
                      {formatDateCO(auth.grantedAt)}
                    </TableCell>
                    {roleCode === 'CONSUMIDOR' && (
                      <TableCell className="text-right">
                        {auth.status === 'ACTIVA' ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={revokeMutation.isPending}
                            onClick={() => revokeMutation.mutate(auth.id)}
                          >
                            Revocar
                          </Button>
                        ) : (
                          <span className="text-xs text-slate-400">Revocada</span>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
                {(authsQuery.data?.items || []).length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={roleCode === 'CONSUMIDOR' ? 5 : 4}
                      className="text-center text-sm text-slate-500 py-8"
                    >
                      No existen autorizaciones registradas.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {roleCode === 'CONSUMIDOR' && (
        <Dialog
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          title="Autorizar comercio"
          description="Permite que un comercio registrado asocie ventas o consulte garantías a tu nombre."
        >
          <form
            onSubmit={authForm.handleSubmit((values) => {
              setFormError(null);
              grantMutation.mutate(values);
            })}
            className="space-y-4"
          >
            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="a-company">Comercio o empresa</Label>
              <select
                id="a-company"
                {...authForm.register('companyId')}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value={0}>Selecciona una empresa</option>
                {(directoryQuery.data?.items || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.tradeName} · NIT {c.nit} ({c.city})
                  </option>
                ))}
              </select>
              {authForm.formState.errors.companyId && (
                <p className="text-xs text-red-600">
                  {authForm.formState.errors.companyId.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="a-scope">Alcance de la autorización</Label>
              <select
                id="a-scope"
                {...authForm.register('scope')}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {AUTHORIZATION_SCOPES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={grantMutation.isPending}>
                {grantMutation.isPending ? 'Autorizando...' : 'Otorgar permiso'}
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      {roleCode === 'COMERCIO' && (
        <Dialog
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          title="Crear nueva sede"
          description="Registra una nueva sucursal comercial bajo tu NIT."
        >
          <form
            onSubmit={storeForm.handleSubmit((values) => {
              setFormError(null);
              createStoreMutation.mutate(values);
            })}
            className="space-y-4"
          >
            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="st-code">Código sede</Label>
                <Input id="st-code" placeholder="SEDE-02" {...storeForm.register('code')} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="st-name">Nombre</Label>
                <Input id="st-name" placeholder="Sucursal Centro" {...storeForm.register('name')} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="st-dep">Departamento</Label>
                <select
                  id="st-dep"
                  {...storeForm.register('department')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {COLOMBIA_DEPARTMENTS.map((dep) => (
                    <option key={dep} value={dep}>
                      {dep}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="st-city">Ciudad</Label>
                <Input id="st-city" placeholder="Cali" {...storeForm.register('city')} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="st-address">Dirección física</Label>
              <Input id="st-address" placeholder="Av. 6N # 24-10" {...storeForm.register('address')} />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={createStoreMutation.isPending}>
                {createStoreMutation.isPending ? 'Creando...' : 'Crear sede'}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </AppShell>
  );
}
