import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  customerLoginRequestSchema,
  customerMeSchema,
  customerRegisterRequestSchema,
  customerSessionResponseSchema,
  forgotPasswordRequestSchema,
  refreshRequestSchema,
  refreshResponseSchema,
  resetPasswordRequestSchema,
  verifyEmailRequestSchema,
  type CustomerMe,
  type CustomerSessionResponse,
  type RefreshResponse,
} from '@mm/contracts';
import { createZodDto } from 'nestjs-zod';
import type { AppRequest } from '../../common/http/app-request';
import { byBodyEmail, byIpAndBodyEmail } from '../../common/rate-limit/keys';
import { RateLimit } from '../../common/rate-limit/rate-limit';
import { CustomerAuth, Public } from '../../common/security/auth.decorators';
import type { CustomerPrincipal } from '../../common/security/principal';
import { CustomerAuthService } from './customer-auth.service';

class CustomerRegisterDto extends createZodDto(customerRegisterRequestSchema) {}
class CustomerLoginDto extends createZodDto(customerLoginRequestSchema) {}
class CustomerSessionDto extends createZodDto(customerSessionResponseSchema) {}
class CustomerMeDto extends createZodDto(customerMeSchema) {}
class CustomerRefreshDto extends createZodDto(refreshRequestSchema) {}
class CustomerRefreshResultDto extends createZodDto(refreshResponseSchema) {}
class VerifyEmailDto extends createZodDto(verifyEmailRequestSchema) {}
class ForgotPasswordDto extends createZodDto(forgotPasswordRequestSchema) {}
class ResetPasswordDto extends createZodDto(resetPasswordRequestSchema) {}

/**
 * Customer accounts (docs/PLAN.md §10.1, §10.3, §10.5). The storefront's server calls these and
 * keeps the tokens in httpOnly cookies; browsers never see them.
 */
@ApiTags('Customer auth')
@Controller('store/auth')
export class CustomerAuthController {
  constructor(private readonly auth: CustomerAuthService) {}

  @Post('register')
  @HttpCode(201)
  @Public()
  @RateLimit({ name: 'customer-register-ip', limit: 5, windowSeconds: 3600 })
  @ApiOperation({ summary: 'Create an account and sign in; a confirmation email follows' })
  @ApiCreatedResponse({ type: CustomerSessionDto })
  register(
    @Body() body: CustomerRegisterDto,
    @Req() req: AppRequest,
  ): Promise<CustomerSessionResponse> {
    return this.auth.register(body, req);
  }

  @Post('login')
  @HttpCode(200)
  @Public()
  @RateLimit(
    { name: 'customer-login-ip', limit: 10, windowSeconds: 60 },
    { name: 'customer-login-account', limit: 10, windowSeconds: 900, key: byIpAndBodyEmail },
  )
  @ApiOperation({ summary: 'Email + password sign-in' })
  @ApiOkResponse({ type: CustomerSessionDto })
  login(@Body() body: CustomerLoginDto, @Req() req: AppRequest): Promise<CustomerSessionResponse> {
    return this.auth.login(body, req);
  }

  @Post('refresh')
  @HttpCode(200)
  @Public()
  @RateLimit({ name: 'customer-refresh-ip', limit: 120, windowSeconds: 60 })
  @ApiOperation({ summary: 'Rotate the refresh token and issue a new access token' })
  @ApiOkResponse({ type: CustomerRefreshResultDto })
  refresh(@Body() body: CustomerRefreshDto, @Req() req: AppRequest): Promise<RefreshResponse> {
    return this.auth.refresh(body.refreshToken, req);
  }

  @Post('logout')
  @HttpCode(204)
  @Public()
  @ApiOperation({ summary: 'Revoke the session behind a refresh token' })
  @ApiNoContentResponse()
  async logout(@Body() body: CustomerRefreshDto): Promise<void> {
    await this.auth.logout(body.refreshToken);
  }

  @Post('verify-email')
  @HttpCode(204)
  @Public()
  @RateLimit({ name: 'customer-verify-email-ip', limit: 20, windowSeconds: 3600 })
  @ApiOperation({ summary: 'Confirm an email address from the emailed link' })
  @ApiNoContentResponse()
  async verifyEmail(@Body() body: VerifyEmailDto): Promise<void> {
    await this.auth.verifyEmail(body.token);
  }

  @Post('password/forgot')
  @HttpCode(202)
  @Public()
  @RateLimit(
    { name: 'customer-forgot-ip', limit: 10, windowSeconds: 3600 },
    { name: 'customer-forgot-email', limit: 3, windowSeconds: 3600, key: byBodyEmail },
  )
  @ApiOperation({ summary: 'Email a reset link if an account exists (same answer either way)' })
  @ApiAcceptedResponse()
  async forgotPassword(@Body() body: ForgotPasswordDto): Promise<void> {
    await this.auth.forgotPassword(body.email);
  }

  @Post('password/reset')
  @HttpCode(200)
  @Public()
  @RateLimit({ name: 'customer-reset-ip', limit: 10, windowSeconds: 3600 })
  @ApiOperation({ summary: 'Set a new password from a reset link; signs out other devices' })
  @ApiOkResponse({ type: CustomerSessionDto })
  resetPassword(
    @Body() body: ResetPasswordDto,
    @Req() req: AppRequest,
  ): Promise<CustomerSessionResponse> {
    return this.auth.resetPassword(body, req);
  }
}

/** The signed-in customer. Grows into the account module (profile, addresses, orders). */
@ApiTags('Me')
@Controller('me')
export class MeController {
  constructor(private readonly auth: CustomerAuthService) {}

  @Get()
  @CustomerAuth()
  @ApiOperation({ summary: 'The signed-in customer' })
  @ApiOkResponse({ type: CustomerMeDto })
  me(@Req() req: AppRequest): Promise<CustomerMe> {
    return this.auth.me((req.principal as CustomerPrincipal).customerId);
  }

  @Post('verify-email')
  @HttpCode(202)
  @CustomerAuth()
  @RateLimit({ name: 'customer-verify-resend-ip', limit: 5, windowSeconds: 3600 })
  @ApiOperation({ summary: 'Send a new email confirmation link' })
  @ApiAcceptedResponse()
  async resendVerification(@Req() req: AppRequest): Promise<void> {
    await this.auth.resendVerification((req.principal as CustomerPrincipal).customerId);
  }
}
