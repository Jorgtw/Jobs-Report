import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { utils, write } from 'xlsx';
import ExcelJS from 'exceljs';
import { Language, TranslationKey, resolveKey } from '../i18n';
import { db } from './dbService';
import { supabase } from './supabase';
import { saveAndShareFile } from '../utils/fileDownloader';
import { extraWorkLabel } from './extraWork';

const getApiUrl = (url: string) => {
  if (typeof window !== 'undefined' && (window as any).Capacitor?.isNative) {
    return 'https://jobs-report.vercel.app' + url;
  }
  return url;
};

const localeMap: Record<string, string> = {
  it: 'it-IT',
  en: 'en-US',
  es: 'es-ES',
  pl: 'pl-PL',
  tr: 'tr-TR',
  da: 'da-DK'
};

const getT = (lang: Language) => (key: TranslationKey | string) => resolveKey(lang, key);

export const exportToPDF = async (
  exportRows: any[],
  lang: Language,
  userName: string,
  totals?: { hours: number; cost: number; revenue: number; expenses: number }
) => {
  const t = getT(lang);
  const locale = localeMap[lang] || 'it-IT';
  const doc = new jsPDF('l', 'mm', 'a4');
  const now = new Date().toLocaleString(locale);

  doc.setFontSize(18);
  doc.setTextColor(30, 64, 175);
  doc.text(t('common.workSummary'), 14, 20);

  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(`${t('reports.operator')}: ${userName}`, 14, 28);
  doc.text(`${t('reports.generatedOn')}: ${now}`, 14, 33);

  const NumberFormat = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const tableData = exportRows.map(r => [
    r.date,
    r.clientName,
    r.projectName,
    r.workerName,
    r.description,
    NumberFormat.format(r.hours),
    NumberFormat.format(r.hourlyCost || 0),
    NumberFormat.format(r.cost || 0),
    NumberFormat.format(r.expenses || 0),
    NumberFormat.format(r.hourlyRevenue || 0),
    NumberFormat.format(r.revenue || 0),
    r.paid
  ]);

  const finalHours = totals ? totals.hours : exportRows.reduce((sum, r) => Math.round((sum + r.hours) * 100) / 100, 0);
  const finalCost = totals ? totals.cost : exportRows.reduce((sum, r) => Math.round((sum + (r.cost || 0)) * 100) / 100, 0);
  const finalRevenue = totals ? totals.revenue : exportRows.reduce((sum, r) => Math.round((sum + (r.revenue || 0)) * 100) / 100, 0);
  const finalExpenses = totals ? totals.expenses : exportRows.reduce((sum, r) => Math.round((sum + (r.expenses || 0)) * 100) / 100, 0);

  tableData.push([
    '',
    '',
    '',
    t('reports.grandTotal').toUpperCase(),
    '',
    NumberFormat.format(finalHours),
    '',
    NumberFormat.format(finalCost),
    NumberFormat.format(finalExpenses),
    '',
    NumberFormat.format(finalRevenue),
    ''
  ]);

  autoTable(doc, {
    startY: 40,
    head: [[
      t('reports.date'),
      t('common.clients'),
      t('common.projects'),
      t('common.personnel'),
      t('reports.description'),
      t('common.hours'),
      t('reports.hourlyCost'),
      t('reports.personnelCost'),
      t('common.expenses'),
      t('reports.hourlyRevenue'),
      t('reports.totalRevenue'),
      t('reports.statusLabel')
    ]],
    body: tableData,
    theme: 'grid',
    bodyStyles: { fontSize: 7, cellPadding: 2 },
    didParseCell: function (data) {
      if (data.row.index === tableData.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [240, 240, 240];
      }
    }
  });

  const quantityRows = exportRows.filter(r => r.completedQuantity !== undefined);
  if (quantityRows.length) {
    doc.addPage();
    doc.text(t('reports.completedQuantity'), 14, 18);
    autoTable(doc, { startY: 25, head: [[t('reports.date'), t('common.projects'), t('reports.completedQuantity'), t('reports.unitName')]], body: quantityRows.map(r => [r.date, r.projectName, r.completedQuantity, r.unitName || '']) });
  }
  const cleanSummaryName = t('common.workSummary').replace(/\s+/g, '_');
  const fileName = `JobsReport_${cleanSummaryName}_${new Date().toISOString().split('T')[0]}.pdf`;
  const pdfBlob = doc.output('blob');
  await saveAndShareFile(pdfBlob, fileName, 'application/pdf');
};

export const exportProjectSummaryToPDF = async (
  summaryRows: any[],
  totals: { hours: number; revenue: number },
  lang: Language,
  userName: string
) => {
  const t = getT(lang);
  const locale = localeMap[lang] || 'it-IT';
  const doc = new jsPDF('p', 'mm', 'a4');
  const now = new Date().toLocaleString(locale);

  doc.setFontSize(18);
  doc.setTextColor(30, 64, 175);
  doc.text(t('reports.summaryByProject').toUpperCase(), 14, 20);

  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(`${t('reports.operator')}: ${userName}`, 14, 28);
  doc.text(`${t('reports.generatedOn')}: ${now}`, 14, 33);

  const NumberFormat = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const tableData = summaryRows.map(r => [
    r.clientName,
    r.name,
    NumberFormat.format(r.hours) + ' h',
    NumberFormat.format(r.revenue)
  ]);

  tableData.push([
    '',
    t('reports.grandTotal').toUpperCase(),
    NumberFormat.format(totals.hours) + ' h',
    NumberFormat.format(totals.revenue)
  ]);

  autoTable(doc, {
    startY: 40,
    head: [[
      t('reports.headerClient'),
      t('reports.summaryProjectName'),
      t('reports.totalHoursLabel'),
      t('reports.totalRevenue')
    ]],
    body: tableData,
    theme: 'grid',
    bodyStyles: { fontSize: 8, cellPadding: 3 },
    didParseCell: function (data) {
      if (data.row.index === tableData.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [240, 240, 240];
      }
    }
  });

  const cleanSummaryName = t('reports.summaryByProject').replace(/\s+/g, '_');
  const fileName = `JobsReport_${cleanSummaryName}_${new Date().toISOString().split('T')[0]}.pdf`;
  const pdfBlob = doc.output('blob');
  await saveAndShareFile(pdfBlob, fileName, 'application/pdf');
};


export const exportToExcel = async (exportRows: any[], lang: Language) => {
  try {
    const t = getT(lang);

    let totalHours = 0;
    let totalCost = 0;
    let totalRevenue = 0;
    let totalExpenses = 0;

    const worksheetData = exportRows.map(r => {
      totalHours = Math.round((totalHours + r.hours) * 100) / 100;
      totalCost = Math.round((totalCost + (r.cost || 0)) * 100) / 100;
      totalRevenue = Math.round((totalRevenue + (r.revenue || 0)) * 100) / 100;
      totalExpenses = Math.round((totalExpenses + (r.expenses || 0)) * 100) / 100;

      return {
        [t('reports.date')]: r.date,
        [t('common.clients')]: r.clientName,
        [t('common.projects')]: r.projectName,
        [t('common.personnel')]: r.workerName,
        [t('reports.summarySubcontractorCompany')]: r.subcontractorName || '',
        [t('reports.description')]: r.description,
        [t('common.hours')]: r.hours,
        [t('reports.hourlyCost')]: r.hourlyCost || 0,
        [t('reports.personnelCost')]: r.cost || 0,
        [t('common.expenses')]: r.expenses || 0,
        [t('reports.hourlyRevenue')]: r.hourlyRevenue || 0,
        [t('reports.totalRevenue')]: r.revenue || 0,
        [t('reports.statusLabel')]: r.paid
      };
    });

    worksheetData.push({
      [t('reports.date')]: '',
      [t('common.clients')]: '',
      [t('common.projects')]: '',
      [t('common.personnel')]: t('reports.grandTotal').toUpperCase(),
      [t('reports.summarySubcontractorCompany')]: '',
      [t('reports.description')]: '',
      [t('common.hours')]: totalHours,
      [t('reports.hourlyCost')]: '',
      [t('reports.personnelCost')]: totalCost,
      [t('common.expenses')]: totalExpenses,
      [t('reports.hourlyRevenue')]: '',
      [t('reports.totalRevenue')]: totalRevenue,
      [t('reports.statusLabel')]: ''
    });

    const worksheet = utils.json_to_sheet(worksheetData);

    const range = utils.decode_range(worksheet['!ref'] || 'A1');
    for (let R = range.s.r + 1; R <= range.e.r; ++R) {
      for (let C = 6; C <= 11; ++C) {
        const cell_address = { c: C, r: R };
        const cell_ref = utils.encode_cell(cell_address);
        if (worksheet[cell_ref]) {
          worksheet[cell_ref].t = 'n';
          worksheet[cell_ref].z = '#,##0.00';
        }
      }
    }

    const maxWidths = worksheetData.reduce((acc: any, row: any) => {
      Object.keys(row).forEach((key, i) => {
        const value = row[key] ? row[key].toString() : '';
        const length = value.length > key.length ? value.length : key.length;
        if (!acc[i] || length > acc[i]) acc[i] = length;
      });
      return acc;
    }, []);
    worksheet['!cols'] = maxWidths.map((w: number) => ({ wch: w + 2 }));

    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, worksheet, t('common.workSummary'));
    const quantityRows = exportRows.filter(r => r.completedQuantity !== undefined);
    if (quantityRows.length) {
      utils.book_append_sheet(workbook, utils.aoa_to_sheet([
        [t('reports.date'), t('common.projects'), t('reports.completedQuantity'), t('reports.unitName')],
        ...quantityRows.map(r => [r.date, r.projectName, r.completedQuantity, r.unitName || ''])
      ]), t('reports.completedQuantity').slice(0, 31));
    }

    const cleanSummaryName = t('common.workSummary').replace(/\s+/g, '_');
    const fileName = `JobsReport_${cleanSummaryName}_${new Date().toISOString().split('T')[0]}.xlsx`;
    const excelBuffer = write(workbook, { bookType: 'xlsx', type: 'array' });
    await saveAndShareFile(excelBuffer, fileName, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  } catch (err: any) {
    console.error("Excel export error:", err);
    const alertMsg = lang === 'it' ? "Errore scaricando l'Excel: " :
                    (lang === 'es' ? "Error al descargar el Excel: " :
                    (lang === 'pl' ? "Błąd podczas pobierania programu Excel: " :
                    (lang === 'tr' ? "Excel indirilirken hata oluştu: " :
                    (lang === 'da' ? "Fejl under download af Excel: " :
                    "Error downloading Excel: "))));
    alert(alertMsg + err.message);
  }
};

export interface WorkerExportRow {
  completedQuantity?: number;
  unitName?: string;
  date: string;
  dateFormatted: string;
  clientName: string;
  projectName: string;
  description: string;
  ordinaryHours: number;
  overtimeHours: number;
  festiveHours: number;
  nightHours: number;
  extraWorkHours?: number;
  totalHours: number;
}

const workerExportI18n: Record<string, {
  title: string;
  worker: string;
  period: string;
  company: string;
  generatedOn: string;
  date: string;
  client: string;
  project: string;
  description: string;
  ordinary: string;
  overtime: string;
  festive: string;
  night: string;
  total: string;
  grandTotal: string;
  page: string;
  of: string;
}> = {
  it: {
    title: 'REPORT DIPENDENTE',
    worker: 'Dipendente',
    period: 'Periodo',
    company: 'Azienda',
    generatedOn: 'Generato il',
    date: 'Data',
    client: 'Cliente',
    project: 'Progetto/Cantiere',
    description: 'Descrizione',
    ordinary: 'Ordinarie',
    overtime: 'Straordinarie',
    festive: 'Festive',
    night: 'Notturne',
    total: 'Totale',
    grandTotal: 'TOTALE GENERALE',
    page: 'Pagina',
    of: 'di'
  },
  en: {
    title: 'EMPLOYEE REPORT',
    worker: 'Employee',
    period: 'Period',
    company: 'Company',
    generatedOn: 'Generated on',
    date: 'Date',
    client: 'Client',
    project: 'Project/Site',
    description: 'Description',
    ordinary: 'Ordinary',
    overtime: 'Overtime',
    festive: 'Festive',
    night: 'Night',
    total: 'Total',
    grandTotal: 'GRAND TOTAL',
    page: 'Page',
    of: 'of'
  },
  da: {
    title: 'MEDARBEJDER RAPPORT',
    worker: 'Medarbejder',
    period: 'Periode',
    company: 'Virksomhed',
    generatedOn: 'Genereret den',
    date: 'Dato',
    client: 'Kunde',
    project: 'Projekt/Byggeplads',
    description: 'Beskrivelse',
    ordinary: 'Normal',
    overtime: 'Overtid',
    festive: 'Helligdag',
    night: 'Nat',
    total: 'I alt',
    grandTotal: 'SAMLET TOTAL',
    page: 'Side',
    of: 'af'
  },
  es: {
    title: 'INFORME DE EMPLEADO',
    worker: 'Empleado',
    period: 'Período',
    company: 'Empresa',
    generatedOn: 'Generado el',
    date: 'Fecha',
    client: 'Cliente',
    project: 'Proyecto/Obra',
    description: 'Descripción',
    ordinary: 'Ordinarias',
    overtime: 'Extras',
    festive: 'Festivas',
    night: 'Nocturnas',
    total: 'Total',
    grandTotal: 'TOTAL GENERAL',
    page: 'Página',
    of: 'de'
  },
  pl: {
    title: 'RAPORT PRACOWNIKA',
    worker: 'Pracownik',
    period: 'Okres',
    company: 'Firma',
    generatedOn: 'Wygenerowano dnia',
    date: 'Data',
    client: 'Klient',
    project: 'Projekt/Budowa',
    description: 'Opis',
    ordinary: 'Standardowe',
    overtime: 'Nadgodziny',
    festive: 'Świąteczne',
    night: 'Nocne',
    total: 'Suma',
    grandTotal: 'SUMA CAŁKOWITA',
    page: 'Strona',
    of: 'z'
  },
  tr: {
    title: 'ÇALIŞAN RAPORU',
    worker: 'Çalışan',
    period: 'Dönem',
    company: 'Şirket',
    generatedOn: 'Oluşturulma tarihi',
    date: 'Tarih',
    client: 'Müşteri',
    project: 'Proje/Şantiye',
    description: 'Açıklama',
    ordinary: 'Normal',
    overtime: 'Fazla mesai',
    festive: 'Tatil',
    night: 'Gece',
    total: 'Toplam',
    grandTotal: 'GENEL TOPLAM',
    page: 'Sayfa',
    of: '/'
  }
};

export const exportWorkerToPDF = async (
  rows: WorkerExportRow[],
  lang: Language,
  userName: string,
  periodText?: string,
  companyName?: string
) => {
  const h = workerExportI18n[lang] || workerExportI18n.it;
  const locale = localeMap[lang] || 'it-IT';
  const cleanUserName = userName.trim();
  const doc = new jsPDF('l', 'mm', 'a4');
  if (typeof (doc as any).setCharSpace === 'function') {
    (doc as any).setCharSpace(0);
  }
  const now = new Date().toLocaleString(locale);

  // --- Title & Header ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(32, 62, 108); // #203E6C
  if (typeof (doc as any).setCharSpace === 'function') {
    (doc as any).setCharSpace(0);
  }
  doc.text(h.title, 14, 16);
  if (typeof (doc as any).setCharSpace === 'function') {
    (doc as any).setCharSpace(0);
  }

  // --- Subtitle: Dipendente | Periodo | Azienda ---
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105); // #475569
  const subtitle = `${h.worker}: ${cleanUserName}   |   ${h.period}: ${periodText || '---'}   |   ${h.company}: ${companyName || '---'}`;
  doc.text(subtitle, 14, 23);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184); // #94A3B8
  doc.text(`${h.generatedOn}: ${now}`, 14, 28);

  const NumberFormat = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const formatHours = (hours: number) => hours === 0 ? '' : NumberFormat.format(hours) + ' h';

  const sortedRows = [...rows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const totalOrdinary = sortedRows.reduce((sum, r) => sum + r.ordinaryHours, 0);
  const totalOvertime = sortedRows.reduce((sum, r) => sum + r.overtimeHours, 0);
  const totalFestive = sortedRows.reduce((sum, r) => sum + r.festiveHours, 0);
  const totalNight = sortedRows.reduce((sum, r) => sum + r.nightHours, 0);
  const totalExtraWork = sortedRows.reduce((sum, r) => sum + (r.extraWorkHours || 0), 0);
  const grandTotal = sortedRows.reduce((sum, r) => sum + r.totalHours, 0);

  const tableData = sortedRows.map(r => [
    r.dateFormatted,
    r.clientName,
    r.projectName,
    r.description,
    formatHours(r.ordinaryHours),
    formatHours(r.overtimeHours),
    formatHours(r.festiveHours),
    formatHours(r.nightHours),
    formatHours(r.totalHours),
    formatHours(r.extraWorkHours || 0)
  ]);

  tableData.push([
    '',
    '',
    '',
    h.grandTotal,
    formatHours(totalOrdinary),
    formatHours(totalOvertime),
    formatHours(totalFestive),
    formatHours(totalNight),
    formatHours(grandTotal),
    formatHours(totalExtraWork)
  ]);

  autoTable(doc, {
    startY: 32,
    head: [[
      h.date,
      h.client,
      h.project,
      h.description,
      h.ordinary,
      h.overtime,
      h.festive,
      h.night,
      h.total,
      extraWorkLabel(lang)
    ]],
    body: tableData,
    theme: 'grid',
    headStyles: {
      fillColor: [142, 169, 214], // #8EA9D6
      textColor: [32, 62, 108],   // #203E6C
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
      valign: 'middle'
    },
    bodyStyles: {
      fontSize: 8,
      cellPadding: 2,
      textColor: [30, 41, 59] // #1E293B
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 22 },
      1: { halign: 'left', cellWidth: 36 },
      2: { halign: 'left', cellWidth: 38 },
      3: { halign: 'left', cellWidth: 'auto' },
      4: { halign: 'right', cellWidth: 19 },
      5: { halign: 'right', cellWidth: 22 },
      6: { halign: 'right', cellWidth: 17 },
      7: { halign: 'right', cellWidth: 17 },
      8: { halign: 'right', cellWidth: 18, fontStyle: 'bold' },
      9: { halign: 'right', cellWidth: 20 }
    },
    didParseCell: function (data) {
      if (data.section === 'body' && data.row.index === tableData.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [217, 225, 242]; // #D9E1F2
        data.cell.styles.textColor = [32, 62, 108];   // #203E6C
      }
    }
  });

  const quantityRows = sortedRows.filter(r => r.completedQuantity !== undefined);
  if (quantityRows.length) {
    const t = getT(lang);
    doc.addPage();
    doc.text(t('reports.completedQuantity'), 14, 18);
    autoTable(doc, { startY: 25, head: [[h.date, h.project, t('reports.completedQuantity'), t('reports.unitName')]],
      body: quantityRows.map(r => [r.dateFormatted, r.projectName, r.completedQuantity ?? 0, r.unitName || '']),
      styles: { fontSize: 9 }, theme: 'grid' });
  }
  // Count pages only after the complete table has been laid out.
  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page);
    doc.setCharSpace(0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`${h.page} ${page} ${h.of} ${pageCount}`, doc.internal.pageSize.getWidth() - 20, doc.internal.pageSize.getHeight() - 8, { align: 'right' });
  }

  const cleanNameForFile = cleanUserName.replace(/\s+/g, '_');
  const todayStr = new Date().toISOString().split('T')[0];
  const fileName = `JobsReport_Ore_${cleanNameForFile}_${todayStr}.pdf`;
  const pdfBlob = doc.output('blob');
  await saveAndShareFile(pdfBlob, fileName, 'application/pdf');
};

export const exportWorkerToExcel = async (
  rows: WorkerExportRow[],
  lang: Language,
  userName: string,
  periodText?: string,
  companyName?: string
) => {
  try {
    const h = workerExportI18n[lang] || workerExportI18n.it;
    const cleanUserName = userName.trim();

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'JobsReport';
    workbook.lastModifiedBy = cleanUserName;
    workbook.created = new Date();
    workbook.modified = new Date();

    const sheetName = 'Rapportino Ore';
    const worksheet = workbook.addWorksheet(sheetName, {
      views: [{ state: 'frozen', xSplit: 0, ySplit: 4, activeCell: 'A5', showGridLines: true }]
    });

    // Setup column definitions & widths
    worksheet.columns = [
      { key: 'date', width: 13 },
      { key: 'client', width: 24 },
      { key: 'project', width: 26 },
      { key: 'description', width: 42 },
      { key: 'ordinary', width: 14 },
      { key: 'overtime', width: 15 },
      { key: 'festive', width: 12 },
      { key: 'night', width: 12 },
      { key: 'total', width: 12 },
      { key: 'extraWork', width: 18 }
    ];

    // --- ROW 1: Header Title ---
    worksheet.mergeCells('A1:J1');
    const r1 = worksheet.getRow(1);
    r1.height = 28; // ~34px
    const c1 = worksheet.getCell('A1');
    c1.value = h.title;
    c1.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF203E6C' }
    };
    c1.font = {
      name: 'Arial',
      size: 18,
      bold: true,
      color: { argb: 'FFFFFFFF' }
    };
    c1.alignment = { horizontal: 'center', vertical: 'middle' };

    // --- ROW 2: Subtitle Info ---
    worksheet.mergeCells('A2:J2');
    const r2 = worksheet.getRow(2);
    r2.height = 22; // ~26px
    const c2 = worksheet.getCell('A2');
    const subtitleText = `${h.worker}: ${cleanUserName}   |   ${h.period}: ${periodText || '---'}   |   ${h.company}: ${companyName || '---'}`;
    c2.value = subtitleText;
    c2.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF203E6C' }
    };
    c2.font = {
      name: 'Arial',
      size: 11,
      italic: true,
      color: { argb: 'FFFFFFFF' }
    };
    c2.alignment = { horizontal: 'center', vertical: 'middle' };

    // --- ROW 3: Thin separator ---
    const r3 = worksheet.getRow(3);
    r3.height = 8;

    // --- ROW 4: Column Headers ---
    const r4 = worksheet.getRow(4);
    r4.height = 24;
    const headerLabels = [
      h.date,
      h.client,
      h.project,
      h.description,
      h.ordinary,
      h.overtime,
      h.festive,
      h.night,
      h.total,
      extraWorkLabel(lang)
    ];

    headerLabels.forEach((label, idx) => {
      const cell = r4.getCell(idx + 1);
      cell.value = label;
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF8EA9D6' }
      };
      cell.font = {
        name: 'Arial',
        size: 10.5,
        bold: true,
        color: { argb: 'FF203E6C' }
      };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFB0C4DE' } },
        bottom: { style: 'thin', color: { argb: 'FF203E6C' } },
        left: { style: 'thin', color: { argb: 'FFB0C4DE' } },
        right: { style: 'thin', color: { argb: 'FFB0C4DE' } }
      };
    });

    // AutoFilter on row 4
    worksheet.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4, column: 10 }
    };

    // Sort rows chronologically
    const sortedRows = [...rows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

    let totalOrdinary = 0;
    let totalOvertime = 0;
    let totalFestive = 0;
    let totalNight = 0;
    let totalExtraWork = 0;
    let grandTotal = 0;

    // --- DATA ROWS (Row 5 onwards) ---
    sortedRows.forEach((item, index) => {
      const rowNum = 5 + index;
      const row = worksheet.getRow(rowNum);
      row.height = 20;

      totalOrdinary += item.ordinaryHours;
      totalOvertime += item.overtimeHours;
      totalFestive += item.festiveHours;
      totalNight += item.nightHours;
      totalExtraWork += item.extraWorkHours || 0;
      grandTotal += item.totalHours;

      // Parse Date for true Excel Date
      let dateVal: Date | string = item.dateFormatted;
      if (item.date && item.date.includes('-')) {
        const [y, m, d] = item.date.split('-').map(Number);
        if (y && m && d) {
          dateVal = new Date(Date.UTC(y, m - 1, d));
        }
      }

      // Col 1: Date
      const cellDate = row.getCell(1);
      cellDate.value = dateVal;
      if (dateVal instanceof Date) {
        cellDate.numFmt = 'dd/mm/yyyy';
      }
      cellDate.alignment = { horizontal: 'center', vertical: 'middle' };

      // Col 2: Client
      const cellClient = row.getCell(2);
      cellClient.value = item.clientName || '---';
      cellClient.alignment = { horizontal: 'left', vertical: 'middle' };

      // Col 3: Project
      const cellProj = row.getCell(3);
      cellProj.value = item.projectName || '---';
      cellProj.alignment = { horizontal: 'left', vertical: 'middle' };

      // Col 4: Description
      const cellDesc = row.getCell(4);
      cellDesc.value = item.description || '';
      cellDesc.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

      // Col 5: Ordinary
      const cellOrd = row.getCell(5);
      cellOrd.value = item.ordinaryHours;
      cellOrd.numFmt = '#,##0.0 "h";-#,##0.0 "h";;@';
      cellOrd.alignment = { horizontal: 'right', vertical: 'middle' };

      // Col 6: Overtime
      const cellOvt = row.getCell(6);
      cellOvt.value = item.overtimeHours;
      cellOvt.numFmt = '#,##0.0 "h";-#,##0.0 "h";;@';
      cellOvt.alignment = { horizontal: 'right', vertical: 'middle' };

      // Col 7: Festive
      const cellFst = row.getCell(7);
      cellFst.value = item.festiveHours;
      cellFst.numFmt = '#,##0.0 "h";-#,##0.0 "h";;@';
      cellFst.alignment = { horizontal: 'right', vertical: 'middle' };

      // Col 8: Night
      const cellNgt = row.getCell(8);
      cellNgt.value = item.nightHours;
      cellNgt.numFmt = '#,##0.0 "h";-#,##0.0 "h";;@';
      cellNgt.alignment = { horizontal: 'right', vertical: 'middle' };

      // Col 9: Total
      const cellTot = row.getCell(9);
      cellTot.value = item.totalHours;
      cellTot.numFmt = '#,##0.0 "h";-#,##0.0 "h";;@';
      cellTot.alignment = { horizontal: 'right', vertical: 'middle' };

      const extraWorkCell = row.getCell(10);
      extraWorkCell.value = item.extraWorkHours || 0;
      extraWorkCell.numFmt = '#,##0.0 "h";-#,##0.0 "h";;@';
      extraWorkCell.alignment = { horizontal: 'right', vertical: 'middle' };

      // Common styling for data cells
      for (let c = 1; c <= 10; c++) {
        const cell = row.getCell(c);
        cell.font = { name: 'Arial', size: 10, color: { argb: 'FF1E293B' } };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
        };
      }
    });

    // --- TOTAL ROW ---
    const totalRowNum = 5 + sortedRows.length;
    const totalRow = worksheet.getRow(totalRowNum);
    totalRow.height = 24;

    totalRow.getCell(1).value = null;
    totalRow.getCell(2).value = null;
    totalRow.getCell(3).value = null;

    const totalDescCell = totalRow.getCell(4);
    totalDescCell.value = h.grandTotal;
    totalDescCell.alignment = { horizontal: 'right', vertical: 'middle' };

    const totalsData = [
      { col: 5, val: Math.round(totalOrdinary * 100) / 100 },
      { col: 6, val: Math.round(totalOvertime * 100) / 100 },
      { col: 7, val: Math.round(totalFestive * 100) / 100 },
      { col: 8, val: Math.round(totalNight * 100) / 100 },
      { col: 9, val: Math.round(grandTotal * 100) / 100 },
      { col: 10, val: Math.round(totalExtraWork * 100) / 100 }
    ];

    totalsData.forEach(td => {
      const cell = totalRow.getCell(td.col);
      cell.value = td.val;
      cell.numFmt = '#,##0.0 "h";-#,##0.0 "h";;@';
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    });

    for (let c = 1; c <= 10; c++) {
      const cell = totalRow.getCell(c);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFD9E1F2' }
      };
      cell.font = {
        name: 'Arial',
        size: 10.5,
        bold: true,
        color: { argb: 'FF203E6C' }
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF203E6C' } },
        bottom: { style: 'double', color: { argb: 'FF203E6C' } },
        left: { style: 'thin', color: { argb: 'FFB0C4DE' } },
        right: { style: 'thin', color: { argb: 'FFB0C4DE' } }
      };
    }

    // --- Page Setup for Professional Printing ---
    worksheet.pageSetup = {
      orientation: 'landscape',
      paperSize: 9, // A4
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.4,
        right: 0.4,
        top: 0.5,
        bottom: 0.5,
        header: 0.3,
        footer: 0.3
      }
    };

    const quantityRows = rows.filter(r => r.completedQuantity !== undefined);
    if (quantityRows.length) {
      const t = getT(lang);
      const quantities = workbook.addWorksheet(t('reports.completedQuantity').slice(0, 31));
      quantities.addRow([h.date, h.project, t('reports.completedQuantity'), t('reports.unitName')]);
      quantityRows.forEach(r => quantities.addRow([r.dateFormatted, r.projectName, r.completedQuantity ?? 0, r.unitName || '']));
      quantities.columns.forEach(c => { c.width = 25; });
      quantities.getRow(1).font = { bold: true };
    }
    const cleanNameForFile = cleanUserName.replace(/\s+/g, '_');
    const todayStr = new Date().toISOString().split('T')[0];
    const fileName = `JobsReport_Ore_${cleanNameForFile}_${todayStr}.xlsx`;

    const buffer = await workbook.xlsx.writeBuffer();
    await saveAndShareFile(buffer, fileName, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  } catch (err: any) {
    console.error("Worker Excel export error:", err);
    const alertMsg = lang === 'it' ? "Errore scaricando l'Excel: " :
                    (lang === 'es' ? "Error al descargar el Excel: " :
                    (lang === 'pl' ? "Błąd podczas pobierania programu Excel: " :
                    (lang === 'tr' ? "Excel indirilirken hata oluştu: " :
                    (lang === 'da' ? "Fejl under download af Excel: " :
                    "Error downloading Excel: "))));
    alert(alertMsg + err.message);
  }
};

export const generateCompliancePDF = async (
  report: any,
  photos: string[],
  signature: string,
  lang: Language
) => {
  console.log('[DEBUG-PDF] 1. Ingresso in generateCompliancePDF()', { reportId: report?.id, photosCount: photos?.length, hasSignature: !!signature });
  const t = getT(lang);
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentW = pageW - margin * 2;
  const locale = localeMap[lang] || 'it-IT';
  const now = new Date();
  const dateStr = now.toLocaleDateString(locale, { day: '2-digit', month: 'long', year: 'numeric' });
  const timeStr = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });

  const formatDateEU = (isoDate: string) => {
    if (!isoDate) return '---';
    const parts = isoDate.split('-');
    if (parts.length === 3) {
      if (lang === 'en') return `${parts[1]}/${parts[2]}/${parts[0]}`;
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return isoDate;
  };
  const reportDateEU = formatDateEU(report.date);

  doc.setFillColor(30, 64, 175);
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('COMPLIANCE REPORT', margin, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`${dateStr}  •  ${timeStr}`, margin, 19);
  doc.text(`#${(report.id || '').substring(0, 8).toUpperCase()}`, pageW - margin, 19, { align: 'right' });

  let y = 34;
  const hasCompanyData = report.companyName || report.companyAddress || report.companyPhone || report.companyEmail;
  if (hasCompanyData) {
    doc.setFillColor(248, 250, 252);
    doc.rect(0, y - 2, pageW, 26, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(report.companyName || '', margin, y + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const addrParts = [report.companyAddress, report.companyCity, report.companyCountry].filter(Boolean).join(', ');
    if (addrParts) doc.text(addrParts, margin, y + 11);
    const contactParts = [
      report.companyPhone ? `Tel: ${report.companyPhone}` : '',
      report.companyEmail ? `Email: ${report.companyEmail}` : '',
      report.companyVat ? `P.IVA/CVR: ${report.companyVat}` : '',
    ].filter(Boolean).join('   ');
    if (contactParts) doc.text(contactParts, margin, y + 17);
    y += 30;
  } else {
    y += 6;
  }

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 6;

  const drawLabelValue = (label: string, value: string, x: number, yPos: number, maxW = 88) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(label.toUpperCase(), x, yPos);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    const lines = doc.splitTextToSize(value || '---', maxW);
    doc.text(lines, x, yPos + 5);
    return yPos + 5 + lines.length * 5;
  };

  drawLabelValue(t('reports.date'), reportDateEU, margin, y);
  drawLabelValue(t('common.clients'), report.clientName || '---', margin, y + 14);
  drawLabelValue(t('common.projects'), report.projectName || '---', margin + contentW / 2, y);
  if (report.projectAddress) drawLabelValue(t('projects.address'), report.projectAddress, margin + contentW / 2, y + 14);
  y += 32;

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 64, 175);
  doc.text(t('reports.descriptionOfWork').toUpperCase(), margin, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  const descLines = doc.splitTextToSize(report.description || '---', contentW);
  doc.text(descLines, margin, y);
  y += descLines.length * 5 + 6;

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 64, 175);
  doc.text(t('reports.workTeam').toUpperCase(), margin, y);
  y += 4;

  const mainHours = report.manualTotalHours !== undefined && report.manualTotalHours !== null
    ? Number(report.manualTotalHours)
    : Number(report.totalHours) || 0;

  const teamRows: any[] = [[report.userName || '---', `${mainHours.toFixed(2)} h`]];
  let totalTeamHours = mainHours;

  (report.additionalWorkers || []).forEach((aw: any) => {
    const hours = aw.manualTotalHours !== undefined && aw.manualTotalHours !== null
      ? Number(aw.manualTotalHours)
      : Number(aw.totalHours) || 0;
    totalTeamHours += hours;
    teamRows.push([aw.personName || '---', `${hours.toFixed(2)} h`]);
  });

  autoTable(doc, {
    startY: y,
    head: [[t('reports.workerCol'), t('common.hours')]],
    body: teamRows,
    foot: [[t('reports.totalTeamHours').toUpperCase(), `${totalTeamHours.toFixed(2)} h`]],
    theme: 'grid',
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontSize: 8, fontStyle: 'bold', cellPadding: 2 },
    bodyStyles: { fontSize: 9, cellPadding: 2, textColor: [30, 41, 59] },
    footStyles: { fillColor: [241, 245, 249], textColor: [30, 64, 175], fontSize: 9, fontStyle: 'bold', cellPadding: 2 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 140 },
      1: { cellWidth: 42, halign: 'center' },
    }
  });

  y = (doc as any).lastAutoTable.finalY + 8;

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 6;

  // Render satisfaction question (Soddisfatto del servizio svolto)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 64, 175);
  doc.text(t('reports.complianceSatisfactionDeclaration').toUpperCase(), margin, y);

  // Draw Yes / No checkboxes
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);

  // Yes checkbox
  const yesBoxX = margin + 85;
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.3);
  doc.rect(yesBoxX, y - 3, 3.5, 3.5); // box
  if (report.satisfaction === 'yes') {
    doc.setFont('helvetica', 'bold');
    doc.text('X', yesBoxX + 0.8, y - 0.3);
  }
  doc.setFont('helvetica', 'normal');
  doc.text(t('common.yes').toUpperCase(), yesBoxX + 5.5, y);

  // No checkbox
  const noBoxX = yesBoxX + 25;
  doc.rect(noBoxX, y - 3, 3.5, 3.5); // box
  if (report.satisfaction === 'no') {
    doc.setFont('helvetica', 'bold');
    doc.text('X', noBoxX + 0.8, y - 0.3);
  }
  doc.setFont('helvetica', 'normal');
  doc.text(t('common.no').toUpperCase(), noBoxX + 5.5, y);

  y += 8;

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 6;

  const sigW = contentW * 0.6;
  const sigH = 34;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 64, 175);
  doc.text(t('reports.clientSignature').toUpperCase(), margin, y);
  y += 4;

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.5);
  doc.roundedRect(margin, y, sigW, sigH, 2, 2);
  if (signature) {
    doc.addImage(signature, 'PNG', margin + 2, y + 2, sigW - 4, sigH - 4);
  }

  y += sigH + 4;
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, margin + sigW, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(`${report.clientName || 'Cliente'}  —  ${reportDateEU}`, margin, y + 4);

  if (photos && photos.length > 0) {
    doc.addPage();

    doc.setFillColor(30, 64, 175);
    doc.rect(0, 0, pageW, 20, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(t('reports.photoEvidence').toUpperCase(), margin, 13);

    const photoSpacing = 6;
    const photoW = (contentW - photoSpacing) / 2;
    const photoH = 90;
    let currentY = 30;

    for (let i = 0; i < Math.min(2, photos.length); i++) {
        const xPos = margin + i * (photoW + photoSpacing);
        try {
            doc.addImage(photos[i], 'JPEG', xPos, currentY, photoW, photoH);
            doc.setFontSize(7);
            doc.setTextColor(148, 163, 184);
            doc.text(`Photo #${i + 1}`, xPos, currentY + photoH + 4);
        } catch (_) { }
    }

    if (photos.length >= 3) {
        currentY += photoH + 15;
        const bottomPhotoW = contentW * 0.8;
        const bottomPhotoH = 100;
        const centerX = margin + (contentW - bottomPhotoW) / 2;
        try {
            doc.addImage(photos[2], 'JPEG', centerX, currentY, bottomPhotoW, bottomPhotoH);
            doc.text(`Photo #3`, centerX, currentY + bottomPhotoH + 4);
        } catch (_) { }
    }
  }

  const totalPages = doc.internal.pages.length - 1;
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    const footerY = doc.internal.pageSize.getHeight() - 7;
    const compFooter = report.companyName ? `${report.companyName}  •  ` : '';
    doc.text(`${compFooter}JobsReport  •  ${report.projectName}  •  ${dateStr}`, margin, footerY);
    doc.text(`${i} / ${totalPages}`, pageW - margin, footerY, { align: 'right' });
  }

  const fileName = `Compliance_${reportDateEU.replace(/\//g, '-')}_${(report.projectName || 'Report').replace(/\s+/g, '_')}.pdf`;
  const pdfBlob = doc.output('blob');
  await saveAndShareFile(pdfBlob, fileName, 'application/pdf');
  return pdfBlob;
};

export const sendComplianceReportEmail = async (
  report: any,
  pdfBlob: Blob,
  adminEmails: string[],
  reportDateEU: string
) => {
  if (!adminEmails || adminEmails.length === 0) return;
  const emailsToNotify = adminEmails.filter(Boolean);
  if (emailsToNotify.length === 0) return;

  try {
    const fileName = `Compliance_${reportDateEU.replace(/\//g, '-')}_${(report.projectName || 'Report').replace(/\s+/g, '_')}.pdf`;
    let signedUrl = '';

    const compId = report.companyId || (report as any).company_id || db.getCompanyIdSafe();
    if (!compId) throw new Error("Missing companyId for storage upload");
    const storagePath = `${compId}/reports/${fileName}`;
    await db.uploadFile('compliance-reports', storagePath, pdfBlob);
    signedUrl = await db.getSignedUrl('compliance-reports', storagePath, 604800);

    await fetch(getApiUrl('/api/sendComplianceEmail'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: emailsToNotify,
        subject: `[JobsReport] Compliance Report — ${report.projectName} — ${reportDateEU}`,
        companyName: report.companyName || '',
        projectName: report.projectName || '',
        clientName: report.clientName || '',
        date: report.date || '',
        totalHours: report.totalHours || '0', // Adjust if needed
        userName: report.userName || '',
        pdfUrl: signedUrl,
      }),
    });
  } catch (e) {
    console.error('Storage upload or Email notification failed:', e);
    throw e;
  }
};

export const exportReportExcel = async (companyId: string, filters: any, lang: Language) => {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (!token) {
      throw new Error("Sessione non valida o scaduta. Per favore effettua nuovamente il login.");
    }

    const cleanedFilters = Object.fromEntries(
      Object.entries(filters).filter(([_, v]) => v !== undefined && v !== null && v !== '')
    );

    const queryParams = new URLSearchParams({
      companyId,
      token,
      lang,
      ...cleanedFilters
    });

    const response = await fetch(getApiUrl(`/api/export-excel?${queryParams.toString()}`), {
      method: 'GET',
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({ error: 'Errore generico del server' }));
      throw new Error(errData.error || `Errore HTTP: ${response.status}`);
    }

    const blob = await response.blob();
    const fileName = `JobsReport_Direzionale_${new Date().toISOString().split('T')[0]}.xlsx`;
    await saveAndShareFile(blob, fileName, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  } catch (err: any) {
    console.error("Backend Excel export error:", err);
    const alertMsg = lang === 'it' ? "Errore scaricando il report Excel: " :
                    (lang === 'es' ? "Error al descargar el Excel: " :
                    (lang === 'pl' ? "Błąd podczas pobierania programu Excel: " :
                    (lang === 'tr' ? "Excel indirilirken hata oluştu: " :
                    (lang === 'da' ? "Fejl under download af Excel: " :
                    "Error downloading Excel: "))));
    alert(alertMsg + (err.message || ""));
  }
};

// --- BILLING REPORTS EXPORTS ---

export const exportInvoiceToPDF = async (
  reports: any[],
  client: any,
  project: any,
  lang: Language
) => {
  const locale = localeMap[lang] || 'it-IT';
  const doc = new jsPDF('p', 'mm', 'a4');
  const NumberFormat = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const reportNumber = `ALL-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

  doc.setFontSize(20);
  doc.setTextColor(30, 64, 175);
  doc.text(`Allegato Fatturazione`, 14, 20);

  doc.setFontSize(12);
  doc.setTextColor(50);
  doc.text(`Allegato N°: ${reportNumber}`, 14, 30);
  doc.text(`Data Emissione: ${new Date().toLocaleDateString(locale)}`, 14, 36);

  doc.text(`Cliente: ${client?.name || ''}`, 14, 46);
  if (client?.vatNumber) {
    doc.text(`P.IVA: ${client.vatNumber}`, 14, 52);
  }
  if (project) {
    doc.text(`Progetto: ${project.name}`, 14, 58);
  }

  // Dettagli Interventi
  doc.setFontSize(14);
  doc.text(`Dettaglio Interventi`, 14, 70);

  const tableData: any[] = [];

  let totalHoursSum = 0;
  let totalMatsSum = 0;
  let totalExpSum = 0;

  reports.forEach((r: any) => {
    let mats = 0;
    let exp = 0;
    r.expenses?.forEach((e: any) => {
      // Per V1: tutte le spese vengono sommate in base al tipo (o tutto in extra se non distinguiamo)
      // Senza category, sommiamo tutto in "Altre spese" per semplicità
      exp += Number(e.amount) || 0;
    });

    let hours = r.totalHours || 0;
    r.additionalWorkers?.forEach((aw: any) => {
      hours += aw.totalHours || 0;
    });

    totalHoursSum += hours;
    totalMatsSum += mats;
    totalExpSum += exp;

    tableData.push([
      new Date(r.date).toLocaleDateString(locale),
      r.description || '',
      NumberFormat.format(r.ordinaryHours || 0),
      NumberFormat.format((r.overtimeHours || 0) + (r.festiveHours || 0) + (r.nightHours || 0)),
      NumberFormat.format(exp),
      '', // Tariffa Oraria (vuoto per compilazione manuale)
      ''  // Totale (vuoto per compilazione manuale)
    ]);
  });

  autoTable(doc, {
    startY: 75,
    head: [['Data', 'Descrizione', 'Ore Ord.', 'Ore Extra', 'Spese', 'Tariffa', 'Totale']],
    body: tableData,
    theme: 'grid',
    headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255] },
    styles: { fontSize: 9, cellPadding: 3 },
  });

  const finalY = (doc as any).lastAutoTable.finalY + 15;

  doc.setFontSize(12);
  doc.setTextColor(30, 64, 175);
  doc.text(`Riepilogo Totali`, 14, finalY);

  doc.setTextColor(50);
  doc.text(`Totale Ore: ${NumberFormat.format(totalHoursSum)}`, 14, finalY + 8);
  // doc.text(`Totale Materiali: € ${NumberFormat.format(totalMatsSum)}`, 14, finalY + 14);
  doc.text(`Totale Spese: ${NumberFormat.format(totalExpSum)}`, 14, finalY + 14);

  const fileName = `${reportNumber}.pdf`;
  const pdfBlob = doc.output('blob');
  await saveAndShareFile(pdfBlob, fileName, 'application/pdf');
};

export const exportInvoiceToExcel = async (
  reports: any[],
  client: any,
  project: any,
  lang: Language
) => {
  const locale = localeMap[lang] || 'it-IT';

  const rows = [];
  const reportNumber = `ALL-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

  rows.push(['Allegato N°', reportNumber]);
  rows.push(['Data Emissione', new Date().toLocaleDateString(locale)]);
  rows.push(['Cliente', client?.name || '']);
  if (client?.vatNumber) {
    rows.push(['P.IVA', client.vatNumber]);
  }
  if (project) {
    rows.push(['Progetto', project.name]);
  }
  rows.push([]);

  rows.push(['Data', 'Cliente', 'Progetto', 'Descrizione', 'Ore Ord.', 'Ore Extra', 'Spese', 'Tariffa Oraria', 'Totale Riga']);

  let totalHoursSum = 0;
  let totalMatsSum = 0;
  let totalExpSum = 0;

  reports.forEach((r: any) => {
    let mats = 0;
    let exp = 0;
    r.expenses?.forEach((e: any) => {
      exp += Number(e.amount) || 0;
    });

    let hours = r.totalHours || 0;
    r.additionalWorkers?.forEach((aw: any) => {
      hours += aw.totalHours || 0;
    });

    totalHoursSum += hours;
    totalMatsSum += mats;
    totalExpSum += exp;

    rows.push([
      new Date(r.date).toLocaleDateString(locale),
      client?.name || '',
      project?.name || '',
      r.description || '',
      r.ordinaryHours || 0,
      (r.overtimeHours || 0) + (r.festiveHours || 0) + (r.nightHours || 0),
      exp,
      '', // Tariffa Oraria (vuota)
      ''  // Totale Riga (vuota)
    ]);
  });

  rows.push([]);
  rows.push(['Riepilogo']);
  rows.push(['Totale Ore', totalHoursSum]);
  rows.push(['Totale Spese', totalExpSum]);

  const ws = utils.aoa_to_sheet(rows);
  const wb = utils.book_new();
  utils.book_append_sheet(wb, ws, "Allegato");
  const fileName = `Allegato_Interventi.xlsx`;
  const excelBuffer = write(wb, { bookType: 'xlsx', type: 'array' });
  await saveAndShareFile(excelBuffer, fileName, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
};

export const generateInterventionPDF = async (
  reports: any[],
  project: any,
  client: any,
  companyDetails: any,
  personnel: any[],
  modalData: {
    description: string;
    notes: string;
    isCompleted: boolean | null;
    satisfaction: 'yes' | 'no' | null;
    photos: string[];
    signature: string;
    technicianConfirmed?: boolean;
    technicianName?: string;
  },
  lang: Language
) => {
  const t = getT(lang);
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentW = pageW - margin * 2;
  const locale = localeMap[lang] || 'it-IT';
  const now = new Date();
  const dateStr = now.toLocaleDateString(locale, { day: '2-digit', month: 'long', year: 'numeric' });
  const timeStr = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });

  const formatDateEU = (isoDate: string) => {
    if (!isoDate) return '---';
    const parts = isoDate.split('-');
    if (parts.length === 3) {
      if (lang === 'en') return `${parts[1]}/${parts[2]}/${parts[0]}`;
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return isoDate;
  };

  const sortedDates = reports.map(r => r.date).filter(Boolean).sort();
  const minDateStr = sortedDates[0] ? formatDateEU(sortedDates[0]) : '---';
  const maxDateStr = sortedDates[sortedDates.length - 1] ? formatDateEU(sortedDates[sortedDates.length - 1]) : '---';
  const periodStr = minDateStr === maxDateStr ? minDateStr : `${minDateStr} — ${maxDateStr}`;

  // Header Banner
  doc.setFillColor(79, 70, 229);
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text((t('reports.interventionReport') || 'RAPPORTO INTERVENTO').toUpperCase(), margin, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`${dateStr}  •  ${timeStr}`, margin, 19);
  doc.text(`#INT-${(project?.id || '').substring(0, 6).toUpperCase()}`, pageW - margin, 19, { align: 'right' });

  let y = 34;

  const hasCompanyData = companyDetails && (companyDetails.name || companyDetails.address || companyDetails.phone || companyDetails.email);
  if (hasCompanyData) {
    const headerTop = y;
    const logo = companyDetails.logoData?.startsWith('data:image/jpeg;base64,') ? companyDetails.logoData : '';
    if (logo) {
      try {
        const props = doc.getImageProperties(logo);
        const ratio = Math.min(35 / props.width, 22 / props.height);
        doc.addImage(logo, 'JPEG', pageW - margin - props.width * ratio, headerTop - 2, props.width * ratio, props.height * ratio);
      } catch (error) { console.warn('Company logo could not be added', error); }
    }
    const width = logo ? contentW - 42 : contentW;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    const nameLines = doc.splitTextToSize(companyDetails.name || '---', width);
    doc.text(nameLines, margin, y);
    y += nameLines.length * 5 + 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    const addrParts = [companyDetails.address, companyDetails.city, companyDetails.country].filter(Boolean).join(', ');
    const contactParts = [
      companyDetails.phone ? `Tel: ${companyDetails.phone}` : '',
      companyDetails.email ? `Email: ${companyDetails.email}` : '',
      companyDetails.vatNumber ? `P.IVA/CVR: ${companyDetails.vatNumber}` : '',
    ].filter(Boolean).join('   ');
    for (const value of [addrParts, contactParts]) {
      if (value) {
        const lines = doc.splitTextToSize(value, width);
        doc.text(lines, margin, y);
        y += lines.length * 4 + 1;
      }
    }
    y = Math.max(y + 5, headerTop + 26);
  } else {
    y += 6;
  }

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 6;

  const drawLabelValue = (label: string, value: string, x: number, yPos: number, maxW = 88) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(label.toUpperCase(), x, yPos);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    const lines = doc.splitTextToSize(value || '---', maxW);
    doc.text(lines, x, yPos + 5);
    return yPos + 5 + lines.length * 5;
  };

  drawLabelValue(t('reports.workPeriod') || 'Periodo Lavori', periodStr, margin, y);
  drawLabelValue(t('common.clients') || 'Cliente', client?.name || '---', margin, y + 14);
  drawLabelValue(t('common.projects') || 'Progetto', project?.name || '---', margin + contentW / 2, y);
  if (project?.address) drawLabelValue(t('projects.address') || 'Indirizzo', project.address, margin + contentW / 2, y + 14);
  y += 32;

  // Description
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(79, 70, 229);
  doc.text((t('reports.interventionDescription') || 'Descrizione Intervento').toUpperCase(), margin, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  const descLines = doc.splitTextToSize(modalData.description || project?.description || '---', contentW);
  doc.text(descLines, margin, y);
  y += descLines.length * 5 + 6;

  // Completed tasks belong to individual reports, not the shared project checklist.
  const taskRows = reports.flatMap(r => (Array.isArray(r.completedActivities) ? r.completedActivities : [])
    .filter((item: any) => item && typeof item.text === 'string' && item.text.trim())
    .map((item: any) => [formatDateEU(r.date), item.text.trim()]));
  reports.forEach(r => (r.extraWork || []).forEach((extra: any) => taskRows.push([formatDateEU(r.date), `Extra: ${extra.description}`])));
  if (taskRows.length > 0) {
    const labels: Record<string, string> = {
      it: 'Attività svolte', en: 'Completed activities', es: 'Actividades realizadas',
      da: 'Udførte opgaver', pl: 'Wykonane zadania', tr: 'Tamamlanan görevler'
    };
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [[t('reports.date'), labels[lang] || labels.en]],
      body: taskRows,
      theme: 'grid',
      headStyles: { fillColor: [79, 70, 229], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
      columnStyles: { 0: { cellWidth: 30 }, 1: { cellWidth: 152 } }
    });
    y = (doc as any).lastAutoTable.finalY + 8;
    if (y > doc.internal.pageSize.getHeight() - 40) {
      doc.addPage();
      y = 20;
    }
  }

  // Team Personnel Hours Breakdown per Date + Worker
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(79, 70, 229);
  doc.text((t('reports.workTeam') || 'Squadra di Lavoro').toUpperCase(), margin, y);
  y += 4;

  const sortedReports = [...reports].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const teamTableData: any[] = [];
  let sumOrd = 0, sumEx = 0, sumF = 0, sumN = 0, sumExtraWork = 0, sumTot = 0;
  let lastDate = '';
  const formatHoursVal = (val: number) => (val > 0 ? `${val.toFixed(2)} h` : '-');

  sortedReports.forEach(r => {
    const dateFormatted = formatDateEU(r.date);

    const mainName = personnel?.find(u => u.id === r.userId)?.name || r.userName || t('reports.mainWorker');
    const mainTot = r.manualTotalHours !== undefined && r.manualTotalHours !== null
      ? Number(r.manualTotalHours)
      : Number(r.totalHours) || 0;
    const mainEx = Number(r.overtimeHours) || 0;
    const mainF = Number(r.festiveHours) || 0;
    const mainN = Number(r.nightHours) || 0;
    const mainOrd = (r as any).ordinaryHours !== undefined && (r as any).ordinaryHours !== null
      ? Number((r as any).ordinaryHours)
      : Math.max(0, mainTot - mainEx - mainF - mainN);

    sumOrd += mainOrd;
    sumEx += mainEx;
    sumF += mainF;
    sumN += mainN;
    sumTot += mainTot;

    const displayDateMain = dateFormatted !== lastDate ? dateFormatted : '';
    if (dateFormatted !== lastDate) lastDate = dateFormatted;

    teamTableData.push([
      displayDateMain,
      mainName,
      formatHoursVal(mainOrd),
      formatHoursVal(mainEx),
      formatHoursVal(mainF),
      formatHoursVal(mainN),
      '-',
      formatHoursVal(mainTot)
    ]);

    (r.additionalWorkers || []).forEach((aw: any) => {
      const awName = aw.personName || personnel?.find(u => u.id === aw.userId)?.name || '---';
      const awTot = aw.manualTotalHours !== undefined && aw.manualTotalHours !== null
        ? Number(aw.manualTotalHours)
        : Number(aw.totalHours) || 0;
      const awEx = Number(aw.overtimeHours) || 0;
      const awF = Number(aw.festiveHours) || 0;
      const awN = Number(aw.nightHours) || 0;
      const awOrd = aw.ordinaryHours !== undefined && aw.ordinaryHours !== null
        ? Number(aw.ordinaryHours)
        : Math.max(0, awTot - awEx - awF - awN);

      sumOrd += awOrd;
      sumEx += awEx;
      sumF += awF;
      sumN += awN;
      sumTot += awTot;

      const displayDateAw = dateFormatted !== lastDate ? dateFormatted : '';
      if (dateFormatted !== lastDate) lastDate = dateFormatted;

      teamTableData.push([
        displayDateAw,
        awName,
        formatHoursVal(awOrd),
        formatHoursVal(awEx),
        formatHoursVal(awF),
        formatHoursVal(awN),
        '-',
        formatHoursVal(awTot)
      ]);
    });
    (r.extraWork || []).forEach((extra: any) => (extra.workers || []).forEach((worker: any) => {
      const hours = Number(worker.hours) || 0;
      sumExtraWork += hours;
      sumTot += hours;
      const name = personnel?.find(u => u.id === worker.workerId)?.name || '---';
      teamTableData.push(['', name, '-', '-', '-', '-', formatHoursVal(hours), formatHoursVal(hours)]);
    }));
  });

  autoTable(doc, {
    startY: y,
    head: [[
      t('reports.headerDate') || 'Data',
      t('reports.workerCol') || 'Collaboratore',
      t('reports.ordinaryHours') || 'Ordinarie',
      t('reports.headerExtra') || 'Extra',
      t('reports.headerFestive') || 'Festive',
      t('reports.headerNight') || 'Notturne',
      extraWorkLabel(lang),
      t('common.hours') || 'Totale'
    ]],
    body: teamTableData,
    foot: [[
      '',
      (t('reports.totalTeamHours') || 'TOTALE SQUADRA').toUpperCase(),
      formatHoursVal(sumOrd),
      formatHoursVal(sumEx),
      formatHoursVal(sumF),
      formatHoursVal(sumN),
      formatHoursVal(sumExtraWork),
      formatHoursVal(sumTot)
    ]],
    theme: 'grid',
    headStyles: { fillColor: [79, 70, 229], textColor: 255, fontSize: 8, fontStyle: 'bold', cellPadding: 2 },
    bodyStyles: { fontSize: 8.5, cellPadding: 2, textColor: [30, 41, 59] },
    footStyles: { fillColor: [241, 245, 249], textColor: [79, 70, 229], fontSize: 8.5, fontStyle: 'bold', cellPadding: 2 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 20 },
      1: { cellWidth: 42 },
      2: { cellWidth: 18, halign: 'center' },
      3: { cellWidth: 18, halign: 'center' },
      4: { cellWidth: 18, halign: 'center' },
      5: { cellWidth: 18, halign: 'center' },
      6: { cellWidth: 23, halign: 'center' },
      7: { cellWidth: 25, halign: 'center' }
    }
  });

  y = (doc as any).lastAutoTable.finalY + 8;

  // Materials & Expenses Section (NO PRICES, NO COSTS)
  const allExpenses: any[] = [];
  reports.forEach(r => {
    if (r.expenses && r.expenses.length > 0) {
      r.expenses.forEach((exp: any) => {
        allExpenses.push(exp);
      });
    }
  });

  if (allExpenses.length > 0) {
    const hasKm = allExpenses.some((exp: any) => (exp.type === 'KM' || Number(exp.km) > 0));

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageW - margin, y);
    y += 6;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(79, 70, 229);
    doc.text((t('reports.expensesAndMaterials') || 'Materiali / Spese').toUpperCase(), margin, y);
    y += 4;

    const expenseHead = hasKm
      ? [[
          t('reports.category') || 'Categoria',
          t('reports.description') || 'Descrizione',
          t('reports.kmShort') || 'Km'
        ]]
      : [[
          t('reports.category') || 'Categoria',
          t('reports.description') || 'Descrizione'
        ]];

    const expenseTableData = allExpenses.map((exp: any) => {
      let catLabel = exp.type || 'CANTIERE';
      if (exp.type === 'CANTIERE') catLabel = t('reports.expenseCantiere') || 'Spesa Cantiere';
      else if (exp.type === 'RIMBORSO') catLabel = t('reports.expenseRimborso') || 'Rimborso Personale';
      else if (exp.type === 'KM') catLabel = t('reports.expenseKm') || 'Trasferta (KM)';

      if (hasKm) {
        const kmText = (exp.type === 'KM' || exp.km) && Number(exp.km) > 0 ? `${exp.km} Km` : '---';
        return [
          catLabel,
          exp.description || exp.notes || '---',
          kmText
        ];
      } else {
        return [
          catLabel,
          exp.description || exp.notes || '---'
        ];
      }
    });

    const expenseColumnStyles: any = hasKm
      ? {
          0: { cellWidth: 50 },
          1: { cellWidth: 102 },
          2: { cellWidth: 30, halign: 'center' as const }
        }
      : {
          0: { cellWidth: 50 },
          1: { cellWidth: 132 }
        };

    autoTable(doc, {
      startY: y,
      head: expenseHead,
      body: expenseTableData,
      theme: 'grid',
      headStyles: { fillColor: [79, 70, 229], textColor: 255, fontSize: 8, fontStyle: 'bold', cellPadding: 2 },
      bodyStyles: { fontSize: 8.5, cellPadding: 2, textColor: [30, 41, 59] },
      columnStyles: expenseColumnStyles
    });

    y = (doc as any).lastAutoTable.finalY + 8;
  }

  // Final Notes Section
  if (modalData.notes && modalData.notes.trim().length > 0) {
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageW - margin, y);
    y += 6;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(79, 70, 229);
    doc.text((t('reports.interventionFinalNotes') || 'Note Finali').toUpperCase(), margin, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    const noteLines = doc.splitTextToSize(modalData.notes, contentW);
    doc.text(noteLines, margin, y);
    y += noteLines.length * 4.5 + 6;
  }

  // Intervention Completed & Satisfaction Section
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(79, 70, 229);
  doc.text((t('reports.interventionCompleted') || 'Intervento Concluso').toUpperCase(), margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);

  const yesBoxX = margin + 65;
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.3);
  doc.rect(yesBoxX, y - 3, 3.5, 3.5);
  if (modalData.isCompleted === true) {
    doc.setFont('helvetica', 'bold');
    doc.text('X', yesBoxX + 0.8, y - 0.3);
  }
  doc.setFont('helvetica', 'normal');
  doc.text((t('common.yes') || 'SÌ').toUpperCase(), yesBoxX + 5.5, y);

  const noBoxX = yesBoxX + 25;
  doc.rect(noBoxX, y - 3, 3.5, 3.5);
  if (modalData.isCompleted === false) {
    doc.setFont('helvetica', 'bold');
    doc.text('X', noBoxX + 0.8, y - 0.3);
  }
  doc.setFont('helvetica', 'normal');
  doc.text((t('common.no') || 'NO').toUpperCase(), noBoxX + 5.5, y);

  y += 7;

  // Client Satisfaction Line
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(79, 70, 229);
  doc.text((t('reports.satisfiedWithIntervention') || "SODDISFATTO DELL'INTERVENTO").toUpperCase(), margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);

  const satYesBoxX = margin + 65;
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.3);
  doc.rect(satYesBoxX, y - 3, 3.5, 3.5);
  if (modalData.satisfaction === 'yes') {
    doc.setFont('helvetica', 'bold');
    doc.text('X', satYesBoxX + 0.8, y - 0.3);
  }
  doc.setFont('helvetica', 'normal');
  doc.text((t('common.yes') || 'SÌ').toUpperCase(), satYesBoxX + 5.5, y);

  const satNoBoxX = satYesBoxX + 25;
  doc.rect(satNoBoxX, y - 3, 3.5, 3.5);
  if (modalData.satisfaction === 'no') {
    doc.setFont('helvetica', 'bold');
    doc.text('X', satNoBoxX + 0.8, y - 0.3);
  }
  doc.setFont('helvetica', 'normal');
  doc.text((t('common.no') || 'NO').toUpperCase(), satNoBoxX + 5.5, y);

  y += 8;

  // Signature and technician confirmation
  if (modalData.signature) {
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 6;

  const sigW = contentW * 0.55;
  const sigH = 30;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(79, 70, 229);
  doc.text((t('reports.clientSignature') || 'Firma Cliente').toUpperCase(), margin, y);
  y += 4;

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.5);
  doc.roundedRect(margin, y, sigW, sigH, 2, 2);
  if (modalData.signature) {
    doc.addImage(modalData.signature, 'PNG', margin + 2, y + 2, sigW - 4, sigH - 4);
  }

  y += sigH + 4;
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, margin + sigW, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(`${client?.name || 'Cliente'}  —  ${maxDateStr}`, margin, y + 4);
  }
  if (modalData.technicianConfirmed) {
    y += 9;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    const confirmation = `${t('reports.interventionTechnicianPdf')}: ${modalData.technicianName || '---'}`;
    doc.text(doc.splitTextToSize(confirmation, contentW), margin, y);
  }

  // Photos Section (dedicated page at the end if photos present)
  if (modalData.photos && modalData.photos.length > 0) {
    doc.addPage();

    // Top Header Banner for Photos Page
    doc.setFillColor(79, 70, 229);
    doc.rect(0, 0, pageW, 20, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text((t('reports.interventionPhotoDoc') || "DOCUMENTAZIONE FOTOGRAFICA DELL'INTERVENTO").toUpperCase(), margin, 13);

    const photoY = 28;
    const pageH = doc.internal.pageSize.getHeight();
    const availableH = pageH - photoY - 20;
    const photoCount = Math.min(modalData.photos.length, 3);

    // Helper to render photo with aspect ratio preserved ("contain" fit & centered inside box)
    const addImageContain = (photoBase64: string, boxX: number, boxY: number, boxW: number, boxH: number) => {
      try {
        const props = doc.getImageProperties(photoBase64);
        const imgAspect = props.width / props.height;
        const boxAspect = boxW / boxH;

        let renderW = boxW;
        let renderH = boxH;

        if (boxAspect > imgAspect) {
          renderH = boxH;
          renderW = boxH * imgAspect;
        } else {
          renderW = boxW;
          renderH = boxW / imgAspect;
        }

        const renderX = boxX + (boxW - renderW) / 2;
        const renderY = boxY + (boxH - renderH) / 2;

        doc.addImage(photoBase64, 'JPEG', renderX, renderY, renderW, renderH, undefined, 'FAST');
      } catch (err) {
        console.error('Error rendering PDF image:', err);
      }
    };

    if (photoCount === 1) {
      const maxW = contentW;
      const maxH = availableH - 10;
      addImageContain(modalData.photos[0], margin, photoY, maxW, maxH);
    } else if (photoCount === 2) {
      const maxW = contentW;
      const maxH = (availableH - 12) / 2;
      addImageContain(modalData.photos[0], margin, photoY, maxW, maxH);
      addImageContain(modalData.photos[1], margin, photoY + maxH + 8, maxW, maxH);
    } else if (photoCount === 3) {
      const topH = (availableH - 12) * 0.52;
      const botH = (availableH - 12) * 0.48;
      const botW = (contentW - 6) / 2;

      addImageContain(modalData.photos[0], margin, photoY, contentW, topH);
      addImageContain(modalData.photos[1], margin, photoY + topH + 6, botW, botH);
      addImageContain(modalData.photos[2], margin + botW + 6, photoY + topH + 6, botW, botH);
    }
  }

  // Footer
  const totalPages = doc.internal.pages.length - 1;
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    const footerY = doc.internal.pageSize.getHeight() - 7;
    const compFooter = companyDetails?.name ? `${companyDetails.name}  •  ` : '';
    doc.text(`${compFooter}JobsReport  •  ${project?.name || 'Rapporto Intervento'}  •  ${dateStr}`, margin, footerY);
    doc.text(`${i} / ${totalPages}`, pageW - margin, footerY, { align: 'right' });
  }

  const cleanProjName = (project?.name || 'Intervento').replace(/\s+/g, '_');
  const fileName = `Rapporto_Intervento_${periodStr.replace(/\//g, '-').replace(/\s+—\s+/g, '_a_')}_${cleanProjName}.pdf`;
  const pdfBlob = doc.output('blob');
  await saveAndShareFile(pdfBlob, fileName, 'application/pdf');
  return pdfBlob;
};

