import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id, tstz, updatedAt } from './_columns';
import { categories } from './catalog';
import { actorTypeEnum, emailStatusEnum, jobStatusEnum } from './enums';

/** Homepage hero slides, Mini World / Mama Care banners and the announcement bar. */
export const banners = pgTable(
  'banners',
  {
    id: id(),
    placement: text('placement')
      .$type<'hero' | 'mini_world' | 'mama_care' | 'announcement'>()
      .notNull(),
    title: text('title').notNull(),
    subtitle: text('subtitle'),
    ctaLabel: text('cta_label'),
    ctaHref: text('cta_href'),
    imageKey: text('image_key'),
    imageAlt: text('image_alt'),
    startsAt: tstz('starts_at'),
    endsAt: tstz('ends_at'),
    position: integer('position').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'banners_placement_chk',
      sql`${t.placement} IN ('hero', 'mini_world', 'mama_care', 'announcement')`,
    ),
    index('banners_placement_idx').on(t.placement, t.position),
  ],
);

/** Typed key/value settings; each key's value is validated by a Zod schema in the settings module. */
export const storeSettings = pgTable('store_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: updatedAt(),
});

/** Transactional outbox processed after commit and by the per-minute tick (PLAN D7). */
export const jobs = pgTable(
  'jobs',
  {
    id: id(),
    type: text('type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    status: jobStatusEnum('status').notNull().default('queued'),
    runAt: tstz('run_at').notNull().defaultNow(),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(6),
    lockedUntil: tstz('locked_until'),
    lastError: text('last_error'),
    idempotencyKey: text('idempotency_key').unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('jobs_due_idx')
      .on(t.runAt)
      .where(sql`${t.status} IN ('queued', 'running')`),
  ],
);

export const emailMessages = pgTable(
  'email_messages',
  {
    id: id(),
    template: text('template').notNull(),
    recipientType: text('recipient_type').$type<'customer' | 'admin' | 'order'>().notNull(),
    recipientId: uuid('recipient_id'),
    toHash: text('to_hash').notNull(),
    entityType: text('entity_type'),
    entityId: uuid('entity_id'),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    status: emailStatusEnum('status').notNull().default('queued'),
    providerId: text('provider_id'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    sentAt: tstz('sent_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('email_messages_entity_idx').on(t.entityType, t.entityId),
    index('email_messages_provider_idx').on(t.providerId),
  ],
);

/** Append-only audit trail of sensitive actions; PII is redacted before insert. */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: id(),
    actorType: actorTypeEnum('actor_type').notNull(),
    actorId: uuid('actor_id'),
    actorDisplay: text('actor_display').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type'),
    entityId: text('entity_id'),
    changes: jsonb('changes').$type<Record<string, unknown>>().notNull().default({}),
    ip: text('ip'),
    userAgent: text('user_agent'),
    requestId: text('request_id'),
    createdAt: createdAt(),
  },
  (t) => [
    index('audit_logs_entity_idx').on(t.entityType, t.entityId, t.createdAt),
    index('audit_logs_actor_idx').on(t.actorId, t.createdAt),
    index('audit_logs_created_idx').on(t.createdAt),
  ],
);

export const importJobs = pgTable('import_jobs', {
  id: id(),
  kind: text('kind').notNull().default('hhc_products'),
  status: text('status')
    .$type<'uploaded' | 'validating' | 'validated' | 'committing' | 'completed' | 'failed'>()
    .notNull()
    .default('uploaded'),
  fileKey: text('file_key').notNull(),
  fileName: text('file_name').notNull(),
  /** Column headers in file order (row data is JSON, which doesn't keep key order). */
  headers: text('headers')
    .array()
    .notNull()
    .default(sql`'{}'`),
  columnMapping: jsonb('column_mapping').$type<Record<string, string>>().notNull().default({}),
  totalRows: integer('total_rows').notNull().default(0),
  validRows: integer('valid_rows').notNull().default(0),
  errorRows: integer('error_rows').notNull().default(0),
  createdCount: integer('created_count').notNull().default(0),
  updatedCount: integer('updated_count').notNull().default(0),
  errorReportKey: text('error_report_key'),
  createdBy: uuid('created_by'),
  startedAt: tstz('started_at'),
  finishedAt: tstz('finished_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const importRows = pgTable(
  'import_rows',
  {
    id: id(),
    importJobId: uuid('import_job_id')
      .notNull()
      .references(() => importJobs.id, { onDelete: 'cascade' }),
    rowNumber: integer('row_number').notNull(),
    data: jsonb('data').$type<Record<string, string>>().notNull(),
    outcome: text('outcome').$type<'create' | 'update' | 'skip' | 'error' | null>(),
    messages: text('messages')
      .array()
      .notNull()
      .default(sql`'{}'`),
    productId: uuid('product_id'),
    processedAt: tstz('processed_at'),
  },
  (t) => [uniqueIndex('import_rows_job_row_uq').on(t.importJobId, t.rowNumber)],
);

/** Saved HHC category → store category mappings, reused on every import. */
export const importCategoryMappings = pgTable(
  'import_category_mappings',
  {
    id: id(),
    source: text('source').notNull().default('hhc'),
    sourceCategory: text('source_category').notNull(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('import_category_mappings_uq').on(t.source, sql`lower(${t.sourceCategory})`)],
);

/** COD blocklist; values are stored as keyed hashes, not plain phone numbers or emails. */
export const blockedContacts = pgTable(
  'blocked_contacts',
  {
    id: id(),
    type: text('type').$type<'phone' | 'email'>().notNull(),
    valueHash: text('value_hash').notNull(),
    reason: text('reason').notNull(),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
  },
  (t) => [
    check('blocked_contacts_type_chk', sql`${t.type} IN ('phone', 'email')`),
    uniqueIndex('blocked_contacts_uq').on(t.type, t.valueHash),
  ],
);

export const maintenanceRuns = pgTable('maintenance_runs', {
  id: id(),
  task: text('task').notNull(),
  rowsAffected: integer('rows_affected').notNull(),
  createdAt: createdAt(),
});

/**
 * Rate-limit counters (common/rate-limit/rate-limiter.ts): one row per hashed key with its count
 * and when its window ends. Created UNLOGGED (migration 0008): fast, and losing it is harmless.
 */
export const rateLimits = pgTable(
  'rate_limits',
  {
    key: text('key').primaryKey(),
    count: integer('count').notNull(),
    resetAt: tstz('reset_at').notNull(),
  },
  (t) => [index('rate_limits_reset_idx').on(t.resetAt)],
);
