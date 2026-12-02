import * as React from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { FirebaseError } from 'firebase/app';
import { PublicNavbar } from '../../components/layout/PublicNavbar.tsx';
import { Button } from '../../components/ui/button.tsx';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../components/ui/card.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { ONBOARDING_ROLE_CODES } from '../../../shared/schemas/auth.ts';
import { cn } from '../../lib/utils.ts';

type OnboardingRole = (typeof ONBOARDING_ROLE_CODES)[number];

const ROLE_OPTIONS: Array<{
  code: OnboardingRole;
  title: string;
  summary: string;
  detail: string;
}> = [
  {
    code: 'CONSUMIDOR',
    title: 'Consumidor',
    summary: 'Personas naturales o compradores finales',
    detail:
      'Registra productos, almacena facturas privadas, consulta vigencias de garantía y radica solicitudes técnicas.',
  },
  {
    code: 'COMERCIO',
    title: 'Comercio / Retail',
    summary: 'Tiendas, distribuidores y marcas vendedoras',
    detail:
      'Administra tus sedes por NIT, registra ventas asociadas a consumidores autorizados y gestiona posventa.',
  },
  {
    code: 'CENTRO_SERVICIO',
    title: 'Centro de Servicio Técnico',
    summary: 'Talleres autorizados e independientes',
    detail:
      'Recibe solicitudes asignadas, registra diagnósticos, repara equipos y adjunta evidencias técnicas.',
  },
];

export function RegisterPage() {
  const navigate = useNavigate();
  const { firebaseUser, session, isLoading, signInWithGoogle } = useAuth();
  const [selectedRole, setSelectedRole] = React.useState<OnboardingRole>('CONSUMIDOR');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  if (!isLoading && firebaseUser && session) {
    if (session.needsOnboarding) {
      return (
        <Navigate
          to="/completar-perfil"
          state={{ preselectedRole: selectedRole }}
          replace
        />
      );
    }
    if (session.profile) {
      return <Navigate to="/app" replace />;
    }
  }

  const handleContinue = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
      navigate('/completar-perfil', {
        state: { preselectedRole: selectedRole },
        replace: true,
      });
    } catch (err) {
      if (err instanceof FirebaseError && err.code === 'auth/popup-closed-by-user') {
        setErrorMsg('Cerraste la ventana de Google antes de completar el registro.');
      } else {
        setErrorMsg('No fue posible conectar con Google. Verifica ventanas emergentes.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <PublicNavbar />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            Crea tu cuenta en GARANTÍA360
          </h1>
          <p className="mt-2 text-base text-slate-600">
            Elige el perfil con el que operarás en la plataforma y autentícate con Google
            para completar tus datos en Colombia.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
          {ROLE_OPTIONS.map((role) => {
            const active = selectedRole === role.code;
            return (
              <button
                key={role.code}
                type="button"
                onClick={() => setSelectedRole(role.code)}
                className={cn(
                  'rounded-xl border p-5 text-left transition-colors cursor-pointer bg-white',
                  active
                    ? 'border-blue-700 ring-2 ring-blue-700/20'
                    : 'border-slate-200 hover:border-slate-300'
                )}
              >
                <p className="text-xs font-medium text-blue-700">{role.summary}</p>
                <p className="mt-1 font-display text-lg font-semibold text-slate-900">
                  {role.title}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {role.detail}
                </p>
              </button>
            );
          })}
        </div>

        <Card className="mt-8 bg-white">
          <CardHeader>
            <CardTitle className="text-base">
              Perfil seleccionado:{' '}
              {ROLE_OPTIONS.find((item) => item.code === selectedRole)?.title}
            </CardTitle>
            <CardDescription>
              A continuación validarás tu correo con Google y registrarás tu documento de
              identidad o NIT.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {errorMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4">
              <Button
                type="button"
                size="lg"
                disabled={submitting || isLoading}
                onClick={handleContinue}
              >
                {submitting ? 'Conectando...' : 'Continuar con Google'}
              </Button>
              <Link to="/login" className="text-sm font-medium text-slate-600 hover:text-slate-900">
                Ya tengo una cuenta
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
