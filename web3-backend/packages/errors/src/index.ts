export interface ErrorJSON {
  error: {
    code: string;
    message: string;
    field?: string;
    trace_id?: string;
  };
}

export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly field: string | undefined;
  public traceId: string | undefined;

  constructor(message: string, code: string, statusCode: number, field?: string) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.field = field;
    this.traceId = undefined;
    Error.captureStackTrace(this, this.constructor);
  }

  toJSON(): ErrorJSON {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.field !== undefined ? { field: this.field } : {}),
        ...(this.traceId !== undefined ? { trace_id: this.traceId } : {}),
      },
    };
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string, id: string) {
    super(`${resource} with id '${id}' not found`, 'NOT_FOUND', 404, resource);
  }
}

export class ForbiddenError extends AppError {
  constructor(action: string) {
    super(`You do not have permission to ${action}`, 'FORBIDDEN', 403);
  }
}

export class UnauthorizedError extends AppError {
  constructor(reason: string, code: string = 'UNAUTHORIZED') {
    super(reason, code, 401);
  }
}

export class ConflictError extends AppError {
  constructor(resource: string, field: string) {
    super(`${resource} already exists with this ${field}`, 'CONFLICT', 409, field);
  }
}

export class ValidationError extends AppError {
  constructor(field: string, message: string) {
    super(message, 'VALIDATION_ERROR', 422, field);
  }
}

export class RateLimitError extends AppError {
  public readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super(
      `Rate limit exceeded. Retry after ${retryAfterSeconds} seconds`,
      'RATE_LIMIT_EXCEEDED',
      429,
    );
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class BusinessError extends AppError {
  constructor(code: string, message: string) {
    super(message, code, 422);
  }
}
