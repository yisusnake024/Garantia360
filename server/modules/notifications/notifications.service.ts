import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import { notifications, products, serviceRequests } from '../../../src/db/schema.ts';
import type { NotificationsQuery } from '../../../shared/schemas/notifications.ts';
import type { AuthenticatedPrincipal } from '../../middlewares/authenticate.ts';
import { AppError } from '../../middlewares/error-handler.ts';

export async function listNotificationsForPrincipal(
  principal: AuthenticatedPrincipal,
  query: NotificationsQuery
) {
  const conditions = [eq(notifications.userId, principal.userId)];
  if (query.unreadOnly) {
    conditions.push(eq(notifications.isRead, false));
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.pageSize;

  const [[{ total }], [{ unreadCount }], items] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(notifications)
      .where(whereClause),
    db
      .select({ unreadCount: sql<number>`count(*)::int` })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, principal.userId),
          eq(notifications.isRead, false)
        )
      ),
    db
      .select({
        id: notifications.id,
        type: notifications.type,
        channel: notifications.channel,
        title: notifications.title,
        message: notifications.message,
        isRead: notifications.isRead,
        readAt: notifications.readAt,
        productId: notifications.productId,
        serviceRequestId: notifications.serviceRequestId,
        productName: products.name,
        ticketCode: serviceRequests.ticketCode,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .leftJoin(products, eq(notifications.productId, products.id))
      .leftJoin(
        serviceRequests,
        eq(notifications.serviceRequestId, serviceRequests.id)
      )
      .where(whereClause)
      .orderBy(desc(notifications.createdAt))
      .limit(query.pageSize)
      .offset(offset),
  ]);

  return {
    items,
    total,
    unreadCount,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function markNotificationAsRead(
  principal: AuthenticatedPrincipal,
  notificationId: number
) {
  const [existing] = await db
    .select()
    .from(notifications)
    .where(eq(notifications.id, notificationId))
    .limit(1);

  if (!existing || existing.userId !== principal.userId) {
    throw new AppError(
      404,
      'NOTIFICATION_NOT_FOUND',
      'La notificación no existe o no pertenece a tu cuenta.'
    );
  }

  if (existing.isRead) {
    return existing;
  }

  const [updated] = await db
    .update(notifications)
    .set({ isRead: true, readAt: new Date() })
    .where(eq(notifications.id, notificationId))
    .returning();

  return updated;
}

export async function markAllNotificationsAsRead(
  principal: AuthenticatedPrincipal
) {
  await db
    .update(notifications)
    .set({ isRead: true, readAt: new Date() })
    .where(
      and(
        eq(notifications.userId, principal.userId),
        eq(notifications.isRead, false)
      )
    );

  return { ok: true };
}
