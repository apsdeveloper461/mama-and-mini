import { Injectable } from '@nestjs/common';
import { AppError } from '../errors/app-error';
import { AccessTokenVerifier, AdminPrincipal, CustomerPrincipal } from './principal';

/** Placeholder until the auth feature lands: every protected route stays closed. */
@Injectable()
export class DenyAllVerifier implements AccessTokenVerifier {
  async verifyCustomer(): Promise<CustomerPrincipal> {
    throw AppError.unauthenticated();
  }

  async verifyAdmin(): Promise<AdminPrincipal> {
    throw AppError.unauthenticated();
  }
}
