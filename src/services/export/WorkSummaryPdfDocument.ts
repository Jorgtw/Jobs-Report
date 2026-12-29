import type { ReportBuilderConfig, WorkSession } from './ReportBuilder';
import { getWorkSummaryPdfLabels, pdfLocales, pdfCurrencies } from './workSummaryPdfLabels';

export type WorkSummaryPdfConfig = ReportBuilderConfig & { currency?: string };
type Numeric = number | undefined;
const number = (value: Numeric) => Number.isFinite(value) ? Number(value) : 0;
const sum = (data: WorkSession[], key: string) => data.reduce((total, row) => total + number(row[key]), 0);
const keyFor = (row: WorkSession, index: number) => row.reportId || row.id || String(index);
const reportCount = (data: WorkSession[]) => new Set(data.map(keyFor)).size;
const workerCount = (data: WorkSession[]) => new Set(data.map(row => row.workerId || row.workerName).filter(Boolean)).size;
const statusKey = (status?: string) => {
  switch (status) {
    case undefined: case null: case '': case 'Pending': return 'pending';
    case 'ReadyToInvoice': return 'ready';
    case 'Fatturato': case 'Invoiced': return 'invoiced';
    case 'Pagato': case 'Paid': return 'paid';
    case 'NonBillable': return 'nonBillable';
    default: return 'unknown';
  }
};

export function buildWorkSummaryPdfDocument(data: WorkSession[], config: WorkSummaryPdfConfig) {
  const lang = config.lang || 'it';
  const l = getWorkSummaryPdfLabels(lang);
  const locale = pdfLocales[lang];
  const admin = config.includeEconomicData;
  if (admin && !pdfCurrencies.some(currency => currency === config.currency)) {
    throw new Error(l.chooseCurrency);
  }
  const format = (value: number, digits = 2) => new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits, maximumFractionDigits: 2
  }).format(value);
  const date = (value: string | Date) => {
    const d = value instanceof Date ? value : /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(value + 'T12:00:00') : new Date(value);
    return Number.isNaN(d.getTime()) ? String(value) : new Intl.DateTimeFormat(locale, {
      year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(d);
  };
  const validDates = data.map(row => row.date instanceof Date ? row.date : new Date(row.date + (/^\d{4}-\d{2}-\d{2}$/.test(row.date) ? 'T12:00:00' : '')))
    .filter(d => !Number.isNaN(d.getTime())).sort((a,b) => a.getTime()-b.getTime());
  const period = validDates.length ? date(validDates[0]) + (validDates[0].toDateString() === validDates[validDates.length-1].toDateString() ? '' : ' – ' + date(validDates[validDates.length-1])) : l.unavailable;

  const hours = sum(data, 'hours');
  const personnel = sum(data, 'cost');
  const subcontract = sum(data, 'subcontractorCost');
  // The source provides all expense categories in totalExpenses; do not pretend materials are separately available.
  const expenses = sum(data, 'expenses');
  const directCost = personnel + subcontract + expenses;
  const fixedContracts = new Map<string, number>();
  let hourlyValue = 0, extraValue = 0, missingPrice = false, fixedPresent = false, hourlyPresent = false, approvedExtraPresent = false;
  const extraPending = data.some(row => row.isExtraWork && row.extraWorkStatus !== 'APPROVED');
  const extraUndecided = data.some(row => row.isExtraWork && row.extraCompensationUndecided);
  const extraPresent = data.some(row => row.isExtraWork);

  // BillingEngine already calculated the revenue on each summary row.
  // Never apply a fixed contract price to each worker or present it as earned revenue.
  const rowValues = data.map(row => {
    if (row.isInternal || (row.activityType && row.activityType !== 'work')) return 0;
    if (row.isExtraWork) {
      if (row.extraWorkStatus !== 'APPROVED' || row.revenue == null || !Number.isFinite(row.revenue)) return null;
      extraValue += row.revenue;
      approvedExtraPresent = true;
      return row.revenue;
    }
    const project = row.projectId ? config.projectsPricing?.[row.projectId] : undefined;
    if (project?.isInternal) return 0;
    if (project?.financialAgreement === 'fixed') {
      fixedPresent = true;
      if (row.projectId && number(project.sellingPrice) > 0) fixedContracts.set(row.projectId, number(project.sellingPrice));
      else missingPrice = true;
      return null;
    }
    if (config.projectsPricing && (!project || number(project.sellingPrice) <= 0)) { missingPrice = true; return null; }
    if (row.revenue == null || !Number.isFinite(row.revenue)) { missingPrice = true; return null; }
    hourlyPresent = true;
    hourlyValue += row.revenue;
    return row.revenue;
  });

  const recordedValue = hourlyValue + extraValue;
  const comparable = admin && (hourlyPresent || approvedExtraPresent) && !fixedPresent && !missingPrice && !extraPending && !extraUndecided;
  const margin = recordedValue - directCost;
  const operationalRows = [
    [l.personnel, format(workerCount(data), 0)],
    [l.reports, format(reportCount(data), 0)],
    [l.ordinary, format(sum(data, 'ordinaryHours'), 0)],
    [l.extra, format(sum(data, 'extraHours'), 0)],
    [l.extraWork, format(sum(data, 'extraWorkHours'), 0)],
    [l.night, format(sum(data, 'nightHours'), 0)],
    [l.holiday, format(sum(data, 'holidayHours'), 0)],
    [l.totalHours, format(hours, 0)]
  ];
  const economicRows = admin ? [
    [l.labour, format(personnel)], [l.subcontract, format(subcontract)], [l.expenses, format(expenses)],
    [l.totalCost, format(directCost)],
    [l.workValue, hourlyPresent ? format(hourlyValue) : l.unavailable],
    ...(extraPresent ? [[l.extraValue, approvedExtraPresent ? format(extraValue) : l.unavailable]] : []),
    ...(fixedPresent ? [[l.fixedValue, fixedContracts.size ? format([...fixedContracts.values()].reduce((a,b) => a+b, 0)) : l.unavailable]] : []),
    [l.margin, comparable ? format(margin) : l.unavailable],
    [l.marginPct, comparable && recordedValue > 0 ? format(margin / recordedValue * 100) + '%' : l.unavailable],
    [l.avgCost, hours > 0 && !extraUndecided ? format((personnel+subcontract) / hours) : l.unavailable],
    [l.avgValue, comparable && hours > 0 ? format(recordedValue / hours) : l.unavailable],
    [l.avgMargin, comparable && hours > 0 ? format(margin / hours) : l.unavailable]
  ] : [];
  const statusRows = admin ? ['pending','ready','invoiced','paid','nonBillable','unknown'].map(key => {
    const indexes = data.map((row,i) => statusKey(row.invoiceStatus) === key ? i : -1).filter(i => i !== -1);
    const rows = indexes.map(i => data[i]);
    const values = indexes.map(i => rowValues[i]);
    const amount = values.some(v => v === null) ? l.unavailable : format(values.reduce<number>((total,v) => total + (v ?? 0), 0));
    return [l[key as keyof typeof l], format(reportCount(rows),0), format(sum(rows,'hours'),0), amount];
  }).filter((row,i) => i !== 5 || row[1] !== '0') : [];

  const activityRows = data.map((row,i) => [
    String(i+1), date(row.date), row.clientName || '', row.projectName || '', row.workerName || '',
    row.isExtraWork ? l.extraWork + ' (' + (row.extraWorkStatus === 'APPROVED' ? l.approved : l.pending) + '): ' + String(row.description || '').replace(/^Extra: /, '') : row.description || '',
    format(number(row.ordinaryHours),0), format(number(row.extraHours),0), format(number(row.extraWorkHours),0),
    format(number(row.nightHours),0), format(number(row.holidayHours),0), format(number(row.hours),0)
  ]);
  const costRows = admin ? data.map((row,i) => [
    String(i+1), date(row.date), row.projectName || '', row.workerName || '', row.extraCompensationUndecided ? l.unavailable : format(number(row.cost)),
    row.extraCompensationUndecided ? l.unavailable : format(number(row.subcontractorCost)), format(number(row.expenses)),
    row.extraCompensationUndecided ? l.unavailable : format(number(row.cost)+number(row.subcontractorCost)+number(row.expenses)),
    rowValues[i] === null ? l.unavailable : format(rowValues[i] ?? 0)
  ]) : [];
  const compensationRows = admin ? data.flatMap((row,i) => {
    if (row.isExtraWork || !['PER_UNIT', 'FIXED_PROJECT', 'PER_VISIT'].includes(row.compensationMethod)) return [];
    return [[String(i+1), row.projectName || '', row.workerName || '',
      row.compensationMethod === 'PER_UNIT' ? l.unit : row.compensationMethod === 'PER_VISIT' ? l.perVisit : l.fixedMethod,
      row.compensationMethod === 'PER_UNIT' ? format(number(row.completedQuantity),0) + ' ' + (row.unitName || '') : l.unavailable,
      row.compensationMethod === 'PER_UNIT' ? format(number(row.unitRate)) : l.unavailable,
      row.fixedAmount == null ? l.unavailable : format(number(row.fixedAmount)),
      format(number(row.cost)+number(row.subcontractorCost))]];
  }) : [];

  return {
    lang, l, admin, date: date(new Date()), period, company: config.companyName, companyDetails: config.companyDetails, generatedBy: config.generatedBy,
    currency: admin ? config.currency : undefined, filters: config.filtersApplied,
    operationalRows, economicRows, statusRows, activityRows, costRows, compensationRows,
    notes: admin ? [l.marginNote, ...(fixedPresent ? [l.fixedNote] : []), ...(missingPrice ? [l.missingNote] : []), ...(extraPending ? [l.extraPending] : []), ...(extraUndecided ? [l.extraUndecided] : []), l.statusNote] : [],
    activityTotals: ['', '', '', '', '', l.total, ...['ordinaryHours','extraHours','extraWorkHours','nightHours','holidayHours','hours'].map(key => format(sum(data,key),0))],
    costTotals: admin ? ['', '', '', l.total, format(personnel), format(subcontract), format(expenses), format(directCost), fixedPresent || missingPrice || extraPending ? l.unavailable : format(recordedValue)] : [],
  };
}
