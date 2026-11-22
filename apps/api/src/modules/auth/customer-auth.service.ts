import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  customerLoginRequestSchema,
  customerRegisterRequestSchema,
  resetPasswordRequestSchema,
  type CustomerMe,
  type CustomerSessionResponse,
  type RefreshResponse,
} from '@mm/contracts';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import { AppConfig } from '../../config/app-config';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import { authTokens, customers } from '../../database/schema';
import { AuditService } from '../audit/audit.module';
import { EMAIL_SENDER, PermanentEmailError, type EmailSender } from '../email/email.module';
import type { Email } from '../email/email-layout';
import { JobRunner, PermanentJobError } from '../jobs/job-runner';
import { runAfterResponse } from '../jobs/jobs.module';
import { hmac, sha256 } from './crypto';
import { passwordChangedEmail, passwordResetEmail, verifyEmailEmail } from './customer-emails';
import { CustomerSessionsService, type CustomerRow } from './customer-sessions.service';
import { CustomerTokenSigner } from './jwt';
import { burnPasswordCheck, hashPassword, passwordProblem, verifyPassword } from './passwords';

/** Policy values from docs/PLAN.md §10.1 and §10.5. */
export const CUSTOMER_AUTH_POLICY = {
  passwordFailuresBeforeLock: 10,
  passwordLockMinutes: 15,
  verifyEmailTtlHours: 24,
  passwordResetTtlMinutes: 30,
} as const;

/** Account emails go through the jobs outbox, so a slow or failing provider never blocks sign-up. */
export const CUSTOMER_AUTH_JOBS = {
  verifyEmail: 'auth.customer_verify_email',
  passwordReset: 'auth.customer_password_reset',
  passwordChanged: 'auth.customer_password_changed',
} as const;

type RegisterInput = z.output<typeof customerRegisterRequestSchema>;
type LoginInput = z.output<typeof customerLoginRequestSchema>;
type ResetInput = z.output<typeof resetPasswordRequestSchema>;
type RequestMeta = Pick<AppRequest, 'clientIp' | 'headers' | 'id'>;
type TokenPurpose = 'customer_email_verify' | 'customer_password_reset';

const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000);

@Injectable()
export class CustomerAuthService implements OnModuleInit {
  private readonly logger = new Logger('CustomerAuth');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly config: AppConfig,
    private readonly sessions: CustomerSessionsService,
    private readonly signer: CustomerTokenSigner,
    private readonly audit: AuditService,
    private readonly jobs: JobRunner,
    @Inject(EMAIL_SENDER) private readonly email: EmailSender,
  ) {}

  onModuleInit(): void {
    this.jobs.register(CUSTOMER_AUTH_JOBS.verifyEmail, (payload, ctx) =>
      this.sendTokenEmail('customer_email_verify', payload, ctx.jobId),
    );
    this.jobs.register(CUSTOMER_AUTH_JOBS.passwordReset, (payload, ctx) =>
      this.sendTokenEmail('customer_password_reset', payload, ctx.jobId),
    );
    this.jobs.register(CUSTOMER_AUTH_JOBS.passwordChanged, (payload, ctx) =>
      this.sendPasswordChanged(payload, ctx.jobId),
    );
  }

  /**
   * Creates the account and signs the customer in; the email is confirmed afterwards (unverified
   * customers can still shop). Registration says when an email is taken — a deliberate usability
   * trade-off, limited by the per-IP rate limit (docs/PLAN.md §10.5).
   */
  async register(input: RegisterInput, request: RequestMeta): Promise<CustomerSessionResponse> {
    const problem = passwordProblem(input.password, input.email);
    if (problem) throw weakPassword(problem);
    const passwordHash = await hashPassword(input.password);

    const { customer, refresh, jobId } = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(customers)
        .values({
          email: input.email,
          name: input.name,
          phoneE164: input.phone,
          passwordHash,
          marketingOptIn: input.marketingOptIn,
          lastLoginAt: new Date(),
        })
        .onConflictDoNothing()
        .returning();
      if (!created) {
        const message = 'An account with this email already exists. Sign in instead.';
        throw new AppError('CONFLICT', message, {
          errors: [{ path: 'email', code: 'email_taken', message }],
        });
      }
      const issued = await this.sessions.create(created.id, sessionMeta(request), tx);
      const job = await this.jobs.enqueue(tx, {
        type: CUSTOMER_AUTH_JOBS.verifyEmail,
        payload: { customerId: created.id },
      });
      return { customer: created, refresh: issued, jobId: job };
    });

    runAfterResponse(this.jobs, [jobId]);
    return this.sessionResponse(customer, refresh);
  }

  /** Generic errors and equal timing, so responses don't reveal whether an account exists. */
  async login(input: LoginInput, request: RequestMeta): Promise<CustomerSessionResponse> {
    const customer = await this.findByEmail(input.email);
    if (!customer || !customer.passwordHash) {
      await burnPasswordCheck(input.password);
      throw invalidCredentials();
    }
    if (customer.lockedUntil && customer.lockedUntil > new Date()) {
      throw lockedError(customer.lockedUntil);
    }
    if (!(await verifyPassword(customer.passwordHash, input.password))) {
      await this.recordPasswordFailure(customer, request);
      throw invalidCredentials();
    }
    if (customer.status !== 'active') {
      throw new AppError(
        'ACCOUNT_DISABLED',
        'This account is turned off. Message us on WhatsApp and we will help.',
      );
    }
    await this.db
      .update(customers)
      .set({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() })
      .where(eq(customers.id, customer.id));
    const refresh = await this.sessions.create(customer.id, sessionMeta(request));
    return this.sessionResponse(customer, refresh);
  }

  async refresh(refreshToken: string, request: RequestMeta): Promise<RefreshResponse> {
    const result = await this.sessions.rotate(refreshToken);
    if (result.reused || !result.customer) {
      await this.audit.record({
        actor: { type: 'customer', id: result.session.ownerId, display: 'customer' },
        action: 'auth.refresh_token_reuse',
        entityType: 'customer_session',
        entityId: result.session.id,
        request,
      });
      throw new AppError('TOKEN_INVALID', 'For your security, please sign in again.');
    }
    const access = await this.signer.sign({ sub: result.customer.id, sid: result.session.id });
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
      refreshToken: result.next?.refreshToken ?? null,
      refreshTokenExpiresAt: result.next?.refreshExpiresAt.toISOString() ?? null,
    };
  }

  async logout(refreshToken: string): Promise<void> {
    await this.sessions.revokeByRefreshToken(refreshToken, 'logout');
  }

  async me(customerId: string): Promise<CustomerMe> {
    const [customer] = await this.db
      .select()
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1);
    if (!customer) throw AppError.unauthenticated();
    return toMe(customer);
  }

  /** Confirms the email from the emailed link. Opening the link twice is fine. */
  async verifyEmail(token: string): Promise<void> {
    const [row] = await this.db
      .select({ token: authTokens, customer: customers })
      .from(authTokens)
      .innerJoin(customers, eq(customers.id, authTokens.subjectId))
      .where(
        and(
          eq(authTokens.tokenHash, sha256(token)),
          eq(authTokens.purpose, 'customer_email_verify'),
        ),
      )
      .limit(1);
    const sameEmail = row?.token.metadata.email === row?.customer.email;
    if (row && sameEmail && row.customer.emailVerifiedAt) return;
    if (!row || !sameEmail || row.token.consumedAt || row.token.expiresAt <= new Date()) {
      throw new AppError(
        'TOKEN_INVALID',
        'This link has expired. Sign in to your account and we will send a new one.',
      );
    }
    await this.db.transaction(async (tx) => {
      await tx
        .update(customers)
        .set({ emailVerifiedAt: new Date() })
        .where(and(eq(customers.id, row.customer.id), isNull(customers.emailVerifiedAt)));
      await this.consumeTokens(row.customer.id, 'customer_email_verify', tx);
    });
  }

  /** Sends a fresh confirmation link to a signed-in customer whose email isn't confirmed yet. */
  async resendVerification(customerId: string): Promise<void> {
    const [customer] = await this.db
      .select()
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1);
    if (!customer || customer.emailVerifiedAt) return;
    const jobId = await this.jobs.enqueue(this.db, {
      type: CUSTOMER_AUTH_JOBS.verifyEmail,
      payload: { customerId },
    });
    runAfterResponse(this.jobs, [jobId]);
  }

  /** Always answers the same way; an email goes out only when an active account exists. */
  async forgotPassword(email: string): Promise<void> {
    const customer = await this.findByEmail(email);
    if (!customer || customer.status !== 'active') return;
    const jobId = await this.jobs.enqueue(this.db, {
      type: CUSTOMER_AUTH_JOBS.passwordReset,
      payload: { customerId: customer.id },
    });
    runAfterResponse(this.jobs, [jobId]);
  }

  /**
   * Sets a new password from a single-use link, signs out every other session and signs this one
   * in. The link proves the customer owns the email, so it also counts as confirming it.
   */
  async resetPassword(input: ResetInput, request: RequestMeta): Promise<CustomerSessionResponse> {
    const { customer, refresh, jobId } = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ token: authTokens, customer: customers })
        .from(authTokens)
        .innerJoin(customers, eq(customers.id, authTokens.subjectId))
        .where(
          and(
            eq(authTokens.tokenHash, sha256(input.token)),
            eq(authTokens.purpose, 'customer_password_reset'),
            isNull(authTokens.consumedAt),
            gt(authTokens.expiresAt, new Date()),
          ),
        )
        .limit(1)
        .for('update');
      if (!row || row.customer.status !== 'active') {
        throw new AppError(
          'TOKEN_INVALID',
          'This reset link has expired or was already used. Ask for a new one.',
        );
      }
      const problem = passwordProblem(input.password, row.customer.email);
      if (problem) throw weakPassword(problem);

      const [updated] = await tx
        .update(customers)
        .set({
          passwordHash: await hashPassword(input.password),
          failedLoginCount: 0,
          lockedUntil: null,
          lastLoginAt: new Date(),
          emailVerifiedAt: sql`coalesce(${customers.emailVerifiedAt}, now())`,
        })
        .where(eq(customers.id, row.customer.id))
        .returning();
      await this.consumeTokens(row.customer.id, 'customer_password_reset', tx);
      await this.sessions.revokeAll(row.customer.id, 'password_reset', tx);
      const issued = await this.sessions.create(row.customer.id, sessionMeta(request), tx);
      const job = await this.jobs.enqueue(tx, {
        type: CUSTOMER_AUTH_JOBS.passwordChanged,
        payload: { customerId: row.customer.id, at: new Date().toISOString() },
      });
      await this.audit.record(
        {
          actor: { type: 'customer', id: row.customer.id, display: 'customer' },
          action: 'auth.password_reset',
          entityType: 'customer',
          entityId: row.customer.id,
          request,
        },
        tx,
      );
      return { customer: updated!, refresh: issued, jobId: job };
    });

    runAfterResponse(this.jobs, [jobId]);
    return this.sessionResponse(customer, refresh);
  }

  // ── internals ────────────────────────────────────────────────────────────

  private async sessionResponse(
    customer: CustomerRow,
    refresh: { sessionId: string; refreshToken: string; refreshExpiresAt: Date },
  ): Promise<CustomerSessionResponse> {
    const access = await this.signer.sign({ sub: customer.id, sid: refresh.sessionId });
    return {
      tokens: {
        accessToken: access.token,
        accessTokenExpiresAt: access.expiresAt.toISOString(),
        refreshToken: refresh.refreshToken,
        refreshTokenExpiresAt: refresh.refreshExpiresAt.toISOString(),
      },
      customer: toMe(customer),
    };
  }

  private async findByEmail(email: string): Promise<CustomerRow | null> {
    const [customer] = await this.db
      .select()
      .from(customers)
      .where(sql`lower(${customers.email}) = ${email}`)
      .limit(1);
    return customer ?? null;
  }

  private async recordPasswordFailure(customer: CustomerRow, request: RequestMeta): Promise<void> {
    const failures = customer.failedLoginCount + 1;
    const locking = failures >= CUSTOMER_AUTH_POLICY.passwordFailuresBeforeLock;
    await this.db
      .update(customers)
      .set(
        locking
          ? {
              failedLoginCount: 0,
              lockedUntil: minutesFromNow(CUSTOMER_AUTH_POLICY.passwordLockMinutes),
            }
          : { failedLoginCount: failures },
      )
      .where(eq(customers.id, customer.id));
    if (locking) {
      await this.audit.record({
        actor: { type: 'system', display: 'security' },
        action: 'auth.lockout',
        entityType: 'customer',
        entityId: customer.id,
        changes: { minutes: CUSTOMER_AUTH_POLICY.passwordLockMinutes },
        request,
      });
    }
  }

  private async consumeTokens(customerId: string, purpose: TokenPurpose, tx: DbOrTx) {
    await tx
      .update(authTokens)
      .set({ consumedAt: new Date() })
      .where(
        and(
          eq(authTokens.subjectId, customerId),
          eq(authTokens.purpose, purpose),
          isNull(authTokens.consumedAt),
        ),
      );
  }

  /**
   * Job handler: issues the single-use token and emails the link. The raw token is derived from the
   * job id with a server secret, so a retried job sends the identical email (provider idempotency)
   * and the database only ever holds its hash.
   */
  private async sendTokenEmail(
    purpose: TokenPurpose,
    payload: Record<string, unknown>,
    jobId: string,
  ): Promise<void> {
    const customer = await this.jobCustomer(payload);
    if (!customer || customer.status !== 'active') return;
    if (purpose === 'customer_email_verify' && customer.emailVerifiedAt) return;

    const token = hmac(this.config.env.OTP_HMAC_SECRET, `auth-token:${jobId}`);
    const expiresAt =
      purpose === 'customer_email_verify'
        ? minutesFromNow(CUSTOMER_AUTH_POLICY.verifyEmailTtlHours * 60)
        : minutesFromNow(CUSTOMER_AUTH_POLICY.passwordResetTtlMinutes);
    await this.db
      .insert(authTokens)
      .values({
        purpose,
        subjectId: customer.id,
        tokenHash: sha256(token),
        metadata: { email: customer.email },
        expiresAt,
      })
      .onConflictDoNothing({ target: authTokens.tokenHash });

    const base = this.config.env.STOREFRONT_APP_URL;
    const message =
      purpose === 'customer_email_verify'
        ? verifyEmailEmail({
            name: customer.name,
            link: `${base}/account/verify-email?token=${token}`,
          })
        : passwordResetEmail({
            name: customer.name,
            link: `${base}/account/reset-password?token=${token}`,
          });
    await this.deliver(customer.email, message, `${purpose}:${jobId}`);
  }

  private async sendPasswordChanged(payload: Record<string, unknown>, jobId: string) {
    const customer = await this.jobCustomer(payload);
    if (!customer) return;
    const at = typeof payload.at === 'string' ? new Date(payload.at) : new Date();
    const message = passwordChangedEmail({
      name: customer.name,
      at,
      helpLink: `${this.config.env.STOREFRONT_APP_URL}/account/forgot-password`,
    });
    await this.deliver(customer.email, message, `customer_password_changed:${jobId}`);
  }

  private async jobCustomer(payload: Record<string, unknown>): Promise<CustomerRow | null> {
    if (typeof payload.customerId !== 'string') {
      throw new PermanentJobError('customerId missing from job payload');
    }
    const [customer] = await this.db
      .select()
      .from(customers)
      .where(eq(customers.id, payload.customerId))
      .limit(1);
    return customer ?? null;
  }

  private async deliver(to: string, message: Email, idempotencyKey: string): Promise<void> {
    try {
      await this.email.send({
        from: this.config.env.EMAIL_FROM_SECURITY,
        to,
        ...message,
        ...(this.config.env.EMAIL_REPLY_TO ? { replyTo: this.config.env.EMAIL_REPLY_TO } : {}),
        idempotencyKey,
      });
    } catch (error) {
      if (error instanceof PermanentEmailError) throw new PermanentJobError(error.message);
      this.logger.warn({ err: error }, 'Account email failed; the job will retry');
      throw error;
    }
  }
}

function sessionMeta(request: RequestMeta) {
  const userAgent = request.headers['user-agent'];
  return { ip: request.clientIp, userAgent: typeof userAgent === 'string' ? userAgent : null };
}

function toMe(customer: CustomerRow): CustomerMe {
  return {
    id: customer.id,
    name: customer.name,
    email: customer.email,
    emailVerified: customer.emailVerifiedAt !== null,
    phone: customer.phoneE164,
  };
}

function weakPassword(message: string): AppError {
  return new AppError('VALIDATION_FAILED', message, {
    errors: [{ path: 'password', code: 'weak_password', message }],
  });
}

function invalidCredentials(): AppError {
  return new AppError('INVALID_CREDENTIALS', "That email and password don't match.");
}

function lockedError(until: Date): AppError {
  const minutes = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60_000));
  return new AppError(
    'ACCOUNT_LOCKED',
    `Sign-in is paused after several tries. Try again in ${minutes} min, or reset your password.`,
    { headers: { 'Retry-After': String(minutes * 60) } },
  );
}
