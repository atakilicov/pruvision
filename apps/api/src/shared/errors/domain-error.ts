/** Category of a business failure; the HTTP layer maps it to a status code. */
export type DomainErrorKind =
  | 'UNAUTHENTICATED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INVALID'
  | 'FORBIDDEN'
  | 'PRECONDITION_FAILED'
  | 'UNAVAILABLE';

/**
 * Business rule violation raised by services and domain code. Services never
 * throw HTTP exceptions; `code` is stable and part of the API contract.
 */
export class DomainError extends Error {
  constructor(
    readonly kind: DomainErrorKind,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'DomainError';
  }

  static unauthenticated(
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    return new DomainError('UNAUTHENTICATED', code, message, details);
  }

  static unavailable(code: string, message: string) {
    return new DomainError('UNAVAILABLE', code, message);
  }

  static notFound(
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    return new DomainError('NOT_FOUND', code, message, details);
  }

  static conflict(
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    return new DomainError('CONFLICT', code, message, details);
  }

  static invalid(
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    return new DomainError('INVALID', code, message, details);
  }

  static forbidden(
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    return new DomainError('FORBIDDEN', code, message, details);
  }
}
