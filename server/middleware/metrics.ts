import type { RequestHandler } from 'express';

export const metrics = {
  totalRequests: 0,
  successfulRequests: 0,
  failedRequests: 0,
  aiRequestsCount: 0,
  totalLatencyMs: 0,
  startTime: Date.now(),
};

export const metricsMiddleware: RequestHandler = (_req, res, next) => {
  const start = Date.now();
  metrics.totalRequests++;
  res.on('finish', () => {
    metrics.totalLatencyMs += Date.now() - start;
    if (res.statusCode < 400) metrics.successfulRequests++;
    else metrics.failedRequests++;
  });
  next();
};
