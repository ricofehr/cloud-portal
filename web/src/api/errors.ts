export class ApiError extends Error {
  readonly code: number;
  readonly status: string;

  constructor(code: number, status: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export function isPermissionDenied(error: unknown): error is ApiError {
  return error instanceof ApiError && error.code === 403;
}

export function isConflict(error: unknown): error is ApiError {
  return error instanceof ApiError && error.code === 409;
}

/** The resource changed since it was read: its fingerprint is no longer current. */
export function isStale(error: unknown): error is ApiError {
  return error instanceof ApiError && error.code === 412;
}

export function isTooManyRequests(error: unknown): error is ApiError {
  return error instanceof ApiError && error.code === 429;
}

export function missingPermission(error: ApiError): string | undefined {
  return /permission "([^"]+)" denied/.exec(error.message)?.[1];
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
