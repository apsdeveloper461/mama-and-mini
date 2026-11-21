import { Injectable, Logger, Module, OnModuleInit } from '@nestjs/common';
import { ROLE_PERMISSIONS } from '@mm/contracts';
import { AppError } from '../../common/errors/app-error';
import {
  ACCESS_TOKEN_VERIFIER,
  type AccessTokenVerifier,
  type AdminPrincipal,
  type CustomerPrincipal,
} from '../../common/security/principal';
import { AppConfig } from '../../config/app-config';
import { AdminAuthController } from './admin-auth.controller';
import { AdminAuthService } from './admin-auth.service';
import { AdminInvitesService } from './admin-invites.service';
import { AdminSessionsService } from './admin-sessions.service';
import { AdminTokenSigner } from './jwt';

/**
 * Resolves principals for the global AuthGuard. Admin: signature + audience, then the session and
 * the admin's status and role are loaded from the database on every request (no trusted claims).
 * Customer sign-in arrives with the customer accounts feature; until then it stays closed.
 */
@Injectable()
export class TokenVerifier implements AccessTokenVerifier {
  constructor(
    private readonly signer: AdminTokenSigner,
    private readonly sessions: AdminSessionsService,
  ) {}

  async verifyAdmin(token: string | undefined): Promise<AdminPrincipal> {
    if (!token) throw AppError.unauthenticated();
    const claims = await this.signer.verify(token);
    const active = await this.sessions.loadActive(claims.sid);
    if (!active || active.admin.id !== claims.sub) {
      throw new AppError('SESSION_EXPIRED', 'Your session has ended. Sign in again.');
    }
    return {
      kind: 'admin',
      adminId: active.admin.id,
      sessionId: active.session.id,
      role: active.admin.role,
      permissions: ROLE_PERMISSIONS[active.admin.role],
    };
  }

  async verifyCustomer(): Promise<CustomerPrincipal> {
    throw AppError.unauthenticated();
  }
}

@Injectable()
class OtpSettingWarning implements OnModuleInit {
  private readonly logger = new Logger('AdminAuth');

  constructor(private readonly config: AppConfig) {}

  onModuleInit(): void {
    if (this.config.isDeployed && this.config.env.ADMIN_LOGIN_EMAIL_OTP === 'disabled') {
      this.logger.warn('ADMIN_LOGIN_EMAIL_OTP is disabled — admins sign in with a password only.');
    }
  }
}

@Module({
  controllers: [AdminAuthController],
  providers: [
    AdminTokenSigner,
    AdminSessionsService,
    AdminAuthService,
    AdminInvitesService,
    OtpSettingWarning,
    { provide: ACCESS_TOKEN_VERIFIER, useClass: TokenVerifier },
  ],
  exports: [ACCESS_TOKEN_VERIFIER, AdminAuthService, AdminSessionsService, AdminInvitesService],
})
export class AuthModule {}
