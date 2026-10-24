import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { STATUS_CODES } from 'node:http';
import type { Response } from 'express';
import { ClsService } from 'nestjs-cls';
import { DomainError, DomainErrorKind } from '../errors/domain-error.js';
import type { FieldError, ProblemDetails } from './problem-details.js';

const STATUS_BY_KIND: Record<DomainErrorKind, HttpStatus> = {
  UNAUTHENTICATED: HttpStatus.UNAUTHORIZED,
  NOT_FOUND: HttpStatus.NOT_FOUND,
  CONFLICT: HttpStatus.CONFLICT,
  INVALID: HttpStatus.UNPROCESSABLE_ENTITY,
  FORBIDDEN: HttpStatus.FORBIDDEN,
  PRECONDITION_FAILED: HttpStatus.PRECONDITION_FAILED,
  UNAVAILABLE: HttpStatus.SERVICE_UNAVAILABLE,
};

/** Converts every exception into an `application/problem+json` response. */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  constructor(private readonly cls: ClsService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const problem = this.toProblem(exception);
    problem.traceId = this.cls.getId();
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(problem.status)
      .type('application/problem+json')
      .json(problem);
  }

  private toProblem(exception: unknown): ProblemDetails {
    if (exception instanceof DomainError) {
      return {
        ...base(STATUS_BY_KIND[exception.kind], exception.code),
        detail: exception.message,
        ...(exception.details && { details: exception.details }),
      };
    }
    if (exception instanceof HttpException) {
      return fromHttpException(exception);
    }
    this.logger.error(exception);
    return base(HttpStatus.INTERNAL_SERVER_ERROR, 'INTERNAL_ERROR');
  }
}

function base(status: number, code: string): ProblemDetails {
  return {
    type: 'about:blank',
    title: STATUS_CODES[status] ?? 'Error',
    status,
    code,
  };
}

/** Our own HTTP exceptions carry `{ code, message, errors? }`; Nest's built-in ones do not. */
function fromHttpException(exception: HttpException): ProblemDetails {
  const status = exception.getStatus();
  const body = exception.getResponse();
  const fields =
    typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const code =
    typeof fields.code === 'string' ? fields.code : codeFromStatus(status);
  const detail =
    typeof fields.message === 'string' ? fields.message : exception.message;
  const errors = Array.isArray(fields.errors)
    ? (fields.errors as FieldError[])
    : undefined;
  return { ...base(status, code), detail, ...(errors && { errors }) };
}

function codeFromStatus(status: number): string {
  return (STATUS_CODES[status] ?? `HTTP ${status}`)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_');
}
