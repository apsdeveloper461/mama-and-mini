import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ROLE_PERMISSIONS,
  type AdminLoginRequest,
  type AdminLoginResponse,
  type AdminMe,
  type AdminResendRequest,
  type AdminVerifyRequest,
  type RefreshResponse,
  type SessionTokens,
} from '@mm/contracts';
import { and, eq, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import { AppConfig } from '../../config/app-config';
import { DATABASE, type Database } from '../../database/database.module';
import { uuidv7 } from '../../database/ids';
import { adminInvites, adminLoginChallenges, adminUsers } from '../../database/schema';
import { AuditService } from '../audit/audit.module';
import { EMAIL_SENDER, type EmailSender } from '../email/email.module';
import { lockoutEmail, loginCodeEmail } from './auth-emails';
import { AdminSessionsService, type AdminRow, type IssuedRefresh } from './admin-sessions.service';
import { equalHex, hmac, maskEmail, numericCode, randomToken, sha256 } from './crypto';
import { AdminTokenSigner } from './jwt';
import { burnPasswordCheck, hashPassword, passwordProblem, verifyPassword } from './passwords';

/** Policy values from docs/PLAN.md §10.2 and §10.5. */
export const AUTH_POLICY = {
  passwordFailuresBeforeLock: 5,
  passwordLockMinutes: 15,
  otpTtlMinutes: 10,
  otpMaxAttempts: 5,
  otpResendCooldownSeconds: 60,
  otpMaxResends: 3,
  otpChallengesPerHour: 10,
  otpInvalidatedBeforeLock: 3,
  otpLockMinutes: 30,
} as const;

type RequestMeta = Pick<AppRequest, 'clientIp' | 'headers' | 'id'>;

const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000);

@Injectable()
export class AdminAuthService {
  private readonly logger = new Logger('AdminAuth');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly config: AppConfig,
    private readonly sessions: AdminSessionsService,
    private readonly signer: AdminTokenSigner,
    private readonly audit: AuditService,
    @Inject(EMAIL_SENDER) private readonly email: EmailSender,
  ) {}

  get otpEnabled(): boolean {
    return this.config.env.ADMIN_LOGIN_EMAIL_OTP === 'enabled';
  }

  /** Step 1: email + password. Generic errors so responses don't reveal which part was wrong. */
  async login(input: AdminLoginRequest, request: RequestMeta): Promise<AdminLoginResponse> {
    const [admin] = await this.db
      .select()
      .from(adminUsers)
      .where(sql`lower(${adminUsers.email}) = ${input.email}`)
      .limit(1);

    if (!admin || !admin.passwordHash) {
      await burnPasswordCheck(input.password);
      throw invalidCredentials();
    }
    if (admin.lockedUntil && admin.lockedUntil > new Date()) {
      throw lockedError(admin.lockedUntil);
    }

    const valid = await verifyPassword(admin.passwordHash, input.password);
    if (!valid) {
      await this.recordPasswordFailure(admin, request);
      throw invalidCredentials();
    }
    if (admin.status !== 'active') {
      throw new AppError(
        'ACCOUNT_DISABLED',
        'This account is disabled. Ask the store owner for access.',
      );
    }
    if (admin.failedLoginCount > 0) {
      await this.db
        .update(adminUsers)
        .set({ failedLoginCount: 0 })
        .where(eq(adminUsers.id, admin.id));
    }

    if (!this.otpEnabled) {
      return { step: 'session', tokens: await this.startSession(admin, request) };
    }
    return this.issueChallenge(admin, request);
  }

  /** Step 2: the emailed code. Single use, bound to the browser that started the login. */
  async verify(input: AdminVerifyRequest, request: RequestMeta): Promise<SessionTokens> {
    const challenge = await this.loadChallenge(input.challengeId, input.bindingToken);
    if (challenge.expiresAt <= new Date())
      throw new AppError('OTP_EXPIRED', 'That code has expired. Sign in again for a new one.');
    if (challenge.attempts >= AUTH_POLICY.otpMaxAttempts) throw tooManyAttempts();

    const expected = hmac(this.config.env.OTP_HMAC_SECRET, `${challenge.id}:${input.code}`);
    if (!equalHex(expected, challenge.codeHmac)) {
      const attempts = challenge.attempts + 1;
      const exhausted = attempts >= AUTH_POLICY.otpMaxAttempts;
      await this.db
        .update(adminLoginChallenges)
        .set({ attempts, ...(exhausted ? { invalidatedAt: new Date() } : {}) })
        .where(eq(adminLoginChallenges.id, challenge.id));
      if (exhausted) {
        await this.maybeLockAfterOtpFailures(challenge.adminUserId, request);
        throw tooManyAttempts();
      }
      const left = AUTH_POLICY.otpMaxAttempts - attempts;
      throw new AppError(
        'OTP_INVALID',
        `That code isn't right. ${left} ${left === 1 ? 'try' : 'tries'} left.`,
      );
    }

    // Atomic single use: a replayed or concurrent verify finds nothing to consume.
    const consumed = await this.db
      .update(adminLoginChallenges)
      .set({ consumedAt: new Date() })
      .where(
        and(
          eq(adminLoginChallenges.id, challenge.id),
          isNull(adminLoginChallenges.consumedAt),
          isNull(adminLoginChallenges.invalidatedAt),
          gt(adminLoginChallenges.expiresAt, new Date()),
        ),
      )
      .returning({ id: adminLoginChallenges.id });
    if (consumed.length === 0)
      throw new AppError('OTP_INVALID', 'That code has already been used.');

    const [admin] = await this.db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.id, challenge.adminUserId))
      .limit(1);
    if (!admin || admin.status !== 'active') throw invalidCredentials();
    return this.startSession(admin, request);
  }

  async resend(input: AdminResendRequest, request: RequestMeta) {
    const challenge = await this.loadChallenge(input.challengeId, input.bindingToken);
    if (challenge.expiresAt <= new Date())
      throw new AppError('OTP_EXPIRED', 'That code has expired. Sign in again for a new one.');
    if (challenge.resendCount >= AUTH_POLICY.otpMaxResends) {
      throw new AppError(
        'RATE_LIMITED',
        "You've asked for several codes. Sign in again to start over.",
      );
    }
    const nextAllowed =
      challenge.lastSentAt.getTime() + AUTH_POLICY.otpResendCooldownSeconds * 1000;
    if (nextAllowed > Date.now()) {
      const wait = Math.ceil((nextAllowed - Date.now()) / 1000);
      throw new AppError('OTP_RESEND_TOO_SOON', `You can ask for a new code in ${wait}s.`, {
        headers: { 'Retry-After': String(wait) },
      });
    }

    const [admin] = await this.db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.id, challenge.adminUserId))
      .limit(1);
    if (!admin || admin.status !== 'active') throw invalidCredentials();

    const code = numericCode(6);
    const expiresAt = minutesFromNow(AUTH_POLICY.otpTtlMinutes);
    const sentAt = new Date();
    await this.db
      .update(adminLoginChallenges)
      .set({
        codeHmac: hmac(this.config.env.OTP_HMAC_SECRET, `${challenge.id}:${code}`),
        resendCount: challenge.resendCount + 1,
        attempts: 0,
        lastSentAt: sentAt,
        expiresAt,
      })
      .where(eq(adminLoginChallenges.id, challenge.id));
    await this.sendCode(admin, code, request, challenge.id);
    return {
      expiresAt: expiresAt.toISOString(),
      resendAvailableAt: new Date(
        sentAt.getTime() + AUTH_POLICY.otpResendCooldownSeconds * 1000,
      ).toISOString(),
      resendsRemaining: AUTH_POLICY.otpMaxResends - challenge.resendCount - 1,
    };
  }

  async refresh(refreshToken: string, request: RequestMeta): Promise<RefreshResponse> {
    const result = await this.sessions.rotate(refreshToken);
    if (result.reused) {
      await this.audit.record({
        actor: { type: 'admin', id: result.admin.id, display: result.admin.name },
        action: 'auth.refresh_token_reuse',
        entityType: 'admin_session',
        entityId: result.session.id,
        request,
      });
      throw new AppError('TOKEN_INVALID', 'For your security, please sign in again.');
    }
    const access = await this.signer.sign({ sub: result.admin.id, sid: result.session.id });
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
      refreshToken: result.next?.refreshToken ?? null,
      refreshTokenExpiresAt: result.next?.refreshExpiresAt.toISOString() ?? null,
    };
  }

  async logout(refreshToken: string, request: RequestMeta): Promise<void> {
    const session = await this.sessions.revokeByRefreshToken(refreshToken, 'logout');
    if (session) {
      await this.audit.record({
        actor: { type: 'admin', id: session.adminUserId, display: 'admin' },
        action: 'auth.logout',
        entityType: 'admin_session',
        entityId: session.id,
        request,
      });
    }
  }

  async me(adminId: string): Promise<AdminMe> {
    const [admin] = await this.db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.id, adminId))
      .limit(1);
    if (!admin) throw AppError.unauthenticated();
    return {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      permissions: [...ROLE_PERMISSIONS[admin.role]],
      emailVerificationOnLogin: this.otpEnabled,
    };
  }

  /** Invited admins set their password once with a single-use link. */
  async acceptInvite(token: string, password: string, request: RequestMeta): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [invite] = await tx
        .select({ invite: adminInvites, admin: adminUsers })
        .from(adminInvites)
        .innerJoin(adminUsers, eq(adminUsers.id, adminInvites.adminUserId))
        .where(and(eq(adminInvites.tokenHash, sha256(token)), isNull(adminInvites.consumedAt)))
        .limit(1)
        .for('update');
      if (!invite || invite.invite.expiresAt <= new Date() || invite.admin.status === 'disabled') {
        throw new AppError(
          'TOKEN_INVALID',
          'This invite link has expired or was already used. Ask the owner for a new one.',
        );
      }
      const problem = passwordProblem(password, invite.admin.email);
      if (problem) {
        throw new AppError('VALIDATION_FAILED', problem, {
          errors: [{ path: 'password', code: 'weak_password', message: problem }],
        });
      }
      await tx
        .update(adminInvites)
        .set({ consumedAt: new Date() })
        .where(eq(adminInvites.id, invite.invite.id));
      await tx
        .update(adminUsers)
        .set({
          passwordHash: await hashPassword(password),
          status: 'active',
          failedLoginCount: 0,
          lockedUntil: null,
        })
        .where(eq(adminUsers.id, invite.admin.id));
      await this.sessions.revokeAll(invite.admin.id, 'password_set', tx);
      await this.audit.record(
        {
          actor: { type: 'admin', id: invite.admin.id, display: invite.admin.name },
          action: 'auth.invite_accepted',
          entityType: 'admin_user',
          entityId: invite.admin.id,
          request,
        },
        tx,
      );
    });
  }

  // ── internals ────────────────────────────────────────────────────────────

  private async issueChallenge(admin: AdminRow, request: RequestMeta): Promise<AdminLoginResponse> {
    const [{ recent }] = (await this.db
      .select({ recent: sql<number>`count(*)::int` })
      .from(adminLoginChallenges)
      .where(
        and(
          eq(adminLoginChallenges.adminUserId, admin.id),
          gt(adminLoginChallenges.createdAt, minutesFromNow(-60)),
        ),
      )) as [{ recent: number }];
    if (recent >= AUTH_POLICY.otpChallengesPerHour) {
      throw new AppError('RATE_LIMITED', 'Too many sign-in attempts. Try again in an hour.', {
        headers: { 'Retry-After': '3600' },
      });
    }

    const id = uuidv7();
    const code = numericCode(6);
    const bindingToken = randomToken();
    const expiresAt = minutesFromNow(AUTH_POLICY.otpTtlMinutes);
    const sentAt = new Date();
    await this.db.insert(adminLoginChallenges).values({
      id,
      adminUserId: admin.id,
      codeHmac: hmac(this.config.env.OTP_HMAC_SECRET, `${id}:${code}`),
      browserBindingHash: sha256(bindingToken),
      expiresAt,
      lastSentAt: sentAt,
      ip: request.clientIp,
    });

    try {
      await this.sendCode(admin, code, request, id);
    } catch (error) {
      await this.db
        .update(adminLoginChallenges)
        .set({ invalidatedAt: new Date() })
        .where(eq(adminLoginChallenges.id, id));
      this.logger.error({ err: error, adminId: admin.id }, 'Login code email failed');
      // Fail closed: no code, no session (docs/PLAN.md §10.2).
      throw new AppError(
        'OTP_DELIVERY_FAILED',
        "We couldn't send your code. Please try again in a minute.",
      );
    }

    return {
      step: 'verify',
      challengeId: id,
      bindingToken,
      maskedEmail: maskEmail(admin.email),
      expiresAt: expiresAt.toISOString(),
      resendAvailableAt: new Date(
        sentAt.getTime() + AUTH_POLICY.otpResendCooldownSeconds * 1000,
      ).toISOString(),
    };
  }

  private async sendCode(
    admin: AdminRow,
    code: string,
    request: RequestMeta,
    challengeId: string,
  ): Promise<void> {
    const message = loginCodeEmail({
      name: admin.name,
      code,
      ip: request.clientIp,
      at: new Date(),
    });
    await this.email.send({
      from: this.config.env.EMAIL_FROM_SECURITY,
      to: admin.email,
      ...message,
      idempotencyKey: `admin-otp:${challengeId}:${sha256(code).slice(0, 12)}`,
    });
  }

  private async loadChallenge(challengeId: string, bindingToken: string) {
    const [challenge] = await this.db
      .select()
      .from(adminLoginChallenges)
      .where(eq(adminLoginChallenges.id, challengeId))
      .limit(1);
    // A wrong binding looks exactly like an unknown challenge.
    if (!challenge || !equalHex(sha256(bindingToken), challenge.browserBindingHash)) {
      throw new AppError('OTP_INVALID', 'Sign in again to get a new code.');
    }
    if (challenge.consumedAt) throw new AppError('OTP_INVALID', 'That code has already been used.');
    if (challenge.invalidatedAt) throw tooManyAttempts();
    return challenge;
  }

  private async startSession(admin: AdminRow, request: RequestMeta): Promise<SessionTokens> {
    const userAgent = request.headers['user-agent'];
    const refresh: IssuedRefresh = await this.sessions.create(admin.id, {
      ip: request.clientIp,
      userAgent: typeof userAgent === 'string' ? userAgent : null,
    });
    const access = await this.signer.sign({ sub: admin.id, sid: refresh.sessionId });
    await this.db
      .update(adminUsers)
      .set({ lastLoginAt: new Date() })
      .where(eq(adminUsers.id, admin.id));
    await this.audit.record({
      actor: { type: 'admin', id: admin.id, display: admin.name },
      action: 'auth.login',
      entityType: 'admin_session',
      entityId: refresh.sessionId,
      changes: { emailVerification: this.otpEnabled },
      request,
    });
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
      refreshToken: refresh.refreshToken,
      refreshTokenExpiresAt: refresh.refreshExpiresAt.toISOString(),
    };
  }

  private async recordPasswordFailure(admin: AdminRow, request: RequestMeta): Promise<void> {
    const failures = admin.failedLoginCount + 1;
    if (failures < AUTH_POLICY.passwordFailuresBeforeLock) {
      await this.db
        .update(adminUsers)
        .set({ failedLoginCount: failures })
        .where(eq(adminUsers.id, admin.id));
      return;
    }
    await this.lock(admin, AUTH_POLICY.passwordLockMinutes, 'auth.lockout', request);
  }

  private async maybeLockAfterOtpFailures(adminId: string, request: RequestMeta): Promise<void> {
    const [{ invalidated }] = (await this.db
      .select({ invalidated: sql<number>`count(*)::int` })
      .from(adminLoginChallenges)
      .where(
        and(
          eq(adminLoginChallenges.adminUserId, adminId),
          isNotNull(adminLoginChallenges.invalidatedAt),
          gt(adminLoginChallenges.createdAt, minutesFromNow(-60)),
        ),
      )) as [{ invalidated: number }];
    if (invalidated < AUTH_POLICY.otpInvalidatedBeforeLock) return;
    const [admin] = await this.db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.id, adminId))
      .limit(1);
    if (admin) await this.lock(admin, AUTH_POLICY.otpLockMinutes, 'auth.otp_lockout', request);
  }

  private async lock(
    admin: AdminRow,
    minutes: number,
    action: string,
    request: RequestMeta,
  ): Promise<void> {
    await this.db
      .update(adminUsers)
      .set({ failedLoginCount: 0, lockedUntil: minutesFromNow(minutes) })
      .where(eq(adminUsers.id, admin.id));
    await this.audit.record({
      actor: { type: 'system', display: 'security' },
      action,
      entityType: 'admin_user',
      entityId: admin.id,
      changes: { minutes },
      request,
    });
    const message = lockoutEmail({ name: admin.name, minutes, ip: request.clientIp });
    await this.email
      .send({ from: this.config.env.EMAIL_FROM_SECURITY, to: admin.email, ...message })
      .catch((error: unknown) => this.logger.warn({ err: error }, 'Lockout email failed'));
  }
}

function invalidCredentials(): AppError {
  return new AppError('INVALID_CREDENTIALS', "That email and password don't match.");
}

function lockedError(until: Date): AppError {
  const minutes = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60_000));
  return new AppError(
    'ACCOUNT_LOCKED',
    `Sign-in is paused for this account. Try again in ${minutes} min.`,
    {
      headers: { 'Retry-After': String(minutes * 60) },
    },
  );
}

function tooManyAttempts(): AppError {
  return new AppError(
    'OTP_ATTEMPTS_EXCEEDED',
    'Too many incorrect codes. Sign in again to get a new one.',
  );
}
