import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import {
  companies,
  consumerAuthorizations,
  maintenances,
  notifications,
  productCategories,
  productDocuments,
  productHistoryEvents,
  products,
  repairs,
  serviceCenters,
  serviceRequests,
  stores,
  users,
  warranties,
} from '../../../src/db/schema.ts';
import type { AuthenticatedPrincipal } from '../../middlewares/authenticate.ts';
import { classifyMaintenanceDueState } from '../maintenances/maintenances.rules.ts';
import {
  calculateRemainingDays,
  computeWarrantyLifecycleStatus,
} from '../warranties/warranties.rules.ts';
import {
  computeAverageRepairDays,
  computeWarrantyCoverageRate,
  summarizeCountsByKey,
} from './analytics.rules.ts';

export async function getDashboardAnalyticsForPrincipal(
  principal: AuthenticatedPrincipal
) {
  const now = new Date();

  if (principal.roleCode === 'CONSUMIDOR') {
    const [myProducts, myWarranties, myMaintenances, myRequests, [{ unreadCount }], recentEvents] =
      await Promise.all([
        db
          .select({
            id: products.id,
            name: products.name,
            brand: products.brand,
            purchasePriceCop: products.purchasePriceCop,
            status: products.status,
          })
          .from(products)
          .where(eq(products.ownerId, principal.userId)),
        db
          .select({
            id: warranties.id,
            productId: warranties.productId,
            productName: products.name,
            warrantyType: warranties.warrantyType,
            providerName: warranties.providerName,
            effectiveEndDate: warranties.effectiveEndDate,
            storedStatus: warranties.status,
          })
          .from(warranties)
          .innerJoin(products, eq(warranties.productId, products.id))
          .where(eq(products.ownerId, principal.userId)),
        db
          .select({
            id: maintenances.id,
            productId: maintenances.productId,
            productName: products.name,
            title: maintenances.title,
            nextDueDate: maintenances.nextDueDate,
            status: maintenances.status,
          })
          .from(maintenances)
          .innerJoin(products, eq(maintenances.productId, products.id))
          .where(eq(products.ownerId, principal.userId)),
        db
          .select({
            id: serviceRequests.id,
            ticketCode: serviceRequests.ticketCode,
            productId: serviceRequests.productId,
            productName: products.name,
            issueTitle: serviceRequests.issueTitle,
            status: serviceRequests.status,
            requestedAt: serviceRequests.requestedAt,
          })
          .from(serviceRequests)
          .innerJoin(products, eq(serviceRequests.productId, products.id))
          .where(eq(products.ownerId, principal.userId))
          .orderBy(desc(serviceRequests.requestedAt)),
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
            id: productHistoryEvents.id,
            productId: productHistoryEvents.productId,
            productName: products.name,
            eventType: productHistoryEvents.eventType,
            title: productHistoryEvents.title,
            summary: productHistoryEvents.summary,
            occurredAt: productHistoryEvents.occurredAt,
          })
          .from(productHistoryEvents)
          .innerJoin(products, eq(productHistoryEvents.productId, products.id))
          .where(eq(products.ownerId, principal.userId))
          .orderBy(desc(productHistoryEvents.occurredAt))
          .limit(8),
      ]);

    const warrantyItems = myWarranties.map((w) => ({
      ...w,
      status: computeWarrantyLifecycleStatus({
        storedStatus: w.storedStatus,
        effectiveEndDate: w.effectiveEndDate,
        referenceDate: now,
      }),
      remainingDays: calculateRemainingDays(w.effectiveEndDate, now),
    }));

    const coveredProductIds = new Set(
      warrantyItems
        .filter((w) =>
          ['VIGENTE', 'POR_VENCER', 'SUSPENDIDA_EN_REPARACION'].includes(w.status)
        )
        .map((w) => w.productId)
    );

    const expiringWarranties = warrantyItems
      .filter((w) => w.status === 'POR_VENCER')
      .sort((a, b) => a.remainingDays - b.remainingDays)
      .slice(0, 6);

    const upcomingMaintenances = myMaintenances
      .map((m) => ({
        ...m,
        ...classifyMaintenanceDueState({
          status: m.status,
          nextDueDate: m.nextDueDate,
          referenceDate: now,
        }),
      }))
      .filter((m) => m.dueState === 'PROXIMO' || m.dueState === 'VENCIDO')
      .slice(0, 6);

    const openRequests = myRequests
      .filter((r) => !['CERRADA', 'RECHAZADA', 'CANCELADA'].includes(r.status))
      .slice(0, 6);

    return {
      roleCode: 'CONSUMIDOR' as const,
      kpis: {
        totalProducts: myProducts.length,
        totalInsuredValueCop: myProducts.reduce(
          (sum, p) => sum + p.purchasePriceCop,
          0
        ),
        activeWarrantiesCount: warrantyItems.filter(
          (w) =>
            w.status === 'VIGENTE' ||
            w.status === 'POR_VENCER' ||
            w.status === 'SUSPENDIDA_EN_REPARACION'
        ).length,
        expiringWarrantiesCount: expiringWarranties.length,
        warrantyCoverageRatePct: computeWarrantyCoverageRate({
          productsWithActiveWarranty: coveredProductIds.size,
          totalProducts: myProducts.length,
        }),
        upcomingMaintenancesCount: upcomingMaintenances.length,
        openServiceRequestsCount: openRequests.length,
        unreadNotificationsCount: unreadCount,
      },
      expiringWarranties,
      upcomingMaintenances,
      openRequests,
      recentEvents,
    };
  }

  if (principal.roleCode === 'COMERCIO') {
    if (!principal.companyId) {
      return {
        roleCode: 'COMERCIO' as const,
        kpis: {
          authorizedConsumersCount: 0,
          storesCount: 0,
          soldProductsCount: 0,
          totalSalesCop: 0,
          activeWarrantiesCount: 0,
          openServiceRequestsCount: 0,
        },
        requestsByStatus: {},
        topCategories: [],
        recentProducts: [],
      };
    }

    const [activeAuthRows, storeRows, soldRows] = await Promise.all([
      db
        .select({ consumerId: consumerAuthorizations.consumerId })
        .from(consumerAuthorizations)
        .where(
          and(
            eq(consumerAuthorizations.companyId, principal.companyId),
            eq(consumerAuthorizations.status, 'ACTIVA')
          )
        ),
      db
        .select({ id: stores.id, name: stores.name, city: stores.city })
        .from(stores)
        .where(
          and(eq(stores.companyId, principal.companyId), eq(stores.isActive, true))
        ),
      db
        .select({
          id: products.id,
          ownerId: products.ownerId,
          name: products.name,
          brand: products.brand,
          purchasePriceCop: products.purchasePriceCop,
          purchaseDate: products.purchaseDate,
          categoryName: productCategories.name,
        })
        .from(products)
        .innerJoin(productCategories, eq(products.categoryId, productCategories.id))
        .where(eq(products.sellerCompanyId, principal.companyId))
        .orderBy(desc(products.createdAt)),
    ]);

    const authorizedConsumerIds = new Set(activeAuthRows.map((a) => a.consumerId));
    const authorizedProducts = soldRows.filter((p) =>
      authorizedConsumerIds.has(p.ownerId)
    );
    const productIds = authorizedProducts.map((p) => p.id);

    const [warrantyRows, srRows] =
      productIds.length > 0
        ? await Promise.all([
            db
              .select({
                id: warranties.id,
                storedStatus: warranties.status,
                effectiveEndDate: warranties.effectiveEndDate,
              })
              .from(warranties)
              .where(inArray(warranties.productId, productIds)),
            db
              .select({
                id: serviceRequests.id,
                status: serviceRequests.status,
              })
              .from(serviceRequests)
              .where(inArray(serviceRequests.productId, productIds)),
          ])
        : [[], []];

    const activeWarrantiesCount = warrantyRows.filter((w) => {
      const s = computeWarrantyLifecycleStatus({
        storedStatus: w.storedStatus,
        effectiveEndDate: w.effectiveEndDate,
        referenceDate: now,
      });
      return ['VIGENTE', 'POR_VENCER', 'SUSPENDIDA_EN_REPARACION'].includes(s);
    }).length;

    const categoryMap = new Map<string, number>();
    for (const p of authorizedProducts) {
      categoryMap.set(p.categoryName, (categoryMap.get(p.categoryName) ?? 0) + 1);
    }

    return {
      roleCode: 'COMERCIO' as const,
      kpis: {
        authorizedConsumersCount: authorizedConsumerIds.size,
        storesCount: storeRows.length,
        soldProductsCount: authorizedProducts.length,
        totalSalesCop: authorizedProducts.reduce(
          (sum, p) => sum + p.purchasePriceCop,
          0
        ),
        activeWarrantiesCount,
        openServiceRequestsCount: srRows.filter(
          (r) => !['CERRADA', 'RECHAZADA', 'CANCELADA'].includes(r.status)
        ).length,
      },
      requestsByStatus: summarizeCountsByKey(srRows.map((r) => r.status)),
      topCategories: Array.from(categoryMap.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5),
      recentProducts: authorizedProducts.slice(0, 6),
    };
  }

  if (principal.roleCode === 'CENTRO_SERVICIO') {
    if (!principal.companyId) {
      return {
        roleCode: 'CENTRO_SERVICIO' as const,
        kpis: {
          assignedRequestsCount: 0,
          inRepairCount: 0,
          completedRepairsCount: 0,
          averageTurnaroundDays: 0,
          totalBilledCop: 0,
          warrantyCoveredCount: 0,
        },
        requestsByStatus: {},
        priorityQueue: [],
      };
    }

    const [srRows, centerRows] = await Promise.all([
      db
        .select({
          id: serviceRequests.id,
          ticketCode: serviceRequests.ticketCode,
          issueTitle: serviceRequests.issueTitle,
          priority: serviceRequests.priority,
          status: serviceRequests.status,
          requestedAt: serviceRequests.requestedAt,
          productName: products.name,
          productBrand: products.brand,
        })
        .from(serviceRequests)
        .innerJoin(products, eq(serviceRequests.productId, products.id))
        .where(eq(serviceRequests.assignedCompanyId, principal.companyId))
        .orderBy(desc(serviceRequests.requestedAt)),
      db
        .select({ id: serviceCenters.id })
        .from(serviceCenters)
        .where(eq(serviceCenters.companyId, principal.companyId)),
    ]);

    const centerIds = centerRows.map((c) => c.id);
    const repairRows =
      centerIds.length > 0
        ? await db
            .select({
              id: repairs.id,
              startedAt: repairs.startedAt,
              completedAt: repairs.completedAt,
              isCoveredByWarranty: repairs.isCoveredByWarranty,
              totalCostCop: repairs.totalCostCop,
            })
            .from(repairs)
            .where(inArray(repairs.serviceCenterId, centerIds))
        : [];

    const completedRepairs = repairRows.filter((r) => r.completedAt !== null);

    return {
      roleCode: 'CENTRO_SERVICIO' as const,
      kpis: {
        assignedRequestsCount: srRows.length,
        inRepairCount: srRows.filter((r) =>
          ['EN_REVISION', 'DIAGNOSTICADA', 'EN_REPARACION'].includes(r.status)
        ).length,
        completedRepairsCount: completedRepairs.length,
        averageTurnaroundDays: computeAverageRepairDays(repairRows),
        totalBilledCop: completedRepairs.reduce(
          (sum, r) => sum + r.totalCostCop,
          0
        ),
        warrantyCoveredCount: completedRepairs.filter(
          (r) => r.isCoveredByWarranty
        ).length,
      },
      requestsByStatus: summarizeCountsByKey(srRows.map((r) => r.status)),
      priorityQueue: srRows
        .filter((r) => !['CERRADA', 'RECHAZADA', 'CANCELADA'].includes(r.status))
        .slice(0, 8),
    };
  }

  // ADMIN platform overview
  const [
    [{ usersCount }],
    [{ pendingCompaniesCount }],
    [{ activeCompaniesCount }],
    [{ productsCount }],
    [{ warrantiesCount }],
    [{ openRequestsCount }],
    [{ documentsCount }],
  ] = await Promise.all([
    db.select({ usersCount: sql<number>`count(*)::int` }).from(users),
    db
      .select({ pendingCompaniesCount: sql<number>`count(*)::int` })
      .from(companies)
      .where(eq(companies.status, 'PENDIENTE')),
    db
      .select({ activeCompaniesCount: sql<number>`count(*)::int` })
      .from(companies)
      .where(eq(companies.status, 'ACTIVA')),
    db.select({ productsCount: sql<number>`count(*)::int` }).from(products),
    db.select({ warrantiesCount: sql<number>`count(*)::int` }).from(warranties),
    db
      .select({ openRequestsCount: sql<number>`count(*)::int` })
      .from(serviceRequests)
      .where(
        inArray(serviceRequests.status, [
          'RADICADA',
          'EN_REVISION',
          'DIAGNOSTICADA',
          'EN_REPARACION',
          'LISTA_PARA_ENTREGA',
        ])
      ),
    db
      .select({ documentsCount: sql<number>`count(*)::int` })
      .from(productDocuments),
  ]);

  return {
    roleCode: 'ADMIN' as const,
    kpis: {
      usersCount,
      pendingCompaniesCount,
      activeCompaniesCount,
      productsCount,
      warrantiesCount,
      openRequestsCount,
      documentsCount,
    },
  };
}
