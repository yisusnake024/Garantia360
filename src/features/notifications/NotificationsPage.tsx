import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CheckCheck } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell.tsx';
import { Button } from '../../components/ui/button.tsx';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../../components/ui/card.tsx';
import { Skeleton } from '../../components/ui/skeleton.tsx';
import { apiRequest } from '../../lib/api-client.ts';
import { formatDateCO } from '../../lib/utils.ts';

interface NotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  productId: number | null;
  serviceRequestId: number | null;
  productName: string | null;
  ticketCode: string | null;
  createdAt: string;
}

interface NotificationsResponse {
  items: NotificationItem[];
  total: number;
  unreadCount: number;
  page: number;
  pageSize: number;
}

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = React.useState(false);

  const query = useQuery({
    queryKey: ['notifications', 'list', unreadOnly],
    queryFn: () =>
      apiRequest<NotificationsResponse>(
        `/notifications?page=1&pageSize=30&unreadOnly=${unreadOnly}`
      ),
  });

  const markOneMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => apiRequest('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const unreadCount = query.data?.unreadCount ?? 0;

  return (
    <AppShell
      breadcrumb="GARANTÍA360 / Notificaciones"
      actions={
        unreadCount > 0 ? (
          <Button
            size="sm"
            variant="outline"
            disabled={markAllMutation.isPending}
            onClick={() => markAllMutation.mutate()}
          >
            <CheckCheck className="h-4 w-4" />
            <span>Marcar todas como leídas</span>
          </Button>
        ) : undefined
      }
    >
      <div className="max-w-4xl space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Centro de notificaciones y alertas
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Avisos sobre garantías extendidas, mantenimientos programados y cambios en
              solicitudes de servicio técnico.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
            <button
              type="button"
              onClick={() => setUnreadOnly(false)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                !unreadOnly
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todas
            </button>
            <button
              type="button"
              onClick={() => setUnreadOnly(true)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer tabular-nums ${
                unreadOnly
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              No leídas ({unreadCount})
            </button>
          </div>
        </div>

        <Card className="bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Historial de avisos</CardTitle>
          </CardHeader>
          <CardContent>
            {query.isLoading ? (
              <div className="space-y-3 py-4">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-14 w-full" />
                ))}
              </div>
            ) : query.isError ? (
              <div className="py-8 text-center text-sm text-red-700">
                No fue posible cargar tus notificaciones.
              </div>
            ) : (query.data?.items || []).length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                {unreadOnly
                  ? 'No tienes notificaciones pendientes por leer.'
                  : 'Aún no hay notificaciones registradas en tu cuenta.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {(query.data?.items || []).map((n) => (
                  <div
                    key={n.id}
                    className={`flex flex-col gap-2 py-4 sm:flex-row sm:items-start sm:justify-between ${
                      n.isRead ? 'opacity-75' : ''
                    }`}
                  >
                    <div className="space-y-1">
                      <p className="text-xs text-slate-500 tabular-nums">
                        {n.type.replace(/_/g, ' ')} · {formatDateCO(n.createdAt)}
                        {!n.isRead ? ' · Nueva' : ''}
                      </p>
                      <p className="text-sm font-semibold text-slate-900">
                        {n.title}
                      </p>
                      <p className="text-sm text-slate-600">{n.message}</p>
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                        {n.serviceRequestId && (
                          <Link
                            to={`/app/solicitudes/${n.serviceRequestId}`}
                            className="font-medium text-blue-700 hover:underline"
                          >
                            Ver solicitud {n.ticketCode || `#${n.serviceRequestId}`}
                          </Link>
                        )}
                        {n.productId && (
                          <Link
                            to={`/app/productos/${n.productId}`}
                            className="font-medium text-blue-700 hover:underline"
                          >
                            Ver producto {n.productName || `#${n.productId}`}
                          </Link>
                        )}
                      </div>
                    </div>

                    {!n.isRead && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="shrink-0"
                        disabled={markOneMutation.isPending}
                        onClick={() => markOneMutation.mutate(n.id)}
                      >
                        Marcar leída
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
