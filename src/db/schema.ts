import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ============================================================================
// Enums (PostgreSQL Native Enums)
// ============================================================================

export const roleCodeEnum = pgEnum('role_code', [
  'CONSUMIDOR',
  'COMERCIO',
  'CENTRO_SERVICIO',
  'ADMIN',
]);

export const documentIdTypeEnum = pgEnum('document_id_type', [
  'CC',
  'CE',
  'NIT',
  'PASAPORTE',
]);

export const companyTypeEnum = pgEnum('company_type', [
  'COMERCIO',
  'CENTRO_SERVICIO',
  'MIXTA',
]);

export const companyStatusEnum = pgEnum('company_status', [
  'PENDIENTE',
  'ACTIVA',
  'SUSPENDIDA',
]);

export const productStatusEnum = pgEnum('product_status', [
  'ACTIVO',
  'EN_SERVICIO',
  'TRANSFERIDO',
  'DADO_DE_BAJA',
]);

export const authorizationScopeEnum = pgEnum('authorization_scope', [
  'REGISTRO_VENTA',
  'CONSULTA_GARANTIA',
  'ATENCION_TECNICA',
  'DOCUMENTOS_PRIVADOS',
]);

export const authorizationStatusEnum = pgEnum('authorization_status', [
  'ACTIVA',
  'REVOCADA',
]);

export const productDocumentTypeEnum = pgEnum('product_document_type', [
  'FACTURA',
  'CERTIFICADO_GARANTIA',
  'MANUAL',
  'EVIDENCIA_INGRESO',
  'EVIDENCIA_REPARACION',
  'ACTA_ENTREGA',
  'OTRO',
]);

export const storageProviderEnum = pgEnum('storage_provider', [
  'GCS',
  'LOCAL_PRIVATE',
]);

export const warrantyTypeEnum = pgEnum('warranty_type', [
  'LEGAL',
  'FABRICANTE',
  'EXTENDIDA',
]);

export const warrantyStatusEnum = pgEnum('warranty_status', [
  'VIGENTE',
  'POR_VENCER',
  'SUSPENDIDA_EN_REPARACION',
  'VENCIDA',
  'ANULADA',
]);

export const maintenanceTypeEnum = pgEnum('maintenance_type', [
  'PREVENTIVO',
  'CORRECTIVO',
  'INSPECCION',
]);

export const maintenanceStatusEnum = pgEnum('maintenance_status', [
  'PROGRAMADO',
  'COMPLETADO',
  'CANCELADO',
]);

export const serviceRequestTypeEnum = pgEnum('service_request_type', [
  'GARANTIA',
  'REPARACION_PAGA',
  'DIAGNOSTICO',
]);

export const serviceRequestPriorityEnum = pgEnum('service_request_priority', [
  'BAJA',
  'MEDIA',
  'ALTA',
  'URGENTE',
]);

export const serviceRequestStatusEnum = pgEnum('service_request_status', [
  'RADICADA',
  'EN_REVISION',
  'DIAGNOSTICADA',
  'EN_REPARACION',
  'LISTA_PARA_ENTREGA',
  'CERRADA',
  'RECHAZADA',
  'CANCELADA',
]);

export const historyEventTypeEnum = pgEnum('history_event_type', [
  'REGISTRO',
  'GARANTIA_ACTIVADA',
  'GARANTIA_EXTENDIDA',
  'DOCUMENTO_ADJUNTADO',
  'MANTENIMIENTO',
  'SOLICITUD_CREADA',
  'DIAGNOSTICO',
  'REPARACION_COMPLETADA',
  'TRANSFERENCIA',
]);

export const notificationChannelEnum = pgEnum('notification_channel', [
  'IN_APP',
  'EMAIL',
]);

export const notificationTypeEnum = pgEnum('notification_type', [
  'GARANTIA_POR_VENCER',
  'GARANTIA_VENCIDA',
  'MANTENIMIENTO_PROXIMO',
  'SOLICITUD_ACTUALIZADA',
  'REPARACION_LISTA',
  'AUTORIZACION_EMPRESA',
  'SISTEMA',
]);

// ============================================================================
// Core Identity & Multi-Tenant Tables
// ============================================================================

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  code: roleCodeEnum('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const companies = pgTable(
  'companies',
  {
    id: serial('id').primaryKey(),
    nit: text('nit').notNull().unique(),
    businessName: text('business_name').notNull(),
    tradeName: text('trade_name').notNull(),
    companyType: companyTypeEnum('company_type').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    department: text('department').notNull(),
    city: text('city').notNull(),
    address: text('address').notNull(),
    website: text('website'),
    isVerified: boolean('is_verified').default(false).notNull(),
    status: companyStatusEnum('status').default('PENDIENTE').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_companies_type_status').on(table.companyType, table.status),
    index('idx_companies_city').on(table.department, table.city),
  ]
);

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(), // Firebase Auth UID
    email: text('email').notNull().unique(),
    fullName: text('full_name').notNull(),
    documentType: documentIdTypeEnum('document_type').default('CC').notNull(),
    documentNumber: text('document_number'),
    phone: text('phone'),
    department: text('department'),
    city: text('city'),
    roleId: integer('role_id')
      .references(() => roles.id, { onDelete: 'restrict' })
      .notNull(),
    companyId: integer('company_id').references(() => companies.id, {
      onDelete: 'set null',
    }),
    isActive: boolean('is_active').default(true).notNull(),
    acceptedDataPolicyAt: timestamp('accepted_data_policy_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_users_role').on(table.roleId),
    index('idx_users_company').on(table.companyId),
    index('idx_users_document').on(table.documentType, table.documentNumber),
  ]
);

export const stores = pgTable(
  'stores',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    department: text('department').notNull(),
    city: text('city').notNull(),
    address: text('address').notNull(),
    phone: text('phone'),
    email: text('email'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_stores_company_code').on(table.companyId, table.code),
    index('idx_stores_company').on(table.companyId),
    index('idx_stores_city').on(table.department, table.city),
  ]
);

export const serviceCenters = pgTable(
  'service_centers',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    department: text('department').notNull(),
    city: text('city').notNull(),
    address: text('address').notNull(),
    phone: text('phone').notNull(),
    email: text('email').notNull(),
    supportedBrands: jsonb('supported_brands').$type<string[]>().default([]).notNull(),
    serviceHours: text('service_hours'),
    isAuthorized: boolean('is_authorized').default(false).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_service_centers_company_code').on(table.companyId, table.code),
    index('idx_service_centers_company').on(table.companyId),
    index('idx_service_centers_location').on(table.department, table.city, table.isActive),
  ]
);

// ============================================================================
// Product Catalog, Assets & Privacy Authorizations
// ============================================================================

export const productCategories = pgTable('product_categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  slug: text('slug').notNull().unique(),
  description: text('description'),
  defaultWarrantyMonths: integer('default_warranty_months').default(12).notNull(),
  maintenanceIntervalDays: integer('maintenance_interval_days'),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const products = pgTable(
  'products',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    categoryId: integer('category_id')
      .references(() => productCategories.id, { onDelete: 'restrict' })
      .notNull(),
    storeId: integer('store_id').references(() => stores.id, {
      onDelete: 'set null',
    }),
    sellerCompanyId: integer('seller_company_id').references(() => companies.id, {
      onDelete: 'set null',
    }),
    registeredByUserId: integer('registered_by_user_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    name: text('name').notNull(),
    brand: text('brand').notNull(),
    model: text('model').notNull(),
    serialNumber: text('serial_number'),
    sku: text('sku'),
    invoiceNumber: text('invoice_number'),
    purchaseDate: timestamp('purchase_date', { withTimezone: true }).notNull(),
    purchasePriceCop: bigint('purchase_price_cop', { mode: 'number' }).notNull(),
    status: productStatusEnum('status').default('ACTIVO').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_products_owner').on(table.ownerId, table.status),
    index('idx_products_seller_company').on(table.sellerCompanyId, table.createdAt),
    index('idx_products_store').on(table.storeId),
    index('idx_products_category').on(table.categoryId),
    index('idx_products_serial').on(table.brand, table.serialNumber),
  ]
);

export const consumerAuthorizations = pgTable(
  'consumer_authorizations',
  {
    id: serial('id').primaryKey(),
    consumerId: integer('consumer_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id').references(() => products.id, {
      onDelete: 'cascade',
    }),
    scope: authorizationScopeEnum('scope').notNull(),
    status: authorizationStatusEnum('status').default('ACTIVA').notNull(),
    grantedAt: timestamp('granted_at', { withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_consumer_auth_lookup').on(
      table.consumerId,
      table.companyId,
      table.productId,
      table.status
    ),
    index('idx_consumer_auth_company').on(table.companyId, table.status),
  ]
);

// ============================================================================
// Warranties, Maintenances & After-Sales Operations
// ============================================================================

export const warranties = pgTable(
  'warranties',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    issuerCompanyId: integer('issuer_company_id').references(() => companies.id, {
      onDelete: 'set null',
    }),
    warrantyType: warrantyTypeEnum('warranty_type').notNull(),
    providerName: text('provider_name').notNull(),
    certificateNumber: text('certificate_number'),
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    originalEndDate: timestamp('original_end_date', { withTimezone: true }).notNull(),
    extendedDaysByRepair: integer('extended_days_by_repair').default(0).notNull(),
    effectiveEndDate: timestamp('effective_end_date', { withTimezone: true }).notNull(),
    status: warrantyStatusEnum('status').default('VIGENTE').notNull(),
    coverageTerms: text('coverage_terms').notNull(),
    exclusions: text('exclusions'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_warranties_product').on(table.productId, table.status),
    index('idx_warranties_expiry').on(table.status, table.effectiveEndDate),
    index('idx_warranties_issuer').on(table.issuerCompanyId),
  ]
);

export const maintenances = pgTable(
  'maintenances',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    recordedById: integer('recorded_by_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    serviceCenterId: integer('service_center_id').references(() => serviceCenters.id, {
      onDelete: 'set null',
    }),
    maintenanceType: maintenanceTypeEnum('maintenance_type').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    performedByName: text('performed_by_name').notNull(),
    serviceDate: timestamp('service_date', { withTimezone: true }).notNull(),
    nextDueDate: timestamp('next_due_date', { withTimezone: true }),
    costCop: bigint('cost_cop', { mode: 'number' }).default(0).notNull(),
    status: maintenanceStatusEnum('status').default('COMPLETADO').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_maintenances_product').on(table.productId, table.serviceDate),
    index('idx_maintenances_next_due').on(table.status, table.nextDueDate),
  ]
);

export const serviceRequests = pgTable(
  'service_requests',
  {
    id: serial('id').primaryKey(),
    ticketCode: text('ticket_code').notNull().unique(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'restrict' })
      .notNull(),
    warrantyId: integer('warranty_id').references(() => warranties.id, {
      onDelete: 'set null',
    }),
    requesterId: integer('requester_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    storeId: integer('store_id').references(() => stores.id, {
      onDelete: 'set null',
    }),
    serviceCenterId: integer('service_center_id').references(() => serviceCenters.id, {
      onDelete: 'set null',
    }),
    assignedCompanyId: integer('assigned_company_id').references(() => companies.id, {
      onDelete: 'set null',
    }),
    requestType: serviceRequestTypeEnum('request_type').notNull(),
    priority: serviceRequestPriorityEnum('priority').default('MEDIA').notNull(),
    status: serviceRequestStatusEnum('status').default('RADICADA').notNull(),
    issueTitle: text('issue_title').notNull(),
    issueDescription: text('issue_description').notNull(),
    requestedAt: timestamp('requested_at', { withTimezone: true }).defaultNow().notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_service_requests_product').on(table.productId, table.status),
    index('idx_service_requests_requester').on(table.requesterId, table.status),
    index('idx_service_requests_company').on(table.assignedCompanyId, table.status),
    index('idx_service_requests_center').on(table.serviceCenterId, table.status),
    index('idx_service_requests_store').on(table.storeId, table.status),
  ]
);

export const serviceRequestHistory = pgTable(
  'service_request_history',
  {
    id: serial('id').primaryKey(),
    serviceRequestId: integer('service_request_id')
      .references(() => serviceRequests.id, { onDelete: 'cascade' })
      .notNull(),
    fromStatus: serviceRequestStatusEnum('from_status'),
    toStatus: serviceRequestStatusEnum('to_status').notNull(),
    changedById: integer('changed_by_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    note: text('note').notNull(),
    isPublicToConsumer: boolean('is_public_to_consumer').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_sr_history_request').on(table.serviceRequestId, table.createdAt),
  ]
);

export const repairs = pgTable(
  'repairs',
  {
    id: serial('id').primaryKey(),
    repairCode: text('repair_code').notNull().unique(),
    serviceRequestId: integer('service_request_id')
      .references(() => serviceRequests.id, { onDelete: 'restrict' })
      .notNull(),
    serviceCenterId: integer('service_center_id')
      .references(() => serviceCenters.id, { onDelete: 'restrict' })
      .notNull(),
    technicianUserId: integer('technician_user_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    diagnosis: text('diagnosis').notNull(),
    workPerformed: text('work_performed').notNull(),
    partsReplaced: jsonb('parts_replaced')
      .$type<Array<{ name: string; quantity: number; unitCostCop: number }>>()
      .default([])
      .notNull(),
    isCoveredByWarranty: boolean('is_covered_by_warranty').default(false).notNull(),
    warrantyDecisionReason: text('warranty_decision_reason'),
    laborCostCop: bigint('labor_cost_cop', { mode: 'number' }).default(0).notNull(),
    partsCostCop: bigint('parts_cost_cop', { mode: 'number' }).default(0).notNull(),
    totalCostCop: bigint('total_cost_cop', { mode: 'number' }).default(0).notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_repairs_request').on(table.serviceRequestId),
    index('idx_repairs_center').on(table.serviceCenterId, table.completedAt),
    index('idx_repairs_technician').on(table.technicianUserId),
  ]
);

// ============================================================================
// Private Documents, Digital Product History, Notifications & Audit Log
// ============================================================================

export const productDocuments = pgTable(
  'product_documents',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    serviceRequestId: integer('service_request_id').references(() => serviceRequests.id, {
      onDelete: 'set null',
    }),
    repairId: integer('repair_id').references(() => repairs.id, {
      onDelete: 'set null',
    }),
    uploadedById: integer('uploaded_by_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    documentType: productDocumentTypeEnum('document_type').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    storageProvider: storageProviderEnum('storage_provider').default('GCS').notNull(),
    storageKey: text('storage_key').notNull().unique(),
    checksumSha256: text('checksum_sha256'),
    isPrivate: boolean('is_private').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_documents_product').on(table.productId, table.documentType),
    index('idx_documents_service_request').on(table.serviceRequestId),
    index('idx_documents_repair').on(table.repairId),
  ]
);

export const productHistoryEvents = pgTable(
  'product_history_events',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    actorUserId: integer('actor_user_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    eventType: historyEventTypeEnum('event_type').notNull(),
    title: text('title').notNull(),
    summary: text('summary').notNull(),
    referenceType: text('reference_type'),
    referenceId: integer('reference_id'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_product_history_timeline').on(table.productId, table.occurredAt),
  ]
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id').references(() => products.id, {
      onDelete: 'set null',
    }),
    serviceRequestId: integer('service_request_id').references(() => serviceRequests.id, {
      onDelete: 'set null',
    }),
    channel: notificationChannelEnum('channel').default('IN_APP').notNull(),
    type: notificationTypeEnum('type').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    isRead: boolean('is_read').default(false).notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_notifications_user_unread').on(table.userId, table.isRead, table.createdAt),
    index('idx_notifications_schedule').on(table.sentAt, table.scheduledFor),
  ]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    companyId: integer('company_id').references(() => companies.id, {
      onDelete: 'set null',
    }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_audit_actor').on(table.actorUserId, table.createdAt),
    index('idx_audit_company').on(table.companyId, table.createdAt),
    index('idx_audit_entity').on(table.entityType, table.entityId),
  ]
);

// ============================================================================
// Drizzle Relations
// ============================================================================

export const rolesRelations = relations(roles, ({ many }) => ({
  users: many(users),
}));

export const companiesRelations = relations(companies, ({ many }) => ({
  users: many(users),
  stores: many(stores),
  serviceCenters: many(serviceCenters),
  soldProducts: many(products),
  issuedWarranties: many(warranties),
  assignedRequests: many(serviceRequests),
  consumerAuthorizations: many(consumerAuthorizations),
  auditLogs: many(auditLogs),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  role: one(roles, {
    fields: [users.roleId],
    references: [roles.id],
  }),
  company: one(companies, {
    fields: [users.companyId],
    references: [companies.id],
  }),
  ownedProducts: many(products, { relationName: 'productOwner' }),
  registeredProducts: many(products, { relationName: 'productRegistrar' }),
  uploadedDocuments: many(productDocuments),
  recordedMaintenances: many(maintenances),
  requestedServices: many(serviceRequests),
  serviceStatusChanges: many(serviceRequestHistory),
  performedRepairs: many(repairs),
  notifications: many(notifications),
  authorizations: many(consumerAuthorizations),
  auditLogs: many(auditLogs),
}));

export const storesRelations = relations(stores, ({ one, many }) => ({
  company: one(companies, {
    fields: [stores.companyId],
    references: [companies.id],
  }),
  products: many(products),
  serviceRequests: many(serviceRequests),
}));

export const serviceCentersRelations = relations(serviceCenters, ({ one, many }) => ({
  company: one(companies, {
    fields: [serviceCenters.companyId],
    references: [companies.id],
  }),
  maintenances: many(maintenances),
  serviceRequests: many(serviceRequests),
  repairs: many(repairs),
}));

export const productCategoriesRelations = relations(productCategories, ({ many }) => ({
  products: many(products),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  owner: one(users, {
    fields: [products.ownerId],
    references: [users.id],
    relationName: 'productOwner',
  }),
  registeredBy: one(users, {
    fields: [products.registeredByUserId],
    references: [users.id],
    relationName: 'productRegistrar',
  }),
  category: one(productCategories, {
    fields: [products.categoryId],
    references: [productCategories.id],
  }),
  store: one(stores, {
    fields: [products.storeId],
    references: [stores.id],
  }),
  sellerCompany: one(companies, {
    fields: [products.sellerCompanyId],
    references: [companies.id],
  }),
  documents: many(productDocuments),
  warranties: many(warranties),
  maintenances: many(maintenances),
  serviceRequests: many(serviceRequests),
  historyEvents: many(productHistoryEvents),
  authorizations: many(consumerAuthorizations),
}));

export const consumerAuthorizationsRelations = relations(
  consumerAuthorizations,
  ({ one }) => ({
    consumer: one(users, {
      fields: [consumerAuthorizations.consumerId],
      references: [users.id],
    }),
    company: one(companies, {
      fields: [consumerAuthorizations.companyId],
      references: [companies.id],
    }),
    product: one(products, {
      fields: [consumerAuthorizations.productId],
      references: [products.id],
    }),
  })
);

export const warrantiesRelations = relations(warranties, ({ one, many }) => ({
  product: one(products, {
    fields: [warranties.productId],
    references: [products.id],
  }),
  issuerCompany: one(companies, {
    fields: [warranties.issuerCompanyId],
    references: [companies.id],
  }),
  serviceRequests: many(serviceRequests),
}));

export const maintenancesRelations = relations(maintenances, ({ one }) => ({
  product: one(products, {
    fields: [maintenances.productId],
    references: [products.id],
  }),
  recordedBy: one(users, {
    fields: [maintenances.recordedById],
    references: [users.id],
  }),
  serviceCenter: one(serviceCenters, {
    fields: [maintenances.serviceCenterId],
    references: [serviceCenters.id],
  }),
}));

export const serviceRequestsRelations = relations(serviceRequests, ({ one, many }) => ({
  product: one(products, {
    fields: [serviceRequests.productId],
    references: [products.id],
  }),
  warranty: one(warranties, {
    fields: [serviceRequests.warrantyId],
    references: [warranties.id],
  }),
  requester: one(users, {
    fields: [serviceRequests.requesterId],
    references: [users.id],
  }),
  store: one(stores, {
    fields: [serviceRequests.storeId],
    references: [stores.id],
  }),
  serviceCenter: one(serviceCenters, {
    fields: [serviceRequests.serviceCenterId],
    references: [serviceCenters.id],
  }),
  assignedCompany: one(companies, {
    fields: [serviceRequests.assignedCompanyId],
    references: [companies.id],
  }),
  history: many(serviceRequestHistory),
  repairs: many(repairs),
  documents: many(productDocuments),
}));

export const serviceRequestHistoryRelations = relations(
  serviceRequestHistory,
  ({ one }) => ({
    serviceRequest: one(serviceRequests, {
      fields: [serviceRequestHistory.serviceRequestId],
      references: [serviceRequests.id],
    }),
    changedBy: one(users, {
      fields: [serviceRequestHistory.changedById],
      references: [users.id],
    }),
  })
);

export const repairsRelations = relations(repairs, ({ one, many }) => ({
  serviceRequest: one(serviceRequests, {
    fields: [repairs.serviceRequestId],
    references: [serviceRequests.id],
  }),
  serviceCenter: one(serviceCenters, {
    fields: [repairs.serviceCenterId],
    references: [serviceCenters.id],
  }),
  technician: one(users, {
    fields: [repairs.technicianUserId],
    references: [users.id],
  }),
  documents: many(productDocuments),
}));

export const productDocumentsRelations = relations(productDocuments, ({ one }) => ({
  product: one(products, {
    fields: [productDocuments.productId],
    references: [products.id],
  }),
  serviceRequest: one(serviceRequests, {
    fields: [productDocuments.serviceRequestId],
    references: [serviceRequests.id],
  }),
  repair: one(repairs, {
    fields: [productDocuments.repairId],
    references: [repairs.id],
  }),
  uploadedBy: one(users, {
    fields: [productDocuments.uploadedById],
    references: [users.id],
  }),
}));

export const productHistoryEventsRelations = relations(
  productHistoryEvents,
  ({ one }) => ({
    product: one(products, {
      fields: [productHistoryEvents.productId],
      references: [products.id],
    }),
    actor: one(users, {
      fields: [productHistoryEvents.actorUserId],
      references: [users.id],
    }),
  })
);

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, {
    fields: [notifications.userId],
    references: [users.id],
  }),
  product: one(products, {
    fields: [notifications.productId],
    references: [products.id],
  }),
  serviceRequest: one(serviceRequests, {
    fields: [notifications.serviceRequestId],
    references: [serviceRequests.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  actor: one(users, {
    fields: [auditLogs.actorUserId],
    references: [users.id],
  }),
  company: one(companies, {
    fields: [auditLogs.companyId],
    references: [companies.id],
  }),
}));
