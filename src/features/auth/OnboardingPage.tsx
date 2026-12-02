import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useLocation, useNavigate } from 'react-router-dom';
import { PublicNavbar } from '../../components/layout/PublicNavbar.tsx';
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
import { useAuth } from '../../context/AuthContext.tsx';
import { ApiError, apiRequest } from '../../lib/api-client.ts';
import {
  ONBOARDING_ROLE_CODES,
  type OnboardingInput,
  onboardingSchema,
} from '../../../shared/schemas/auth.ts';
import {
  COLOMBIA_DEPARTMENTS,
  DOCUMENT_ID_TYPES,
} from '../../../shared/types/domain.ts';

export function OnboardingPage() {
  const { session, refreshSession, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const preselectedRole = (location.state as { preselectedRole?: OnboardingInput['roleCode'] } | null)
    ?.preselectedRole;

  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [claimingAdmin, setClaimingAdmin] = React.useState(false);

  const form = useForm<OnboardingInput>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      roleCode: preselectedRole || 'CONSUMIDOR',
      fullName: session?.displayName || '',
      documentType: 'CC',
      documentNumber: '',
      phone: '',
      department: 'Bogotá D.C.',
      city: 'Bogotá',
      acceptedDataPolicy: true,
    },
  });

  const watchedRole = form.watch('roleCode');
  const isB2B = watchedRole === 'COMERCIO' || watchedRole === 'CENTRO_SERVICIO';

  const onSubmit = async (values: OnboardingInput) => {
    setSubmitError(null);
    const payload: OnboardingInput = {
      ...values,
      company: isB2B ? values.company : undefined,
    };

    try {
      await apiRequest('/auth/onboarding', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await refreshSession();
      navigate('/app', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.message);
      } else {
        setSubmitError('No fue posible guardar tu registro. Verifica los datos.');
      }
    }
  };

  const handleClaimInitialAdmin = async () => {
    setSubmitError(null);
    setClaimingAdmin(true);
    try {
      await apiRequest('/auth/claim-admin', { method: 'POST' });
      await refreshSession();
      navigate('/app', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.message);
      } else {
        setSubmitError('No fue posible inicializar el rol de administrador.');
      }
    } finally {
      setClaimingAdmin(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <PublicNavbar />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Completa tu registro en GARANTÍA360
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Cuenta autenticada: <span className="font-medium">{session?.email}</span>
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void signOut()}>
            Cambiar cuenta
          </Button>
        </div>

        {session?.canClaimInitialAdmin && (
          <Card className="mt-6 border-blue-200 bg-blue-50/40">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Configuración inicial de plataforma
              </CardTitle>
              <CardDescription>
                Aún no existe un administrador del sistema. Si eres el operador de
                GARANTÍA360, puedes activar esta cuenta como administrador inicial.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={claimingAdmin}
                onClick={handleClaimInitialAdmin}
              >
                {claimingAdmin
                  ? 'Activando administrador...'
                  : 'Activar como Administrador del Sistema'}
              </Button>
            </CardContent>
          </Card>
        )}

        <form onSubmit={form.handleSubmit(onSubmit)} className="mt-6 space-y-6">
          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {submitError}
            </div>
          )}

          <Card className="bg-white">
            <CardHeader>
              <CardTitle>Tipo de cuenta y datos personales</CardTitle>
              <CardDescription>
                Información necesaria para validar identidad y asociar tus garantías en
                Colombia.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2 space-y-2">
                <Label htmlFor="roleCode">Rol en la plataforma</Label>
                <select
                  id="roleCode"
                  {...form.register('roleCode')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  {ONBOARDING_ROLE_CODES.map((code) => (
                    <option key={code} value={code}>
                      {code === 'CONSUMIDOR'
                        ? 'Consumidor'
                        : code === 'COMERCIO'
                          ? 'Comercio / Establecimiento vendedor'
                          : 'Centro de Servicio Técnico'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 space-y-2">
                <Label htmlFor="fullName">Nombre completo</Label>
                <Input id="fullName" {...form.register('fullName')} />
                {form.formState.errors.fullName && (
                  <p className="text-xs text-red-600">
                    {form.formState.errors.fullName.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="documentType">Tipo de documento</Label>
                <select
                  id="documentType"
                  {...form.register('documentType')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  {DOCUMENT_ID_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="documentNumber">Número de documento</Label>
                <Input
                  id="documentNumber"
                  placeholder="Ej. 1020304050"
                  {...form.register('documentNumber')}
                />
                {form.formState.errors.documentNumber && (
                  <p className="text-xs text-red-600">
                    {form.formState.errors.documentNumber.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="phone">Teléfono de contacto</Label>
                <Input
                  id="phone"
                  placeholder="Ej. 3001234567"
                  {...form.register('phone')}
                />
                {form.formState.errors.phone && (
                  <p className="text-xs text-red-600">
                    {form.formState.errors.phone.message}
                  </p>
                )}
              </div>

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

              <div className="sm:col-span-2 space-y-2">
                <Label htmlFor="city">Ciudad / Municipio</Label>
                <Input id="city" placeholder="Ej. Medellín" {...form.register('city')} />
                {form.formState.errors.city && (
                  <p className="text-xs text-red-600">
                    {form.formState.errors.city.message}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {isB2B && (
            <Card className="bg-white">
              <CardHeader>
                <CardTitle>
                  {watchedRole === 'COMERCIO'
                    ? 'Datos del Comercio y Sede Principal'
                    : 'Datos del Centro de Servicio Técnico'}
                </CardTitle>
                <CardDescription>
                  Se creará tu organización aislada por NIT y tu sede operativa inicial.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="company.nit">NIT</Label>
                  <Input
                    id="company.nit"
                    placeholder="900123456-7"
                    {...form.register('company.nit')}
                  />
                  {form.formState.errors.company?.nit && (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.company.nit.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="company.tradeName">Nombre comercial</Label>
                  <Input
                    id="company.tradeName"
                    placeholder="Ej. ElectroHogar Colombia"
                    {...form.register('company.tradeName')}
                  />
                  {form.formState.errors.company?.tradeName && (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.company.tradeName.message}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2 space-y-2">
                  <Label htmlFor="company.businessName">Razón social</Label>
                  <Input
                    id="company.businessName"
                    placeholder="Ej. ElectroHogar Colombia S.A.S."
                    {...form.register('company.businessName')}
                  />
                  {form.formState.errors.company?.businessName && (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.company.businessName.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="company.companyEmail">Correo empresarial</Label>
                  <Input
                    id="company.companyEmail"
                    type="email"
                    placeholder="posventa@empresa.com.co"
                    {...form.register('company.companyEmail')}
                  />
                  {form.formState.errors.company?.companyEmail && (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.company.companyEmail.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="company.companyPhone">Teléfono empresarial</Label>
                  <Input
                    id="company.companyPhone"
                    placeholder="6015551234"
                    {...form.register('company.companyPhone')}
                  />
                  {form.formState.errors.company?.companyPhone && (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.company.companyPhone.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="company.companyDepartment">Departamento</Label>
                  <select
                    id="company.companyDepartment"
                    {...form.register('company.companyDepartment')}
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
                  <Label htmlFor="company.companyCity">Ciudad</Label>
                  <Input
                    id="company.companyCity"
                    placeholder="Ej. Bogotá"
                    {...form.register('company.companyCity')}
                  />
                  {form.formState.errors.company?.companyCity && (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.company.companyCity.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="company.companyAddress">Dirección física</Label>
                  <Input
                    id="company.companyAddress"
                    placeholder="Calle 100 # 15-20"
                    {...form.register('company.companyAddress')}
                  />
                  {form.formState.errors.company?.companyAddress && (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.company.companyAddress.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="company.branchName">Nombre de sede / taller</Label>
                  <Input
                    id="company.branchName"
                    placeholder="Sede Principal Norte"
                    {...form.register('company.branchName')}
                  />
                  {form.formState.errors.company?.branchName && (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.company.branchName.message}
                    </p>
                  )}
                </div>

                {watchedRole === 'CENTRO_SERVICIO' && (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="company.supportedBrands">
                        Marcas atendidas (separadas por coma)
                      </Label>
                      <Input
                        id="company.supportedBrands"
                        placeholder="Samsung, LG, Haceb, Whirlpool"
                        {...form.register('company.supportedBrands')}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="company.serviceHours">Horario de atención</Label>
                      <Input
                        id="company.serviceHours"
                        placeholder="Lun-Vie 8:00 a.m. - 5:30 p.m."
                        {...form.register('company.serviceHours')}
                      />
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}

          <Card className="bg-white">
            <CardContent className="pt-6 space-y-4">
              <label className="flex items-start gap-3 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  {...form.register('acceptedDataPolicy')}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span>
                  Autorizo el tratamiento de mis datos personales y documentos privados
                  conforme a la Ley 1581 de 2012 únicamente para la gestión de garantías y
                  servicios técnicos solicitados.
                </span>
              </label>
              {form.formState.errors.acceptedDataPolicy && (
                <p className="text-xs text-red-600">
                  {form.formState.errors.acceptedDataPolicy.message}
                </p>
              )}

              <Button
                type="submit"
                size="lg"
                disabled={form.formState.isSubmitting}
              >
                {form.formState.isSubmitting
                  ? 'Guardando registro...'
                  : 'Finalizar registro y entrar'}
              </Button>
            </CardContent>
          </Card>
        </form>
      </main>
    </div>
  );
}
