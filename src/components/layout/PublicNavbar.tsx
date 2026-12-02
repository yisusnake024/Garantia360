import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.tsx';
import { Button } from '../ui/button.tsx';

export function PublicNavbar() {
  const { firebaseUser, session } = useAuth();
  const isAuthenticated = Boolean(firebaseUser);
  const ctaTarget = session?.needsOnboarding
    ? '/completar-perfil'
    : isAuthenticated
      ? '/app'
      : '/login';
  const ctaLabel = session?.needsOnboarding
    ? 'Completar registro'
    : isAuthenticated
      ? 'Ir al panel'
      : 'Iniciar sesión';

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          GARANTÍA360
        </Link>

        <nav
          aria-label="Navegación principal"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
        >
          <a
            href="/#flujo"
            className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Cómo funciona
          </a>
          <a
            href="/#roles"
            className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Para quién es
          </a>
          <a
            href="/#categorias"
            className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Categorías
          </a>
          <a
            href="/#normativa"
            className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Marco legal
          </a>
        </nav>

        <div className="flex items-center shrink-0">
          <Link to={ctaTarget}>
            <Button size="sm" className="whitespace-nowrap shrink-0">
              {ctaLabel}
            </Button>
          </Link>
        </div>
      </div>
    </header>
  );
}
