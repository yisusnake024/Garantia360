import * as React from 'react';
import { Link, Navigate } from 'react-router-dom';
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

function mapFirebaseAuthError(error: unknown): string {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/popup-closed-by-user':
        return 'Cerraste la ventana de Google antes de completar el ingreso.';
      case 'auth/popup-blocked':
        return 'El navegador bloqueó la ventana emergente. Habilita las ventanas emergentes para continuar.';
      case 'auth/cancelled-popup-request':
        return 'Se canceló la solicitud anterior. Intenta nuevamente.';
      case 'auth/network-request-failed':
        return 'Sin conexión de red al verificar tu cuenta.';
      default:
        return 'No fue posible iniciar sesión con Google. Intenta de nuevo.';
    }
  }
  return 'Ocurrió un error inesperado al iniciar sesión.';
}

export function LoginPage() {
  const { firebaseUser, session, isLoading, signInWithGoogle } = useAuth();
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  if (!isLoading && firebaseUser && session) {
    if (session.needsOnboarding) {
      return <Navigate to="/completar-perfil" replace />;
    }
    if (session.profile) {
      return <Navigate to="/app" replace />;
    }
  }

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <PublicNavbar />
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <Card className="w-full max-w-md bg-white">
          <CardHeader>
            <CardTitle>Iniciar sesión en GARANTÍA360</CardTitle>
            <CardDescription>
              Accede con tu cuenta de Google para gestionar tus productos, garantías y
              procesos posventa.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {errorMsg}
              </div>
            )}

            <Button
              type="button"
              size="lg"
              className="w-full"
              disabled={submitting || isLoading}
              onClick={handleGoogleSignIn}
            >
              {submitting ? 'Verificando acceso...' : 'Continuar con Google'}
            </Button>

            <div className="border-t border-slate-200 pt-4 text-xs text-slate-600 space-y-2">
              <p>
                ¿Primera vez en GARANTÍA360?{' '}
                <Link
                  to="/registro"
                  className="font-medium text-blue-700 hover:underline"
                >
                  Selecciona tu tipo de cuenta aquí
                </Link>
                .
              </p>
              <p className="text-slate-500">
                Autenticación cifrada mediante Firebase Auth. Tus documentos permanecen
                privados bajo la Ley 1581 de 2012.
              </p>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
