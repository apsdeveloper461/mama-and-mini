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
import { CustomerAuthController, MeController } from './customer-auth.controller';
import { CustomerAuthService } from './customer-auth.service';
import { CustomerSessionsService } from './customer-sessions.service';
import { AdminTokenSigner, CustomerTokenSigner } from './jwt';

/**
 * Resolves principals for the global AuthGuard: signature + audience with the audience's own key
 * pair, then the session and the account's status (and, for admins, role) are loaded from the
 * database on every request — no claim in a token is trusted on its own.
 */
@Injectable()
export class TokenVerifier implements AccessTokenVerifier {
  constructor(
    private readonly adminSigner: AdminTokenSigner,
    private readonly adminSessions: AdminSessionsService,
    private readonly customerSigner: CustomerTokenSigner,
    private readonly customerSessions: CustomerSessionsService,
  ) {}

  async verifyAdmin(token: string | undefined): Promise<AdminPrincipal> {
    if (!token) throw AppError.unauthenticated();
    const claims = await this.adminSigner.verify(token);
    const active = await this.adminSessions.loadActive(claims.sid);
    if (!active || active.admin.id !== claims.sub) {
      throw new AppError('SESSION_EXPIRED', 'Your session has ended. Sign in again.');
    }
    return {
      kind: 'admin',
      adminId: active.admin.id,
      name: active.admin.name,
      sessionId: active.sessionId,
      role: active.admin.role,
      permissions: ROLE_PERMISSIONS[active.admin.role],
    };
  }

  async verifyCustomer(token: string | undefined): Promise<CustomerPrincipal> {
    if (!token) throw AppError.unauthenticated();
    const claims = await this.customerSigner.verify(token);
    const active = await this.customerSessions.loadActive(claims.sid);
    if (!active || active.customer.id !== claims.sub) {
      throw new AppError('SESSION_EXPIRED', 'Your session has ended. Sign in again.');
    }
    return { kind: 'customer', customerId: active.customer.id, sessionId: active.sessionId };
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
  controllers: [AdminAuthController, CustomerAuthController, MeController],
  providers: [
    AdminTokenSigner,
    AdminSessionsService,
    AdminAuthService,
    AdminInvitesService,
    CustomerTokenSigner,
    CustomerSessionsService,
    CustomerAuthService,
    OtpSettingWarning,
    { provide: ACCESS_TOKEN_VERIFIER, useClass: TokenVerifier },
  ],
  exports: [
    ACCESS_TOKEN_VERIFIER,
    AdminAuthService,
    AdminSessionsService,
    AdminInvitesService,
    CustomerAuthService,
    CustomerSessionsService,
  ],
})
export class AuthModule {}
