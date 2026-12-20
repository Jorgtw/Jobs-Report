export type ExtraWorkPricing = 'FIXED' | 'HOURLY';
export type ExtraWorkStatus = 'PENDING' | 'APPROVED';

/** A separately priced variation attached to one work report. */
export interface ExtraWork {
  id: string;
  description: string;
  pricing: ExtraWorkPricing;
  status: ExtraWorkStatus;
  fixedPrice?: number;
  hours?: number;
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
    const hours = amount(extra.hours, 'hours');
    const centsPerHour = Math.round(amount(extra.hourlyPrice, 'hourly price') * 100);
    return Math.round(hours * centsPerHour) / 100;
  }
  throw new Error('Invalid extra work pricing');
}

export function totalExtraWorkRevenue(extras: ExtraWork[]): number {
  return extras.reduce((cents, extra) => cents + Math.round(extraWorkRevenue(extra) * 100), 0) / 100;
}

/** Approval requires a description and a complete price, even when it is zero. */
export function canApproveExtraWork(extra: ExtraWork): boolean {
  if (!extra.description.trim()) return false;
  if (extra.pricing === 'HOURLY' && !(typeof extra.hours === 'number' && extra.hours > 0)) return false;
  try {
    extraWorkRevenue({ ...extra, status: 'APPROVED' });
    return true;
  } catch {
    return false;
  }
}
