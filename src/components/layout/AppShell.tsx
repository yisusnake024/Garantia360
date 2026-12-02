import * as React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  Building2,
  CalendarCheck2,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Shield,
  ShieldCheck,
  UserCircle,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest } from '../../lib/api-client.ts';
import { cn } from '../../lib/utils.ts';
import { Button } from '../ui/button.tsx';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
}

const DEFAULT_NAV_ITEMS: NavItem[] = [
  { label: 'Resumen', to: '/app', icon: LayoutDashboard },
  { label: 'Productos', to: '/app/productos', icon: Package },
  { label: 'Garantías', to: '/app/garantias', icon: ShieldCheck },
  { label: 'Mantenimientos', to: '/app/mantenimientos', icon: CalendarCheck2 },
  { label: 'Documentos', to: '/app/documentos', icon: FileText },
  { label: 'Servicio técnico', to: '/app/solicitudes', icon: Wrench },
  { label: 'Notificaciones', to: '/app/notificaciones', icon: Bell },
  { label: 'Empresas y permisos', to: '/app/autorizaciones', icon: Building2 },
  { label: 'Mi perfil', to: '/app/perfil', icon: UserCircle },
];

interface AppShellProps {
  breadcrumb: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({ breadcrumb, actions, children }: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { session, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const profile = session?.profile;

  const unreadQuery = useQuery({
    queryKey: ['notifications', 'unread-badge'],
    queryFn: () =>
      apiRequest<{ unreadCount: number }>(
        '/notifications?page=1&pageSize=1&unreadOnly=true'
      ),
    enabled: Boolean(profile),
    refetchInterval: 60_000,
  });
  const unreadCount = unreadQuery.data?.unreadCount ?? 0;
  const navItems = React.useMemo(
    () =>
      profile?.roleCode === 'ADMIN'
        ? [
            ...DEFAULT_NAV_ITEMS,
            { label: 'Administración', to: '/app/admin', icon: Shield },
          ]
        : DEFAULT_NAV_ITEMS,
    [profile?.roleCode]
  );

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white">
        <div className="flex h-16 items-center border-b border-slate-200 px-6">
          <Link
            to="/"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap"
          >
            GARANTÍA360
          </Link>
        </div>
        <nav aria-label="Menú lateral" className="flex-1 space-y-1 px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.to === '/app'
                ? location.pathname === '/app'
                : location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap',
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                )}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.to === '/app/notificaciones' && unreadCount > 0 && (
                  <span className="font-mono text-xs font-semibold tabular-nums text-blue-700">
                    {unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-slate-200 p-4 space-y-3">
          <div className="text-xs text-slate-600">
            <p className="font-medium text-slate-900 truncate">
              {profile?.fullName || session?.email || 'Usuario'}
            </p>
            <p className="mt-0.5 text-slate-500">
              {profile?.roleName || 'Sin perfil'}
              {profile?.company ? ` · ${profile.company.tradeName}` : ''}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full justify-start"
            onClick={() => void handleSignOut()}
          >
            <LogOut className="h-4 w-4" />
            <span>Cerrar sesión</span>
          </Button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-white border-r border-slate-200">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
              <span className="font-display text-lg font-bold tracking-tight text-slate-900">
                GARANTÍA360
              </span>
              <button
                type="button"
                aria-label="Cerrar menú"
                onClick={() => setMobileOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 px-3 py-4">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.to === '/app'
                    ? location.pathname === '/app'
                    : location.pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                      active
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    )}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.to === '/app/notificaciones' && unreadCount > 0 && (
                      <span className="font-mono text-xs font-semibold tabular-nums text-blue-700">
                        {unreadCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-slate-200 p-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full justify-start"
                onClick={() => void handleSignOut()}
              >
                <LogOut className="h-4 w-4" />
                <span>Cerrar sesión</span>
              </Button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Abrir menú lateral"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-medium text-slate-700 truncate">
              {breadcrumb}
            </span>
          </div>
          {actions && <div className="flex items-center gap-3 shrink-0">{actions}</div>}
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
