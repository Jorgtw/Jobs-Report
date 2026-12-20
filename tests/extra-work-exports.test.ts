import { it } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { DashboardCommesse } from '../src/services/export/templates/DashboardCommesse';
import { BillingAttachment } from '../src/services/export/templates/BillingAttachment';
import { EmployeeSummaryReport } from '../src/services/export/templates/EmployeeSummaryReport';
import { ExtraWorkReport } from '../src/services/export/templates/ExtraWorkReport';
import { WorkSummaryReportBuilder } from '../src/services/export/ReportBuilder';
import { summaryToWorkSession } from '../src/services/summaryExportData';
import { getCatalogT } from '../src/services/export/i18n-catalog';
import type { ReportSummary } from '../src/types';

const base = { id: 'r_main', reportId: 'r', date: '2026-12-02', projectId: 'p', projectName: 'Acme', clientId: 'c', clientName: 'Cliente', userId: 'w', userName: 'Peppe', description: 'Pulizia', totalHours: 8, overtimeHours: 0, totalExpenses: 0, cost: 300, personnelCost: 300, subcontractorCost: 0, revenue: 800, invoiceStatus: 'ReadyToInvoice', createdAt: 0 } as ReportSummary;
const extra = { ...base, id: 'r_extra', description: 'Vetri', isExtraWork: true, extraWorkStatus: 'APPROVED', totalHours: 2, cost: 50, personnelCost: 50, revenue: 500 } as ReportSummary;
const pending = { ...extra, id: 'r_pending', extraWorkStatus: 'PENDING', totalHours: 1, cost: 0, personnelCost: 0, revenue: 0 } as ReportSummary;
const project = { id: 'p', clientId: 'c', name: 'Acme', financialAgreement: 'hourly', sellingPrice: 100 };
const data = { companyName: 'Prova', summaries: [base, extra, pending], projects: [project], workers: [], clients: [{ id: 'c', name: 'Cliente' }], language: 'it' };

it('keeps extra revenue separate from normal hourly revenue in Excel', async () => {
  const workbook = new ExcelJS.Workbook();
  await new DashboardCommesse().render(workbook, data);
  const dash = workbook.getWorksheet(getCatalogT('it').sheetDashboard)!;
  assert.equal(dash.getCell('C5').value, 11);
  assert.equal(dash.getCell('G5').value, 1300);
  await new BillingAttachment().render(workbook, data);
  const billing = workbook.getWorksheet(getCatalogT('it').sheetBilling)!;
  assert.equal(billing.getCell('F5').value, 800);
  assert.equal(billing.getCell('F6').value, 500);
  assert.notEqual(billing.getCell('C7').value, 'Extra: Vetri');
});

it('does not count extra hours at the ordinary project rate in PDF data', () => {
  const document = new WorkSummaryReportBuilder([base, extra, pending].map(summaryToWorkSession), {
    companyName: 'Prova', generatedBy: 'Admin', filtersApplied: {}, includeEconomicData: true,
    projectsPricing: { p: { financialAgreement: 'hourly', sellingPrice: 100 } }, lang: 'it'
  }).build();
  const text = JSON.stringify(document);
  assert.ok(text.includes('1300'));
  assert.ok(!text.includes('1600'));
  assert.ok(text.includes('Extra: Vetri'));
});

it('adds approved extras to the fixed-price billing total', async () => {
  const workbook = new ExcelJS.Workbook();
  await new BillingAttachment().render(workbook, { ...data, projects: [{ ...project, financialAgreement: 'fixed', sellingPrice: 1000 }] });
  const sheet = workbook.getWorksheet(getCatalogT('it').sheetBilling)!;
  assert.equal(sheet.getCell('F5').value, 0);
  assert.equal(sheet.getCell('F6').value, 500);
  assert.deepEqual(sheet.getCell('F7').value, { formula: '1000+SUM(F5:F6)' });
});

it('flags missing extra compensation in exported PDF data', () => {
  const document = new WorkSummaryReportBuilder([summaryToWorkSession({ ...extra, extraCompensationUndecided: true })], {
    companyName: 'Prova', generatedBy: 'Admin', filtersApplied: {}, includeEconomicData: true, lang: 'it'
  }).build();
  assert.ok(JSON.stringify(document).includes('costi e margini sono parziali'));
});

it('keeps extra work hours distinct from ordinary hours in the personnel worksheet', async () => {
  const workbook = new ExcelJS.Workbook();
  await new EmployeeSummaryReport().render(workbook, data);
  const sheet = workbook.getWorksheet(getCatalogT('it').sheetEmpSummary)!;
  assert.equal(sheet.getCell('B5').value, 8);
  assert.equal(sheet.getCell('F5').value, 11);
  assert.equal(sheet.getCell('H5').value, 3);
  await new ExtraWorkReport().render(workbook, { ...data, summaries: [{ ...extra, extraCompensationUndecided: true }] });
  const extrasSheet = workbook.getWorksheet('Lavori extra')!;
  assert.equal(extrasSheet.getCell('H2').value, 'Da stabilire');
});
