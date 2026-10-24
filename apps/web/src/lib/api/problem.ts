/** RFC 9457 body returned by the API for every error (sdd/api-design.md §5). */
export interface Problem {
  status: number;
  code: string;
  title?: string;
  detail?: string;
  details?: Record<string, unknown>;
  errors?: { field: string; code: string; message: string }[];
}

export function toProblem(error: unknown, status: number): Problem {
  if (error && typeof error === 'object' && 'code' in error) return error as Problem;
  return { status, code: status >= 500 ? 'SERVER_ERROR' : 'REQUEST_FAILED' };
}

/** Thrown for failures a page cannot handle itself; error.tsx shows it. */
export class ApiError extends Error {
  constructor(readonly problem: Problem) {
    super(problem.detail ?? `${problem.status} ${problem.code}`);
    this.name = 'ApiError';
  }
}
