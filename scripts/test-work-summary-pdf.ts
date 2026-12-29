import assert from 'node:assert/strict';
import { buildWorkSummaryPdfDocument } from '../src/services/export/WorkSummaryPdfDocument';
import type { WorkSummaryPdfConfig } from '../src/services/export/WorkSummaryPdfDocument';
import type { WorkSession } from '../src/services/export/ReportBuilder';
import { summaryToWorkSession } from '../src/services/summaryExportData';
import type { ReportSummary } from '../src/types';
import type { Language } from '../src/i18n';

const base: WorkSummaryPdfConfig = {
  companyName: 'Test', generatedBy: 'Admin', filtersApplied: {}, includeEconomicData: true,
  currency: 'DKK', lang: 'en', projectsPricing: { p: { financialAgreement: 'hourly', sellingPrice: 600 } }
};
const raw = {
  id: 'r_main', reportId: 'r', date: '2026-12-29', projectId: 'p', clientName: 'Test client', projectName: 'Sample project',
  userName: 'Worker 1', userId: 'w', description: 'Work', totalHours: 7, personnelCost: 1750, totalExpenses: 0,
  revenue: 4200, activityType: 'work', invoiceStatus: 'ReadyToInvoice'
} as ReportSummary;
const row = summaryToWorkSession(raw);
const value = (rows: string[][], name: string) => rows.find(r => r[0] === name)?.[1];
const model = buildWorkSummaryPdfDocument([row],base);
assert.equal(value(model.economicRows,model.l.totalCost),'1,750.00');
assert.equal(value(model.economicRows,model.l.workValue),'4,200.00');
assert.equal(value(model.economicRows,model.l.margin),'2,450.00');
assert.equal(value(model.economicRows,model.l.marginPct),'58.33%');
assert.equal(value(model.economicRows,model.l.avgMargin),'350.00');
assert.deepEqual(model.statusRows[1],[model.l.ready,'1','7','4,200.00']);
assert.equal(value(model.operationalRows,model.l.reports),'1');
assert.equal(model.period,'29/12/2026');

const second: WorkSession = { ...row, id:'r_aw_1', workerId:'w2', workerName:'Worker 2', hours:3, ordinaryHours:3, cost:0,
  subcontractorCost:400, expenses:50, revenue:1800 };
const multi = buildWorkSummaryPdfDocument([row,second],base);
assert.equal(value(multi.operationalRows,multi.l.reports),'1');
assert.equal(value(multi.operationalRows,multi.l.personnel),'2');
assert.equal(value(multi.economicRows,multi.l.totalCost),'2,200.00');
assert.deepEqual(multi.statusRows[1],[multi.l.ready,'1','10','6,000.00']);
assert.deepEqual(multi.costTotals.slice(4),['1,750.00','400.00','50.00','2,200.00','6,000.00']);

const fixed = buildWorkSummaryPdfDocument([row,second],{
  ...base,projectsPricing:{p:{financialAgreement:'fixed',sellingPrice:10000}}
});
assert.equal(value(fixed.economicRows,fixed.l.fixedValue),'10,000.00');
assert.equal(value(fixed.economicRows,fixed.l.margin),'—');
assert.equal(fixed.statusRows[1][3],'—');
assert.equal(fixed.costRows[0][8],'—');
assert.ok(fixed.notes.includes(fixed.l.fixedNote));

const missing = buildWorkSummaryPdfDocument([row],{...base,projectsPricing:{}});
assert.equal(value(missing.economicRows,missing.l.margin),'—');
assert.ok(missing.notes.includes(missing.l.missingNote));
const supervisor = buildWorkSummaryPdfDocument([row],{...base,includeEconomicData:false,currency:undefined});
assert.equal(supervisor.economicRows.length,0);
assert.equal(supervisor.statusRows.length,0);
assert.equal(supervisor.costRows.length,0);
assert.equal(supervisor.currency,undefined);
assert.throws(() => buildWorkSummaryPdfDocument([row],{...base,currency:undefined}), /currency/);
const zero = buildWorkSummaryPdfDocument([],{...base});
assert.equal(zero.activityRows.length,0);
assert.equal(value(zero.economicRows,zero.l.avgCost),'—');
const internal = buildWorkSummaryPdfDocument([{...row,activityType:'holiday',revenue:0}],base);
assert.equal(internal.costRows[0][8],'0.00');
assert.equal(value(internal.economicRows,internal.l.margin),'—');

const approvedExtra: WorkSession = { ...row, id:'r_extra_1', isExtraWork:true, extraWorkStatus:'APPROVED', extraWorkHours:2, hours:2, ordinaryHours:0, cost:300, revenue:500 };
const extra = buildWorkSummaryPdfDocument([row,approvedExtra],base);
assert.equal(value(extra.operationalRows,extra.l.reports),'1');
assert.equal(value(extra.operationalRows,extra.l.extraWork),'2');
assert.equal(value(extra.economicRows,extra.l.extraValue),'500.00');
assert.equal(value(extra.economicRows,extra.l.margin),'2,650.00');
assert.equal(extra.statusRows[1][3],'4,700.00');
const pendingExtra = buildWorkSummaryPdfDocument([row,{...approvedExtra,extraWorkStatus:'PENDING',extraCompensationUndecided:true,revenue:0,cost:0}],base);
assert.equal(value(pendingExtra.economicRows,pendingExtra.l.margin),'—');
assert.ok(pendingExtra.notes.includes(pendingExtra.l.extraUndecided));
const perVisit = buildWorkSummaryPdfDocument([{...row,compensationMethod:'PER_VISIT',fixedAmount:1750}],base);
assert.equal(perVisit.compensationRows[0][3],perVisit.l.perVisit);

for(const lang of ['it','en','da','es','pl','tr'] as Language[]) {
  const localized = buildWorkSummaryPdfDocument([row],{...base,lang});
  assert.ok(localized.l.title);
  assert.ok(localized.l.confidential);
  assert.equal(localized.activityRows[0].length,12);
  assert.equal(localized.costRows[0].length,9);
  assert.equal(localized.economicRows[0][0],localized.l.labour);
}
console.log('PASS work summary PDF: source values, reconciled costs, distinct reports, statuses, fixed contracts, missing pricing, role restrictions, zero rows, currency, 6 languages.');
