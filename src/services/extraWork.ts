export type ExtraWorkPricing = 'FIXED' | 'HOURLY';
export type ExtraWorkStatus = 'PENDING' | 'APPROVED';

export function extraWorkLabel(language?: string): string {
  const labels: Record<string, string> = { it: 'Lavori extra', en: 'Extra work', es: 'Trabajos adicionales', da: 'Ekstra arbejde', pl: 'Prace dodatkowe', tr: 'Ek işler' };
  return labels[language || 'it'] || labels.en;
}

export function extraCostUndecidedLabel(language?: string): string {
  const labels: Record<string, string> = {
    it: 'Alcuni compensi per lavori extra non sono stati stabiliti: costi e margini sono parziali.',
    en: 'Some extra-work pay is undecided: costs and margins are incomplete.',
    es: 'Algunas compensaciones adicionales no están definidas: costes y márgenes son parciales.',
    da: 'Nogle betalinger for ekstra arbejde er ikke fastlagt: omkostninger og avance er ufuldstændige.',
    pl: 'Część wynagrodzeń za prace dodatkowe nie jest ustalona: koszty i marże są niepełne.',
    tr: 'Bazı ek iş ödemeleri belirlenmedi: maliyetler ve kârlar eksiktir.'
  };
  return labels[language || 'it'] || labels.en;
}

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

/** Additional work is recorded separately from ordinary and overtime hours. */
export function reportExtraHours(extras: ExtraWork[] | undefined, workerId?: string): number {
  return (extras || []).reduce((total, extra) => total + extra.workers.reduce((sum, worker) =>
    sum + (!workerId || worker.workerId === workerId ? amount(worker.hours, 'worker hours') : 0), 0), 0);
}

export function extraWorkCompensation(extra: ExtraWork): number {
  if (extra.status !== 'APPROVED') return 0;
  extraWorkHours(extra);
  return extra.workers.reduce((cents, worker) => cents + Math.round(amount(worker.compensation, 'worker compensation') * 100), 0) / 100;
}

export function totalExtraWorkRevenue(extras: ExtraWork[]): number {
  return extras.reduce((cents, extra) => cents + Math.round(extraWorkRevenue(extra) * 100), 0) / 100;
}

export interface ExtraWorkAllocation {
  workerId: string;
  hours: number;
  revenue: number;
  compensation?: number;
}

/** Allocations sum to the approved extra revenue, including fractional cents. */
export function allocateExtraWork(extra: ExtraWork, fallbackWorkerId: string): ExtraWorkAllocation[] {
  extraWorkHours(extra);
  const workers = extra.workers.length ? extra.workers : [{ workerId: fallbackWorkerId, hours: 0 }];
  const revenueCents = Math.round(extraWorkRevenue(extra) * 100);
  let cumulativeHours = 0;
  let allocatedCents = 0;
  return workers.map((worker, index) => {
    let cents = 0;
    if (extra.status === 'APPROVED' && extra.pricing === 'FIXED') {
      cents = index === 0 ? revenueCents : 0;
    } else if (extra.status === 'APPROVED' && extra.pricing === 'HOURLY') {
      cumulativeHours += worker.hours;
      const cumulativeCents = index === workers.length - 1 ? revenueCents : Math.round(cumulativeHours * Math.round(amount(extra.hourlyPrice, 'hourly price') * 100));
      cents = cumulativeCents - allocatedCents;
      allocatedCents = cumulativeCents;
    }
    return { workerId: worker.workerId, hours: worker.hours, revenue: cents / 100, compensation: 'compensation' in worker ? worker.compensation : undefined };
  });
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
