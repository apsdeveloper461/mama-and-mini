import { integer, timestamp, uuid } from 'drizzle-orm/pg-core';
import { uuidv7 } from '../ids';

/** Shared column builders so every table follows the same conventions (PLAN §8.2). */
export const id = () => uuid('id').primaryKey().$defaultFn(uuidv7);

export const tstz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const createdAt = () => tstz('created_at').notNull().defaultNow();

export const updatedAt = () =>
  tstz('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/** Optimistic-concurrency counter; writes send expectedVersion and get 409 when stale. */
export const version = () => integer('version').notNull().default(1);

/** Money in integer paisa. */
export const money = (name: string) => integer(name);
