import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export function requestContextMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const incomingId = req.headers['x-request-id'];
  const requestId =
    typeof incomingId === 'string' && incomingId.trim().length > 0
      ? incomingId.trim().slice(0, 64)
      : crypto.randomUUID();

  req.headers['x-request-id'] = requestId;
  res.setHeader('x-request-id', requestId);
  next();
}
