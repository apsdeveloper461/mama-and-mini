import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id, tstz, updatedAt } from './_columns';
import { products, type ImageRendition } from './catalog';
import { orderItems } from './commerce';
import { reviewStatusEnum } from './enums';
import { customers } from './identity';

/** Verified-purchase reviews: one per delivered order item, moderated before publishing. */
export const reviews = pgTable(
  'reviews',
  {
    id: id(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    orderItemId: uuid('order_item_id')
      .notNull()
      .unique()
      .references(() => orderItems.id, { onDelete: 'cascade' }),
    displayName: text('display_name').notNull(),
    displayCity: text('display_city'),
    rating: smallint('rating').notNull(),
    title: text('title'),
    body: text('body').notNull(),
    photoConsent: boolean('photo_consent').notNull().default(false),
    status: reviewStatusEnum('status').notNull().default('pending'),
    moderatedBy: uuid('moderated_by'),
    moderatedAt: tstz('moderated_at'),
    rejectionReason: text('rejection_reason'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('reviews_rating_chk', sql`${t.rating} BETWEEN 1 AND 5`),
    index('reviews_product_idx').on(t.productId, t.status, t.createdAt.desc()),
    index('reviews_status_idx').on(t.status, t.createdAt),
  ],
);

export const reviewPhotos = pgTable(
  'review_photos',
  {
    id: id(),
    reviewId: uuid('review_id')
      .notNull()
      .references(() => reviews.id, { onDelete: 'cascade' }),
    storageKey: text('storage_key').notNull(),
    publicKey: text('public_key'),
    renditions: jsonb('renditions').$type<ImageRendition[]>().notNull().default([]),
    width: integer('width'),
    height: integer('height'),
    position: smallint('position').notNull().default(0),
  },
  (t) => [index('review_photos_review_idx').on(t.reviewId)],
);

export const wishlistItems = pgTable(
  'wishlist_items',
  {
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.customerId, t.productId] })],
);
