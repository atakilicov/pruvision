/** RFC 9457 problem details body used for every error response. */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  errors?: FieldError[];
  details?: Record<string, unknown>;
  traceId?: string;
}

export interface FieldError {
  field: string;
  code: string;
  message: string;
}
