import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ErrorCode, FieldError, ProblemDetails, problemType } from '@mm/contracts';
import type { Response } from 'express';
import { ZodValidationException } from 'nestjs-zod';
import { ZodError } from 'zod';
import { AppRequest } from '../http/app-request';
import { AppError } from './app-error';

const STATUS_CODES: Record<number, ErrorCode> = {
  400: 'VALIDATION_FAILED',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'RATE_LIMITED',
  503: 'SERVICE_UNAVAILABLE',
};

/** Turns every error into RFC 9457 problem details. Internal errors never leak stack traces or messages. */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<AppRequest>();
    const res = http.getResponse<Response>();
    const problem = this.toProblem(exception);
    problem.requestId = req.id;

    if (problem.status >= 500) {
      this.logger.error({ err: exception, requestId: req.id }, 'Unhandled error');
    }
    if (exception instanceof AppError && exception.headers) {
      for (const [name, value] of Object.entries(exception.headers)) res.setHeader(name, value);
    }
    res.status(problem.status).type('application/problem+json').json(problem);
  }

  private toProblem(exception: unknown): ProblemDetails {
    if (exception instanceof AppError) {
      return build(
        exception.code,
        exception.status,
        exception.title,
        exception.detail,
        exception.errors,
      );
    }

    if (exception instanceof ZodValidationException) {
      const zodError = exception.getZodError();
      return build(
        'VALIDATION_FAILED',
        400,
        'Some details need fixing',
        'Please check the highlighted fields.',
        zodError instanceof ZodError ? toFieldErrors(zodError) : undefined,
      );
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code = STATUS_CODES[status] ?? (status >= 500 ? 'INTERNAL' : 'CONFLICT');
      const detail = status === HttpStatus.NOT_FOUND ? "We couldn't find that." : undefined;
      return build(code, status, titleFor(code), detail);
    }

    return build('INTERNAL', 500, 'Something went wrong', 'Please try again in a moment.');
  }
}

function build(
  code: ErrorCode,
  status: number,
  title: string,
  detail?: string,
  errors?: FieldError[],
): ProblemDetails {
  return {
    type: problemType(code),
    title,
    status,
    code,
    ...(detail ? { detail } : {}),
    ...(errors && errors.length > 0 ? { errors } : {}),
  };
}

function toFieldErrors(error: ZodError): FieldError[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    code: issue.code,
    message: issue.message,
  }));
}

function titleFor(code: ErrorCode): string {
  return new AppError(code).title;
}
