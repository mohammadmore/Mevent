import { randomUUID } from 'crypto';
import { HttpError } from './errors.ts';

export interface BackgroundJob {
  id: string;
  type: string;
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  progress: number;
  result?: unknown;
  error?: string;
  createdAt: string;
}

const KEEP_MS = 60 * 60 * 1000;
const jobs = new Map<string, BackgroundJob>();

/** Runs work in this process. Jobs live in memory: a restart loses them. */
export function startJob(type: string, work: (job: BackgroundJob) => Promise<unknown>): BackgroundJob {
  const job: BackgroundJob = {
    id: `job_${randomUUID()}`, type, status: 'RUNNING', progress: 0, createdAt: new Date().toISOString(),
  };
  jobs.set(job.id, job);
  work(job)
    .then((result) => Object.assign(job, { status: 'COMPLETED', progress: 100, result }))
    .catch((err) => {
      console.error(`Job ${type} failed:`, err);
      Object.assign(job, { status: 'FAILED', error: err instanceof HttpError ? err.message : 'کار ناموفق بود. جزئیات در گزارش سرور ثبت شد.' });
    })
    .finally(() => setTimeout(() => jobs.delete(job.id), KEEP_MS).unref());
  return job;
}

export const getJob = (id: string) => jobs.get(id);
