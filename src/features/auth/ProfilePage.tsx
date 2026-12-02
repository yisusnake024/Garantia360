import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '../../components/layout/AppShell.tsx';
import { Button } from '../../components/ui/button.tsx';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../components/ui/card.tsx';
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
  type UpdateProfileInput,
  updateProfileSchema,
} from '../../../shared/schemas/auth.ts';
import { COLOMBIA_DEPARTMENTS } from '../../../shared/types/domain.ts';

interface AuditItem {
  id: number;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
}

export function ProfilePage() {
  const { session, refreshSession } = useAuth();
  const profile = session?.profile;
  const [saveMessage, setSaveMessage] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);

  const form = useForm<UpdateProfileInput>({
    resolver: zodResolver(updateProfileSchema),
    values: {
      fullName: profile?.fullName || '',
      phone: profile?.phone || '',
      department:
        (profile?.department as UpdateProfileInput['department']) || 'Bogotá D.C.',
      city: profile?.city || '',
    },
  });

  const auditQuery = useQuery({
    queryKey: ['auth', 'audit-recent'],
    queryFn: () => apiRequest<{ items: AuditItem[] }>('/auth/audit-recent'),
  });

  const onSubmit = async (values: UpdateProfileInput) => {
    setSaveMessage(null);
    setSaveError(null);
    try {
      await apiRequest('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(values),
      });
      await refreshSession();
      await auditQuery.refetch();
      setSaveMessage('Tus datos de perfil fueron actualizados correctamente.');
    } catch (err) {
      setSaveError(
        err instanceof ApiError
          ? err.message
          : 'No fue posible actualizar tu perfil.'
      );
    }
  };

  if (!profile) {
    return null;
  }

  return (
    <AppShell breadcrumb="GARANTÍA360 / Mi perfil y seguridad">
      <div className="max-w-4xl space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Perfil y control de acceso
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Rol activo: <span className="font-medium text-slate-900">{profile.roleName}</span>
            {' · '}
            {profile.documentType} {profile.documentNumber || 'Sin número'}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7 bg-white">
            <CardHeader>
              <CardTitle>Información de contacto</CardTitle>
              <CardDescription>
                Actualiza tu ubicación y teléfono para notificaciones de servicio técnico.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                {saveMessage && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                    {saveMessage}
                  </div>
                )}
                {saveError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {saveError}
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="fullName">Nombre completo</Label>
                  <Input id="fullName" {...form.register('fullName')} />
                  {form.formState.errors.fullName && (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.fullName.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="phone">Teléfono</Label>
                  <Input id="phone" {...form.register('phone')} />
                  {form.formState.errors.phone && (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.phone.message}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="department">Departamento</Label>
                    <select
                      id="department"
                      {...form.register('department')}
                      className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      {COLOMBIA_DEPARTMENTS.map((dep) => (
                        <option key={dep} value={dep}>
                          {dep}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="city">Ciudad</Label>
                    <Input id="city" {...form.register('city')} />
                    {form.formState.errors.city && (
                      <p className="text-xs text-red-600">
                        {form.formState.errors.city.message}
                      </p>
                    )}
                  </div>
                </div>

                <Button type="submit" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting ? 'Guardando...' : 'Guardar cambios'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-5 bg-white">
            <CardHeader>
              <CardTitle>Vinculación empresarial</CardTitle>
              <CardDescription>
                Estado de tu organización y sedes habilitadas.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-slate-700">
              {profile.company ? (
                <>
                  <div>
                    <p className="text-xs text-slate-500">Razón social</p>
                    <p className="font-medium text-slate-900">
                      {profile.company.businessName}
                    </p>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                    <span className="text-xs text-slate-500">NIT</span>
                    <span className="font-mono text-xs tabular-nums text-slate-900">
                      {profile.company.nit}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                    <span className="text-xs text-slate-500">Estado</span>
                    <span className="font-medium text-slate-900">
                      {profile.company.status} ·{' '}
                      {profile.company.isVerified ? 'Verificada' : 'Pendiente verificación'}
                    </span>
                  </div>
                  {profile.stores.length > 0 && (
                    <div className="border-t border-slate-100 pt-3">
                      <p className="text-xs text-slate-500">Sedes comerciales</p>
                      <ul className="mt-1 space-y-1 text-xs text-slate-800">
                        {profile.stores.map((s) => (
                          <li key={s.id}>
                            {s.name} ({s.city})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {profile.serviceCenters.length > 0 && (
                    <div className="border-t border-slate-100 pt-3">
                      <p className="text-xs text-slate-500">Centros de servicio</p>
                      <ul className="mt-1 space-y-1 text-xs text-slate-800">
                        {profile.serviceCenters.map((c) => (
                          <li key={c.id}>
                            {c.name} ({c.city})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-slate-600">
                  Cuenta personal de consumidor. No requiere empresa vinculada.
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="bg-white">
          <CardHeader>
            <CardTitle>Actividad reciente de seguridad</CardTitle>
            <CardDescription>
              Eventos auditados asociados a tu cuenta en PostgreSQL.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Acción</TableHead>
                  <TableHead>Entidad</TableHead>
                  <TableHead className="text-right">Fecha</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(auditQuery.data?.items || []).map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-mono text-xs">{item.action}</TableCell>
                    <TableCell className="text-xs text-slate-600">
                      {item.entityType} #{item.entityId}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums text-slate-600">
                      {formatDateCO(item.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
                {!auditQuery.isLoading && (auditQuery.data?.items || []).length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3} className="text-center text-sm text-slate-500">
                      No hay eventos registrados todavía.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
