import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({
        error: 'File size exceeds the maximum allowed limit',
        code: 'FILE_TOO_LARGE',
      });
      return;
    }
    res.status(400).json({
      error: err.message,
      code: 'UPLOAD_ERROR',
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  console.error('Unhandled error:', err);
  res.status(500).json({
    error: 'An unexpected internal server error occurred',
    code: 'INTERNAL_ERROR',
  });
}
