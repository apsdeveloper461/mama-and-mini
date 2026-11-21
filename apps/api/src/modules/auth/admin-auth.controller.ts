import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import {
  acceptInviteRequestSchema,
  adminLoginRequestSchema,
  adminLoginResponseSchema,
  adminMeSchema,
  adminResendRequestSchema,
  adminResendResponseSchema,
  adminVerifyRequestSchema,
  refreshRequestSchema,
  refreshResponseSchema,
  sessionTokensSchema,
  type AdminLoginResponse,
  type AdminMe,
  type RefreshResponse,
  type SessionTokens,
} from '@mm/contracts';
import { createZodDto } from 'nestjs-zod';
import type { AppRequest } from '../../common/http/app-request';
import { RateLimit } from '../../common/rate-limit/rate-limit';
import { AdminAuth, Public } from '../../common/security/auth.decorators';
import type { AdminPrincipal } from '../../common/security/principal';
import { AdminAuthService } from './admin-auth.service';

class AdminLoginDto extends createZodDto(adminLoginRequestSchema) {}
// A discriminated union can't back a class, so each step is documented separately (oneOf).
class AdminLoginSessionDto extends createZodDto(adminLoginResponseSchema.options[0]) {}
class AdminLoginChallengeDto extends createZodDto(adminLoginResponseSchema.options[1]) {}
class AdminVerifyDto extends createZodDto(adminVerifyRequestSchema) {}
class AdminResendDto extends createZodDto(adminResendRequestSchema) {}
class AdminResendResultDto extends createZodDto(adminResendResponseSchema) {}
class RefreshDto extends createZodDto(refreshRequestSchema) {}
class RefreshResultDto extends createZodDto(refreshResponseSchema) {}
class SessionTokensDto extends createZodDto(sessionTokensSchema) {}
class AcceptInviteDto extends createZodDto(acceptInviteRequestSchema) {}
class AdminMeDto extends createZodDto(adminMeSchema) {}

const bodyEmail = (req: AppRequest) => {
  const email = (req.body as { email?: unknown } | undefined)?.email;
  return typeof email === 'string' ? `${req.clientIp}:${email.trim().toLowerCase()}` : req.clientIp;
};
const bodyChallenge = (req: AppRequest) => {
  const id = (req.body as { challengeId?: unknown } | undefined)?.challengeId;
  return typeof id === 'string' ? id : null;
};

/**
 * Admin sign-in (docs/PLAN.md §10.2–10.3). Every route here sits under /v1/admin, so the admin BFF
 * key is required even though these are "public" (no session yet).
 */
@ApiTags('Admin auth')
@ApiExtraModels(AdminLoginSessionDto, AdminLoginChallengeDto)
@Controller('admin/auth')
export class AdminAuthController {
  constructor(private readonly auth: AdminAuthService) {}

  @Post('login')
  @HttpCode(200)
  @Public()
  @RateLimit(
    { name: 'admin-login-ip', limit: 20, windowSeconds: 900 },
    { name: 'admin-login-account', limit: 5, windowSeconds: 900, key: bodyEmail },
  )
  @ApiOperation({ summary: 'Email + password; returns a session or an email-code challenge' })
  @ApiOkResponse({
    schema: {
      oneOf: [
        { $ref: getSchemaPath(AdminLoginSessionDto) },
        { $ref: getSchemaPath(AdminLoginChallengeDto) },
      ],
    },
  })
  login(@Body() body: AdminLoginDto, @Req() req: AppRequest): Promise<AdminLoginResponse> {
    return this.auth.login(body, req);
  }

  @Post('login/verify')
  @HttpCode(200)
  @Public()
  @RateLimit(
    { name: 'admin-otp-verify-ip', limit: 20, windowSeconds: 3600 },
    { name: 'admin-otp-verify-challenge', limit: 8, windowSeconds: 900, key: bodyChallenge },
  )
  @ApiOperation({ summary: 'Verify the emailed sign-in code' })
  @ApiOkResponse({ type: SessionTokensDto })
  verify(@Body() body: AdminVerifyDto, @Req() req: AppRequest): Promise<SessionTokens> {
    return this.auth.verify(body, req);
  }

  @Post('login/resend')
  @HttpCode(200)
  @Public()
  @RateLimit({ name: 'admin-otp-resend-ip', limit: 10, windowSeconds: 900 })
  @ApiOperation({ summary: 'Send a new sign-in code (60s cooldown, max 3 per sign-in)' })
  @ApiOkResponse({ type: AdminResendResultDto })
  resend(@Body() body: AdminResendDto, @Req() req: AppRequest) {
    return this.auth.resend(body, req);
  }

  @Post('refresh')
  @HttpCode(200)
  @Public()
  @RateLimit({ name: 'admin-refresh-ip', limit: 60, windowSeconds: 60 })
  @ApiOperation({ summary: 'Rotate the refresh token and issue a new access token' })
  @ApiOkResponse({ type: RefreshResultDto })
  refresh(@Body() body: RefreshDto, @Req() req: AppRequest): Promise<RefreshResponse> {
    return this.auth.refresh(body.refreshToken, req);
  }

  @Post('logout')
  @HttpCode(204)
  @Public()
  @ApiOperation({ summary: 'Revoke the session behind a refresh token' })
  @ApiNoContentResponse()
  async logout(@Body() body: RefreshDto, @Req() req: AppRequest): Promise<void> {
    await this.auth.logout(body.refreshToken, req);
  }

  @Post('invites/accept')
  @HttpCode(204)
  @Public()
  @RateLimit({ name: 'admin-invite-accept-ip', limit: 10, windowSeconds: 3600 })
  @ApiOperation({ summary: 'Set a password from a single-use invite link' })
  @ApiNoContentResponse()
  async acceptInvite(@Body() body: AcceptInviteDto, @Req() req: AppRequest): Promise<void> {
    await this.auth.acceptInvite(body.token, body.password, req);
  }

  @Get('me')
  @AdminAuth('any-admin')
  @ApiOperation({ summary: 'The signed-in admin, role and permissions' })
  @ApiOkResponse({ type: AdminMeDto })
  me(@Req() req: AppRequest): Promise<AdminMe> {
    return this.auth.me((req.principal as AdminPrincipal).adminId);
  }
}
