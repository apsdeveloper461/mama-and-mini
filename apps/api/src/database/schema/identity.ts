import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { createdAt, id, tstz, updatedAt } from './_columns';
import { adminRoleEnum, adminStatusEnum, authTokenPurposeEnum, customerStatusEnum } from './enums';
import { cities, countries, regions } from './shipping';

export const adminUsers = pgTable(
  'admin_users',
  {
    id: id(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    /** Null until the invite is accepted and a password is set. */
    passwordHash: text('password_hash'),
    role: adminRoleEnum('role').notNull(),
    status: adminStatusEnum('status').notNull().default('invited'),
    failedLoginCount: integer('failed_login_count').notNull().default(0),
    lockedUntil: tstz('locked_until'),
    lastLoginAt: tstz('last_login_at'),
    createdBy: uuid('created_by').references((): AnyPgColumn => adminUsers.id, {
      onDelete: 'set null',
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('admin_users_email_uq').on(sql`lower(${t.email})`)],
);

/** Shared shape for refresh-token sessions (customers and admins). */
function sessionColumns() {
  return {
    id: id(),
    refreshHash: text('refresh_hash').notNull().unique(),
    /** Previous refresh hash, accepted for a short grace window after rotation. */
    previousRefreshHash: text('previous_refresh_hash'),
    rotatedAt: tstz('rotated_at'),
    familyId: uuid('family_id').notNull(),
    createdAt: createdAt(),
    lastUsedAt: tstz('last_used_at').notNull().defaultNow(),
    idleExpiresAt: tstz('idle_expires_at').notNull(),
    absoluteExpiresAt: tstz('absolute_expires_at').notNull(),
    revokedAt: tstz('revoked_at'),
    revokeReason: text('revoke_reason'),
    ip: text('ip'),
    userAgent: text('user_agent'),
  };
}

export const adminSessions = pgTable(
  'admin_sessions',
  {
    ...sessionColumns(),
    adminUserId: uuid('admin_user_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
  },
  (t) => [
    index('admin_sessions_active_idx')
      .on(t.adminUserId)
      .where(sql`${t.revokedAt} IS NULL`),
    index('admin_sessions_previous_idx').on(t.previousRefreshHash),
  ],
);

/** Per-login email verification challenge (PLAN §10.2). Codes are stored only as HMACs. */
export const adminLoginChallenges = pgTable(
  'admin_login_challenges',
  {
    id: id(),
    adminUserId: uuid('admin_user_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    codeHmac: text('code_hmac').notNull(),
    browserBindingHash: text('browser_binding_hash').notNull(),
    expiresAt: tstz('expires_at').notNull(),
    attempts: integer('attempts').notNull().default(0),
    resendCount: integer('resend_count').notNull().default(0),
    lastSentAt: tstz('last_sent_at').notNull().defaultNow(),
    consumedAt: tstz('consumed_at'),
    invalidatedAt: tstz('invalidated_at'),
    ip: text('ip'),
    createdAt: createdAt(),
  },
  (t) => [index('admin_login_challenges_admin_idx').on(t.adminUserId, t.createdAt)],
);

export const adminInvites = pgTable('admin_invites', {
  id: id(),
  adminUserId: uuid('admin_user_id')
    .notNull()
    .references(() => adminUsers.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: tstz('expires_at').notNull(),
  consumedAt: tstz('consumed_at'),
  createdBy: uuid('created_by').references(() => adminUsers.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

export const customers = pgTable(
  'customers',
  {
    id: id(),
    email: text('email').notNull(),
    emailVerifiedAt: tstz('email_verified_at'),
    emailUndeliverableAt: tstz('email_undeliverable_at'),
    phoneE164: text('phone_e164'),
    name: text('name').notNull(),
    passwordHash: text('password_hash'),
    status: customerStatusEnum('status').notNull().default('active'),
    failedLoginCount: integer('failed_login_count').notNull().default(0),
    lockedUntil: tstz('locked_until'),
    codBlockedAt: tstz('cod_blocked_at'),
    codBlockReason: text('cod_block_reason'),
    marketingOptIn: boolean('marketing_opt_in').notNull().default(false),
    lastLoginAt: tstz('last_login_at'),
    anonymizedAt: tstz('anonymized_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('customers_email_uq').on(sql`lower(${t.email})`),
    index('customers_phone_idx').on(t.phoneE164),
  ],
);

export const customerSessions = pgTable(
  'customer_sessions',
  {
    ...sessionColumns(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
  },
  (t) => [
    index('customer_sessions_active_idx')
      .on(t.customerId)
      .where(sql`${t.revokedAt} IS NULL`),
    index('customer_sessions_previous_idx').on(t.previousRefreshHash),
  ],
);

/** Staff notes on a customer (never shown to the customer). */
export const customerNotes = pgTable(
  'customer_notes',
  {
    id: id(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    note: text('note').notNull(),
    adminUserId: uuid('admin_user_id').references(() => adminUsers.id, { onDelete: 'set null' }),
    authorDisplay: text('author_display').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('customer_notes_customer_idx').on(t.customerId, t.createdAt)],
);

/** Single-use, hashed tokens for email verification and password resets. */
export const authTokens = pgTable(
  'auth_tokens',
  {
    id: id(),
    purpose: authTokenPurposeEnum('purpose').notNull(),
    subjectId: uuid('subject_id').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    expiresAt: tstz('expires_at').notNull(),
    consumedAt: tstz('consumed_at'),
    createdAt: createdAt(),
  },
  (t) => [index('auth_tokens_subject_idx').on(t.purpose, t.subjectId)],
);

export const addresses = pgTable(
  'addresses',
  {
    id: id(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    label: text('label'),
    fullName: text('full_name').notNull(),
    phoneE164: text('phone_e164').notNull(),
    countryCode: char('country_code', { length: 2 })
      .notNull()
      .references(() => countries.code),
    regionId: uuid('region_id')
      .notNull()
      .references(() => regions.id),
    cityId: uuid('city_id')
      .notNull()
      .references(() => cities.id),
    area: text('area').notNull(),
    line1: text('line1').notNull(),
    landmark: text('landmark'),
    postalCode: text('postal_code'),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('addresses_customer_idx').on(t.customerId),
    uniqueIndex('addresses_one_default_uq')
      .on(t.customerId)
      .where(sql`${t.isDefault}`),
  ],
);
