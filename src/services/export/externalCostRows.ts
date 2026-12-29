import type { ReportData } from './ReportEngine';
import type { ReportSummary } from '../../types';
import { adminExcelLabels } from './adminExcelLabels';
import { resolveKey, type Language } from '../../i18n';
import { visitMethodLabel } from '../workerCompensation';
import { extraWorkLabel } from '../extraWork';

export interface ExternalCostRow {
  date: string; supplier: string; worker: string; client: string; project: string; projectId: string;
  description: string; hours: number | null; method: string; rate: number | null; amount: number; check: string;
}
const finite = (n: unknown) => Number.isFinite(Number(n)) ? Number(n) : 0;
export function getExternalCostRows(data: ReportData): ExternalCostRow[] {
 const L = adminExcelLabels(data.language), t=(key:string)=>resolveKey((data.language||'it') as Language,key);
 const fromReport = (r: ReportSummary): ExternalCostRow => {
   const supplier = data.subcontractors?.find(s => s.id === r.subcontractorId);
   const method = r.compensationMethod || 'HOURLY';
   const amount = finite(r.subcontractorCost ?? r.cost);
   const rate = r.isExtraWork ? null : method === 'HOURLY' ? r.hourlyCost ?? null : method === 'PER_UNIT' ? r.unitRate ?? null : r.fixedAmount ?? null;
   const missing = r.extraCompensationUndecided || (!r.isExtraWork && method==='HOURLY' && r.totalHours>0 && amount===0 && !rate);
   const differs = !r.isExtraWork && supplier?.billingType === 'fixed' && method === 'HOURLY';
   return {date:r.date,supplier:supplier?.name || r.subcontractorId || '',worker:r.userName,client:r.clientName,project:r.projectName,projectId:r.projectId,
     description:r.description || '',hours:finite(r.totalHours),
     method:r.isExtraWork ? extraWorkLabel(data.language) : method==='PER_VISIT' ? visitMethodLabel(data.language || 'it') : t(method==='PER_UNIT'?'reports.compensationPerUnit':method==='FIXED_PROJECT'?'reports.compensationFixed':'reports.compensationHourly'),
     rate,amount,check:[L.calculated, missing?L.reviewMissing:'',differs?L.reviewTerms:''].filter(Boolean).join(' | ')};
 };
 const manual=(data.externalCosts||[]).map(c=>({date:c.date,supplier:c.supplierName,worker:'',client:data.clients?.find(x=>x.id===c.clientId)?.name||c.clientId,project:data.projects.find(x=>x.id===c.projectId)?.name||c.projectId,projectId:c.projectId,description:c.description,hours:null,method:'',rate:null,amount:finite(c.amount),check:L.manual}));
 return [...data.summaries.filter(r=>!!r.subcontractorId).map(fromReport),...manual].sort((a,b)=>a.date.localeCompare(b.date)||a.supplier.localeCompare(b.supplier)||a.worker.localeCompare(b.worker));
}
