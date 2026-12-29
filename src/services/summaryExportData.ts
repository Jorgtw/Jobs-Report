import type { ReportSummary } from '../types';
import type { WorkSession } from './export/ReportBuilder';

export const summaryToWorkSession = (s: ReportSummary & { materialsCost?: number }): WorkSession => ({
  date: s.date,
  id: s.id,
  workerId: s.userId,
  invoiceStatus: s.invoiceStatus,
  activityType: s.activityType,
  isInternal: s.isInternal,
  reportId: s.reportId,
  projectId: s.projectId,
  clientName: s.clientName || '',
  projectName: s.projectName || '',
  workerName: s.userName || '',
  description: s.isExtraWork ? `Extra: ${s.description || ''}` : s.description || '',
  isExtraWork: !!s.isExtraWork,
  extraWorkStatus: s.extraWorkStatus,
  extraCompensationUndecided: s.extraCompensationUndecided,
  extraWorkHours: s.isExtraWork ? s.totalHours || 0 : 0,
  ordinaryHours: s.isExtraWork ? 0 : Math.max(0, (s.totalHours || 0) - (s.overtimeHours || 0) - (s.festiveHours || 0) - (s.nightHours || 0)),
  extraHours: s.overtimeHours || 0,
  nightHours: s.nightHours || 0,
  holidayHours: s.festiveHours || 0,
  hours: s.totalHours || 0,
  cost: s.personnelCost ?? s.cost ?? 0,
  compensationMethod: s.compensationMethod,
  completedQuantity: s.completedQuantity,
  unitRate: s.unitRate,
  unitName: s.unitName,
  fixedAmount: s.fixedCostRecognized ? s.fixedAmount : undefined,
  materialsCost: s.materialsCost || 0,
  subcontractorCost: s.subcontractorCost || 0,
  expenses: s.totalExpenses || 0,
  revenue: s.revenue || 0
});


