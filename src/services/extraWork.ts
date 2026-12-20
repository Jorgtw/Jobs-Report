export type ExtraWorkPricing = 'FIXED' | 'HOURLY';
export type ExtraWorkStatus = 'PENDING' | 'APPROVED';

export interface ExtraWorkWorker {
  workerId: string;
  hours: number;
  /** Agreed extra compensation, set separately for each worker and intervention. */
  compensation?: number;
}

/** A separately priced variation attached to one work report. */
export interface ExtraWork {
  id: string;
  description: string;
  pricing: ExtraWorkPricing;
  status: ExtraWorkStatus;
  fixedPrice?: number;
  workers: ExtraWorkWorker[];
  hourlyPrice?: number;
}

function amount(value: number | undefined, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1_000_000_000) {
    throw new Error(`Invalid ${field}`);
  }
  return value;
}

/** Revenue only; personnel hours and expenses are accounted for separately. */
export function extraWorkRevenue(extra: ExtraWork): number {
  if (extra.status === 'PENDING') return 0;
  if (extra.status !== 'APPROVED') throw new Error('Invalid extra work status');
  if (extra.pricing === 'FIXED') return Math.round(amount(extra.fixedPrice, 'fixed price') * 100) / 100;
  if (extra.pricing === 'HOURLY') {
    const hours = extraWorkHours(extra);
    const centsPerHour = Math.round(amount(extra.hourlyPrice, 'hourly price') * 100);
    return Math.round(hours * centsPerHour) / 100;
  }
  throw new Error('Invalid extra work pricing');
}

export function extraWorkHours(extra: ExtraWork): number {
  const seen = new Set<string>();
  return extra.workers.reduce((sum, worker) => {
    if (!worker.workerId || seen.has(worker.workerId)) throw new Error('Invalid or duplicate worker');
    seen.add(worker.workerId);
    return sum + amount(worker.hours, 'worker hours');
  }, 0);
}

export function extraWorkCompensation(extra: ExtraWork): number {
  if (extra.status !== 'APPROVED') return 0;
  extraWorkHours(extra);
  return extra.workers.reduce((cents, worker) => cents + Math.round(amount(worker.compensation, 'worker compensation') * 100), 0) / 100;
}

export function totalExtraWorkRevenue(extras: ExtraWork[]): number {
  return extras.reduce((cents, extra) => cents + Math.round(extraWorkRevenue(extra) * 100), 0) / 100;
}

/** Approval requires a description and a complete price, even when it is zero. */
export function canApproveExtraWork(extra: ExtraWork): boolean {
  if (!extra.description.trim()) return false;
  try {
    if (extra.pricing === 'HOURLY' && extraWorkHours(extra) <= 0) return false;
    extraWorkRevenue({ ...extra, status: 'APPROVED' });
    return true;
  } catch {
    return false;
  }
}
