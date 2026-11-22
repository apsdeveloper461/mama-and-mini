import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  IMPORT_FIELD_LABELS,
  IMPORT_MAX_BYTES,
  ROLE_PERMISSIONS,
  productInputSchema,
  type ImportCategoryMappings,
  type ImportField,
  type ImportJob,
  type ImportJobList,
  type ImportOutcome,
  type ImportRowList,
  type ImageUploadTarget,
  pageMeta,
} from '@mm/contracts';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { toCsv } from '../../common/csv';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import type { AdminPrincipal } from '../../common/security/principal';
import { AppConfig } from '../../config/app-config';
import { DATABASE, type Database } from '../../database/database.module';
import { uuidv7 } from '../../database/ids';
import {
  adminUsers,
  categories,
  importCategoryMappings,
  importJobs,
  importRows,
  products,
  productVariants,
} from '../../database/schema';
import { AuditService } from '../audit/audit.module';
import { ProductsService } from '../catalog/products.service';
import { InventoryService } from '../inventory/inventory.module';
import { JobRunner } from '../jobs/job-runner';
import { runAfterResponse } from '../jobs/jobs.module';
import { signClaim, verifyClaim } from '../media/signed-claims';
import { StorefrontRevalidator } from '../storefront/storefront-revalidator';
import {
  IMPORTS_BUCKET,
  OBJECT_STORAGE,
  ObjectNotFoundError,
  ObjectTooLargeError,
  type ObjectStorage,
} from '../media/storage';
import {
  ImportFileError,
  missingRequiredColumns,
  normaliseSku,
  parseCsv,
  resolveRow,
  suggestColumns,
  type ResolveContext,
} from './import-rows';

export const IMPORT_COMMIT_JOB = 'import.commit';
const SOURCE = 'hhc';
const UPLOAD_TTL_MS = 15 * 60 * 1000;
/** Leaves headroom under the jobs tick's time budget; the rest continues on the next run. */
const COMMIT_BUDGET_MS = 20_000;

type JobRow = typeof importJobs.$inferSelect;
type RowRecord = typeof importRows.$inferSelect;
type Columns = Partial<Record<ImportField, string>>;
type RequestMeta = Pick<AppRequest, 'clientIp' | 'headers' | 'id'>;

/**
 * Supplier (HHC) CSV import (docs/PLAN.md §3.6, §5.5): upload → choose columns → map categories →
 * check every row (nothing written) → import as drafts in the background → report. Updates by SKU
 * change price, sale price, barcode, weight and stock only, so staff edits to names, descriptions
 * and photos survive re-imports.
 */
@Injectable()
export class ImportsService implements OnModuleInit {
  private readonly logger = new Logger('Imports');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    private readonly config: AppConfig,
    private readonly audit: AuditService,
    private readonly jobs: JobRunner,
    private readonly products: ProductsService,
    private readonly inventory: InventoryService,
    private readonly revalidator: StorefrontRevalidator,
  ) {}

  onModuleInit(): void {
    this.jobs.register(IMPORT_COMMIT_JOB, (payload, ctx) => this.processCommit(payload, ctx.jobId));
  }

  async createUpload(): Promise<ImageUploadTarget> {
    const key = `imports/${uuidv7()}.csv`;
    const target = await this.storage.createUploadTarget(IMPORTS_BUCKET, key, 'text/csv');
    const exp = Date.now() + UPLOAD_TTL_MS;
    return {
      uploadUrl: target.url,
      method: target.method,
      headers: target.headers,
      uploadToken: signClaim(this.config.env.OTP_HMAC_SECRET, 'import', { key, exp }),
      expiresAt: new Date(exp).toISOString(),
    };
  }

  /** Reads the uploaded file into rows and suggests which columns are which. */
  async create(
    uploadToken: string,
    fileName: string,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<ImportJob> {
    const { key } = verifyClaim<{ key: string; exp: number }>(
      this.config.env.OTP_HMAC_SECRET,
      'import',
      uploadToken,
      {
        invalid: 'This upload is not valid. Upload the file again.',
        expired: 'This upload expired. Upload the file again.',
      },
    );
    let file: Buffer;
    try {
      file = await this.storage.download(IMPORTS_BUCKET, key, IMPORT_MAX_BYTES);
    } catch (error) {
      if (error instanceof ObjectNotFoundError) {
        throw new AppError('VALIDATION_FAILED', "We didn't receive the file. Upload it again.");
      }
      if (error instanceof ObjectTooLargeError) {
        throw new AppError('PAYLOAD_TOO_LARGE', 'Import files can be up to 10 MB.');
      }
      throw error;
    }

    let parsed;
    try {
      parsed = parseCsv(file);
    } catch (error) {
      if (!(error instanceof ImportFileError)) throw error;
      await this.storage.remove(IMPORTS_BUCKET, [key]).catch(() => undefined);
      throw new AppError('VALIDATION_FAILED', error.message, {
        errors: [{ path: 'file', code: 'invalid_file', message: error.message }],
      });
    }

    const id = await this.db.transaction(async (tx) => {
      const [job] = await tx
        .insert(importJobs)
        .values({
          fileKey: key,
          fileName,
          headers: parsed.headers,
          columnMapping: suggestColumns(parsed.headers),
          totalRows: parsed.rows.length,
          createdBy: admin.adminId,
        })
        .returning({ id: importJobs.id });
      for (let start = 0; start < parsed.rows.length; start += 500) {
        await tx.insert(importRows).values(
          parsed.rows.slice(start, start + 500).map((data, index) => ({
            importJobId: job!.id,
            // Row 1 is the header, so data starts on row 2 — the number people see in a spreadsheet.
            rowNumber: start + index + 2,
            data,
          })),
        );
      }
      await this.record(
        admin,
        request,
        'import.upload',
        job!.id,
        {
          fileName,
          rows: parsed.rows.length,
        },
        tx,
      );
      return job!.id;
    });
    return this.get(id);
  }

  async list(): Promise<ImportJobList> {
    const rows = await this.db
      .select()
      .from(importJobs)
      .orderBy(desc(importJobs.createdAt))
      .limit(20);
    return {
      data: rows.map((job) => ({
        id: job.id,
        status: job.status,
        fileName: job.fileName,
        createdCount: job.createdCount,
        updatedCount: job.updatedCount,
        createdAt: job.createdAt.toISOString(),
        finishedAt: job.finishedAt?.toISOString() ?? null,
      })),
    };
  }

  async get(id: string): Promise<ImportJob> {
    const job = await this.requireJob(id);
    const columns = job.columnMapping as Columns;
    const [sample, totals, sourceCategories] = await Promise.all([
      this.db
        .select({ data: importRows.data })
        .from(importRows)
        .where(eq(importRows.importJobId, id))
        .orderBy(asc(importRows.rowNumber))
        .limit(5),
      this.db
        .select({
          outcome: importRows.outcome,
          rows: count(),
          processed: count(importRows.processedAt),
        })
        .from(importRows)
        .where(eq(importRows.importJobId, id))
        .groupBy(importRows.outcome),
      this.sourceCategories(id, columns.category),
    ]);
    const by = (outcome: ImportOutcome) => totals.find((t) => t.outcome === outcome)?.rows ?? 0;
    return {
      id: job.id,
      status: job.status,
      fileName: job.fileName,
      headers: job.headers,
      sampleRows: sample.map(({ data }) =>
        Object.fromEntries(job.headers.map((h) => [h, data[h] ?? ''])),
      ),
      columns,
      sourceCategories,
      totals: {
        rows: job.totalRows,
        create: by('create'),
        update: by('update'),
        skip: by('skip'),
        error: by('error'),
        processed: totals.reduce((sum, t) => sum + t.processed, 0),
      },
      createdCount: job.createdCount,
      updatedCount: job.updatedCount,
      createdAt: job.createdAt.toISOString(),
      finishedAt: job.finishedAt?.toISOString() ?? null,
    };
  }

  async setColumns(id: string, columns: Columns, admin: AdminPrincipal, request: RequestMeta) {
    const job = await this.requireEditable(id);
    const unknown = Object.entries(columns).filter(([, header]) => !job.headers.includes(header!));
    if (unknown.length > 0) {
      throw new AppError('VALIDATION_FAILED', 'Choose columns that are in the file.', {
        errors: unknown.map(([field]) => ({
          path: `columns.${field}`,
          code: 'unknown_column',
          message: 'This column is not in the file',
        })),
      });
    }
    const missing = missingRequiredColumns(columns);
    if (missing.length > 0) {
      throw new AppError('VALIDATION_FAILED', 'Choose a column for every required field.', {
        errors: missing.map((field) => ({
          path: `columns.${field}`,
          code: 'required',
          message: `Choose the column with the ${IMPORT_FIELD_LABELS[field].toLowerCase()}`,
        })),
      });
    }
    await this.db.transaction(async (tx) => {
      await tx
        .update(importJobs)
        .set({ columnMapping: columns, status: 'uploaded' })
        .where(eq(importJobs.id, id));
      // A new column choice makes earlier check results meaningless.
      await tx
        .update(importRows)
        .set({ outcome: null, messages: [] })
        .where(eq(importRows.importJobId, id));
      await this.record(admin, request, 'import.columns', id, { columns }, tx);
    });
    return this.get(id);
  }

  /** Saved for every future import; null forgets a mapping. */
  async saveCategoryMappings(
    input: ImportCategoryMappings,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<void> {
    const ids = [...new Set(input.mappings.flatMap((m) => (m.categoryId ? [m.categoryId] : [])))];
    if (ids.length > 0) {
      const found = await this.db
        .select({ id: categories.id })
        .from(categories)
        .where(inArray(categories.id, ids));
      if (found.length !== ids.length) {
        throw new AppError('VALIDATION_FAILED', 'One of the chosen categories no longer exists.');
      }
    }
    await this.db.transaction(async (tx) => {
      for (const mapping of input.mappings) {
        await tx
          .delete(importCategoryMappings)
          .where(
            and(
              eq(importCategoryMappings.source, SOURCE),
              sql`lower(${importCategoryMappings.sourceCategory}) = lower(${mapping.sourceCategory})`,
            ),
          );
        if (mapping.categoryId) {
          await tx.insert(importCategoryMappings).values({
            source: SOURCE,
            sourceCategory: mapping.sourceCategory,
            categoryId: mapping.categoryId,
          });
        }
      }
      await this.record(
        admin,
        request,
        'import.category_mappings',
        null,
        {
          mappings: input.mappings.length,
        },
        tx,
      );
    });
  }

  /** Checks every row and records what importing it would do. Writes no products. */
  async validate(id: string, admin: AdminPrincipal, request: RequestMeta): Promise<ImportJob> {
    const job = await this.requireEditable(id);
    const columns = job.columnMapping as Columns;
    if (missingRequiredColumns(columns).length > 0) {
      throw new AppError('CONFLICT', 'Choose the columns first.');
    }
    const rows = await this.db
      .select()
      .from(importRows)
      .where(eq(importRows.importJobId, id))
      .orderBy(asc(importRows.rowNumber));
    const ctx = await this.context(columns, rows);
    const results = rows.map((row) => {
      const { outcome, messages } = resolveRow(row.rowNumber, row.data, ctx);
      return { id: row.id, outcome, messages };
    });

    await this.db.transaction(async (tx) => {
      for (let start = 0; start < results.length; start += 500) {
        const chunk = JSON.stringify(results.slice(start, start + 500));
        await tx.execute(sql`
          UPDATE import_rows AS r
             SET outcome = v.outcome, messages = v.messages, processed_at = NULL, product_id = NULL
            FROM jsonb_to_recordset(${chunk}::jsonb) AS v(id uuid, outcome text, messages text[])
           WHERE r.id = v.id`);
      }
      await tx
        .update(importJobs)
        .set({
          status: 'validated',
          validRows: results.filter((r) => r.outcome !== 'error').length,
          errorRows: results.filter((r) => r.outcome === 'error').length,
        })
        .where(eq(importJobs.id, id));
      await this.record(
        admin,
        request,
        'import.validate',
        id,
        {
          errors: results.filter((r) => r.outcome === 'error').length,
        },
        tx,
      );
    });
    return this.get(id);
  }

  async rows(
    id: string,
    query: { outcome?: ImportOutcome; page: number; pageSize: number },
  ): Promise<ImportRowList> {
    const job = await this.requireJob(id);
    const columns = job.columnMapping as Columns;
    const where = and(
      eq(importRows.importJobId, id),
      query.outcome ? eq(importRows.outcome, query.outcome) : undefined,
    );
    const [rows, counted] = await Promise.all([
      this.db
        .select()
        .from(importRows)
        .where(where)
        .orderBy(asc(importRows.rowNumber))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      this.db.select({ total: count() }).from(importRows).where(where),
    ]);
    return {
      data: rows.map((row) => ({
        rowNumber: row.rowNumber,
        outcome: row.outcome,
        messages: row.messages,
        sku: columns.sku ? (row.data[columns.sku] ?? '') : '',
        title: columns.title ? (row.data[columns.title] ?? '') : '',
        productId: row.productId,
      })),
      meta: pageMeta(query.page, query.pageSize, counted[0]?.total ?? 0),
    };
  }

  /** Starts the import in the background; products arrive as drafts. */
  async commit(id: string, admin: AdminPrincipal, request: RequestMeta): Promise<ImportJob> {
    const job = await this.requireJob(id);
    if (job.status !== 'validated') {
      throw new AppError('CONFLICT', 'Check the file before importing it.');
    }
    const summary = await this.get(id);
    if (summary.totals.create + summary.totals.update === 0) {
      throw new AppError(
        'CONFLICT',
        'There are no rows to import. Fix the problems and check again.',
      );
    }
    const jobId = await this.db.transaction(async (tx) => {
      await tx
        .update(importJobs)
        .set({ status: 'committing', startedAt: new Date() })
        .where(eq(importJobs.id, id));
      await this.record(
        admin,
        request,
        'import.commit',
        id,
        {
          create: summary.totals.create,
          update: summary.totals.update,
        },
        tx,
      );
      return this.jobs.enqueue(tx, {
        type: IMPORT_COMMIT_JOB,
        payload: { importId: id, adminId: admin.adminId },
        idempotencyKey: `import-commit:${id}:start`,
      });
    });
    runAfterResponse(this.jobs, [jobId]);
    return this.get(id);
  }

  /** Rows with problems, with their original columns, for fixing in a spreadsheet. */
  async errorsCsv(id: string): Promise<string> {
    const job = await this.requireJob(id);
    const rows = await this.db
      .select()
      .from(importRows)
      .where(and(eq(importRows.importJobId, id), eq(importRows.outcome, 'error')))
      .orderBy(asc(importRows.rowNumber));
    return toCsv(
      ['Row', 'Problems', ...job.headers],
      rows.map((row) => [
        row.rowNumber,
        row.messages.join('; '),
        ...job.headers.map((h) => row.data[h]),
      ]),
    );
  }

  // ── background commit ────────────────────────────────────────────────────

  private async processCommit(payload: Record<string, unknown>, runId: string): Promise<void> {
    const importId = String(payload.importId);
    const job = await this.requireJob(importId).catch(() => null);
    if (!job || job.status !== 'committing') return;
    const admin = await this.importingAdmin(String(payload.adminId));
    const request = { headers: {}, id: `job:${runId}` } as unknown as RequestMeta;
    const columns = job.columnMapping as Columns;
    const deadline = Date.now() + COMMIT_BUDGET_MS;

    try {
      while (Date.now() < deadline) {
        const batch = await this.db
          .select()
          .from(importRows)
          .where(
            and(
              eq(importRows.importJobId, importId),
              inArray(importRows.outcome, ['create', 'update']),
              isNull(importRows.processedAt),
            ),
          )
          .orderBy(asc(importRows.rowNumber))
          .limit(25);
        if (batch.length === 0) {
          await this.finish(job, admin, request);
          return;
        }
        const ctx = await this.context(columns, batch);
        for (const row of batch) await this.commitRow(job, row, ctx, admin, request);
      }
    } catch (error) {
      this.logger.error({ err: error, importId }, 'Import failed');
      await this.db
        .update(importJobs)
        .set({ status: 'failed', finishedAt: new Date() })
        .where(eq(importJobs.id, importId));
      throw error;
    }
    // Out of time for this run: the next tick carries on where this one stopped.
    await this.jobs.enqueue(this.db, {
      type: IMPORT_COMMIT_JOB,
      payload,
      idempotencyKey: `import-commit:${importId}:${runId}`,
    });
  }

  private async commitRow(
    job: JobRow,
    row: RowRecord,
    ctx: ResolveContext,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<void> {
    // Re-checked against the catalog as it is now (someone may have added a SKU meanwhile).
    const { outcome, messages, values } = resolveRow(row.rowNumber, row.data, {
      ...ctx,
      seenSkus: new Map(),
    });
    let productId: string | null = null;
    let finalOutcome: ImportOutcome = outcome;
    let finalMessages = messages;

    if (values && outcome === 'create') {
      try {
        const created = await this.products.create(
          productInputSchema.parse({
            title: values.title,
            primaryCategoryId: values.categoryId,
            description: values.description,
            brand: values.brand ?? '',
            variants: [
              {
                sku: values.sku,
                priceMinor: values.priceMinor,
                salePriceMinor: values.salePriceMinor,
                initialStock: values.stock ?? 0,
                weightGrams: values.weightGrams,
                barcode: values.barcode ?? '',
              },
            ],
          }),
          admin,
          request,
          { reason: 'import', referenceType: 'import_job', referenceId: job.id },
        );
        productId = created.id;
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        finalOutcome = 'error';
        finalMessages = [error.message];
      }
    } else if (values && outcome === 'update') {
      productId = await this.updateFromRow(job, values, admin, request);
    }

    await this.db
      .update(importRows)
      .set({
        outcome: finalOutcome,
        messages: finalMessages,
        productId,
        processedAt: new Date(),
      })
      .where(eq(importRows.id, row.id));
  }

  private async updateFromRow(
    job: JobRow,
    values: NonNullable<ReturnType<typeof resolveRow>['values']>,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<string> {
    return this.db.transaction(async (tx) => {
      const [variant] = await tx
        .select({ id: productVariants.id, productId: productVariants.productId })
        .from(productVariants)
        .where(eq(productVariants.sku, values.sku))
        .limit(1)
        .for('update');
      if (!variant) throw new Error(`Variant ${values.sku} disappeared during import`);
      await tx
        .update(productVariants)
        .set({
          priceMinor: values.priceMinor,
          salePriceMinor: values.salePriceMinor,
          ...(values.barcode ? { barcode: values.barcode } : {}),
          ...(values.weightGrams ? { weightGrams: values.weightGrams } : {}),
          version: sql`${productVariants.version} + 1`,
        })
        .where(eq(productVariants.id, variant.id));
      if (values.stock !== null) {
        await this.inventory.setFromImport(
          tx,
          variant.id,
          values.stock,
          { type: 'admin', id: admin.adminId },
          job.id,
        );
      }
      // Open editors see that the product changed under them.
      await tx
        .update(products)
        .set({ version: sql`${products.version} + 1` })
        .where(eq(products.id, variant.productId));
      await this.record(
        admin,
        request,
        'product.import_update',
        variant.productId,
        {
          importId: job.id,
          sku: values.sku,
        },
        tx,
        'product',
      );
      return variant.productId;
    });
  }

  private async finish(job: JobRow, admin: AdminPrincipal, request: RequestMeta) {
    const totals = await this.db
      .select({ outcome: importRows.outcome, rows: count() })
      .from(importRows)
      .where(and(eq(importRows.importJobId, job.id), isNotNull(importRows.processedAt)))
      .groupBy(importRows.outcome);
    const created = totals.find((t) => t.outcome === 'create')?.rows ?? 0;
    const updated = totals.find((t) => t.outcome === 'update')?.rows ?? 0;
    await this.db
      .update(importJobs)
      .set({
        status: 'completed',
        createdCount: created,
        updatedCount: updated,
        finishedAt: new Date(),
      })
      .where(eq(importJobs.id, job.id));
    await this.record(admin, request, 'import.completed', job.id, { created, updated });
    if (updated > 0) {
      const touched = await this.db
        .select({ productId: importRows.productId })
        .from(importRows)
        .where(and(eq(importRows.importJobId, job.id), eq(importRows.outcome, 'update')));
      await this.revalidator.productsChanged(
        touched.flatMap((row) => (row.productId ? [row.productId] : [])),
      );
    }
  }

  // ── internals ────────────────────────────────────────────────────────────

  /** Category mappings and which of these rows' SKUs already exist. */
  private async context(columns: Columns, rows: RowRecord[]): Promise<ResolveContext> {
    const mappings = await this.db
      .select({
        name: importCategoryMappings.sourceCategory,
        categoryId: importCategoryMappings.categoryId,
      })
      .from(importCategoryMappings)
      .where(eq(importCategoryMappings.source, SOURCE));
    const byName = new Map(mappings.map((m) => [m.name.toLowerCase(), m.categoryId]));

    const skus = [
      ...new Set(
        rows
          .map((row) => normaliseSku(columns.sku ? (row.data[columns.sku] ?? '') : ''))
          .filter(Boolean),
      ),
    ];
    const existing = new Set<string>();
    for (let start = 0; start < skus.length; start += 1_000) {
      const found = await this.db
        .select({ sku: productVariants.sku })
        .from(productVariants)
        .where(inArray(productVariants.sku, skus.slice(start, start + 1_000)));
      for (const { sku } of found) existing.add(sku);
    }
    return {
      columns,
      categoryFor: (name) => byName.get(name.trim().toLowerCase()) ?? null,
      existingSkus: existing,
      seenSkus: new Map(),
    };
  }

  private async sourceCategories(id: string, column: string | undefined) {
    if (!column) return [];
    // Grouped by position: the column name is a bound parameter, and Postgres can't tell that two
    // parameterised expressions in SELECT and GROUP BY are the same one.
    const groups = await this.db
      .select({ name: sql<string>`trim(${importRows.data}->>${column})`, rows: count() })
      .from(importRows)
      .where(eq(importRows.importJobId, id))
      .groupBy(sql`1`)
      .orderBy(sql`2 DESC`, sql`1`);
    const mappings = await this.db
      .select({
        name: importCategoryMappings.sourceCategory,
        categoryId: importCategoryMappings.categoryId,
      })
      .from(importCategoryMappings)
      .where(eq(importCategoryMappings.source, SOURCE));
    const byName = new Map(mappings.map((m) => [m.name.toLowerCase(), m.categoryId]));
    return groups
      .filter((group) => group.name)
      .map((group) => ({
        name: group.name,
        rows: group.rows,
        categoryId: byName.get(group.name.toLowerCase()) ?? null,
      }));
  }

  private async requireJob(id: string): Promise<JobRow> {
    const [job] = await this.db.select().from(importJobs).where(eq(importJobs.id, id)).limit(1);
    if (!job) throw AppError.notFound('Import not found.');
    return job;
  }

  /** Columns and checks can change until the import starts. */
  private async requireEditable(id: string): Promise<JobRow> {
    const job = await this.requireJob(id);
    if (job.status !== 'uploaded' && job.status !== 'validated') {
      throw new AppError('CONFLICT', 'This import has already started.');
    }
    return job;
  }

  private async importingAdmin(adminId: string): Promise<AdminPrincipal> {
    const [admin] = await this.db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.id, adminId))
      .limit(1);
    return {
      kind: 'admin',
      adminId,
      name: admin?.name ?? 'Import',
      sessionId: 'import-job',
      role: admin?.role ?? 'catalog_manager',
      permissions: ROLE_PERMISSIONS[admin?.role ?? 'catalog_manager'],
    };
  }

  private record(
    admin: AdminPrincipal,
    request: RequestMeta,
    action: string,
    entityId: string | null,
    changes: Record<string, unknown>,
    tx: Parameters<AuditService['record']>[1] = this.db,
    entityType = 'import_job',
  ) {
    return this.audit.record(
      {
        actor: { type: 'admin', id: admin.adminId, display: admin.name },
        action,
        entityType,
        ...(entityId ? { entityId } : {}),
        changes,
        request,
      },
      tx,
    );
  }
}
