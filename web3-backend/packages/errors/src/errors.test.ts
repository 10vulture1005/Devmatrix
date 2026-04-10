import { describe, it, expect } from 'vitest';
import {
  AppError,
  NotFoundError,
  ForbiddenError,
  UnauthorizedError,
  ConflictError,
  ValidationError,
  RateLimitError,
  BusinessError,
} from '@web3social/errors';

describe('Error Classes', () => {
  describe('AppError', () => {
    it('should create an error with correct properties', () => {
      const error = new AppError('Test error', 'TEST_ERROR', 400, 'testField');
      expect(error.message).toBe('Test error');
      expect(error.code).toBe('TEST_ERROR');
      expect(error.statusCode).toBe(400);
      expect(error.field).toBe('testField');
      expect(error.name).toBe('AppError');
    });

    it('should serialize to JSON correctly', () => {
      const error = new AppError('Test', 'TEST', 400, 'field');
      error.traceId = 'trace-123';
      const json = error.toJSON();

      expect(json.error.code).toBe('TEST');
      expect(json.error.message).toBe('Test');
      expect(json.error.field).toBe('field');
      expect(json.error.trace_id).toBe('trace-123');
    });

    it('should omit optional fields when not provided', () => {
      const error = new AppError('Test', 'TEST', 400);
      const json = error.toJSON();

      expect(json.error.field).toBeUndefined();
      expect(json.error.trace_id).toBeUndefined();
    });
  });

  describe('NotFoundError', () => {
    it('should have status 404', () => {
      const error = new NotFoundError('user', '123');
      expect(error.statusCode).toBe(404);
      expect(error.code).toBe('NOT_FOUND');
      expect(error.message).toContain('user');
      expect(error.message).toContain('123');
    });
  });

  describe('ForbiddenError', () => {
    it('should have status 403', () => {
      const error = new ForbiddenError('delete this resource');
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe('FORBIDDEN');
    });
  });

  describe('UnauthorizedError', () => {
    it('should have status 401 with custom code', () => {
      const error = new UnauthorizedError('Token expired', 'TOKEN_EXPIRED');
      expect(error.statusCode).toBe(401);
      expect(error.code).toBe('TOKEN_EXPIRED');
    });
  });

  describe('ConflictError', () => {
    it('should have status 409', () => {
      const error = new ConflictError('user', 'email');
      expect(error.statusCode).toBe(409);
      expect(error.code).toBe('CONFLICT');
      expect(error.field).toBe('email');
    });
  });

  describe('ValidationError', () => {
    it('should have status 422', () => {
      const error = new ValidationError('username', 'Too short');
      expect(error.statusCode).toBe(422);
      expect(error.code).toBe('VALIDATION_ERROR');
      expect(error.field).toBe('username');
    });
  });

  describe('RateLimitError', () => {
    it('should have status 429 and retryAfterSeconds', () => {
      const error = new RateLimitError(60);
      expect(error.statusCode).toBe(429);
      expect(error.retryAfterSeconds).toBe(60);
      expect(error.code).toBe('RATE_LIMIT_EXCEEDED');
    });
  });

  describe('BusinessError', () => {
    it('should have status 422 with custom code', () => {
      const error = new BusinessError('INSUFFICIENT_FUNDS', 'Not enough funds');
      expect(error.statusCode).toBe(422);
      expect(error.code).toBe('INSUFFICIENT_FUNDS');
    });
  });

  describe('Inheritance', () => {
    it('should all be instances of AppError', () => {
      expect(new NotFoundError('x', '1')).toBeInstanceOf(AppError);
      expect(new ForbiddenError('x')).toBeInstanceOf(AppError);
      expect(new UnauthorizedError('x')).toBeInstanceOf(AppError);
      expect(new ConflictError('x', 'y')).toBeInstanceOf(AppError);
      expect(new ValidationError('x', 'y')).toBeInstanceOf(AppError);
      expect(new RateLimitError(60)).toBeInstanceOf(AppError);
      expect(new BusinessError('x', 'y')).toBeInstanceOf(AppError);
    });

    it('should all be instances of Error', () => {
      expect(new NotFoundError('x', '1')).toBeInstanceOf(Error);
      expect(new BusinessError('x', 'y')).toBeInstanceOf(Error);
    });
  });
});
