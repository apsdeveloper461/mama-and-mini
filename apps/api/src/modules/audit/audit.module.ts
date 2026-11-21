import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import { auditLogs } from '../../database/schema';
import type { AppRequest } from '../../common/http/app-request';

export interface AuditEntry {
  actor: { type: 'admin' | 'customer' | 'system'; id?: string | null; display: string };
  action: string;
  entityType?: string;
  entityId?: string;
  /** Before/after values. Never pass passwords, codes, tokens or customer contact details. */
  changes?: Record<string, unknown>;
  request?: Pick<AppRequest, 'clientIp' | 'headers' | 'id'>;
}

/** Writes the append-only audit trail (docs/PLAN.md §8.4). Pass a transaction to commit with the change. */
@Injectable()
export class AuditService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async record(entry: AuditEntry, tx: DbOrTx = this.db): Promise<void> {
    const userAgent = entry.request?.headers['user-agent'];
    await tx.insert(auditLogs).values({
      actorType: entry.actor.type,
      actorId: entry.actor.id ?? null,
      actorDisplay: entry.actor.display,
      action: entry.action,
      entityType: entry.entityType ?? null,
      entityId: entry.entityId ?? null,
      changes: entry.changes ?? {},
      ip: entry.request?.clientIp ?? null,
      userAgent: typeof userAgent === 'string' ? userAgent.slice(0, 300) : null,
      requestId: entry.request?.id ?? null,
    });
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
