import type * as ExcelJS from 'exceljs';
import type { ReportData, ReportTemplate } from '../ReportEngine';
import { resolveKey, type Language } from '../../../i18n';
import { extraCostUndecidedLabel, extraWorkLabel } from '../../extraWork';

export class ExtraWorkReport implements ReportTemplate {
  name = 'Extra work';
  type = 'ECONOMIC' as const;
  async render(workbook: ExcelJS.Workbook, data: ReportData): Promise<void> {
    const rows = data.summaries.filter(row => row.isExtraWork);
    if (!rows.length) return;
    const lang = data.language || 'it';
    const translate = (key: string) => resolveKey(lang as Language, key);
    const labels: Record<string, { pending: string; approved: string; price: string; pay: string; unknown: string }> = {
      it: { pending: 'Da verificare', approved: 'Approvato', price: 'Prezzo cliente', pay: 'Compenso', unknown: 'Da stabilire' },
      en: { pending: 'To review', approved: 'Approved', price: 'Customer price', pay: 'Pay', unknown: 'To be decided' },
      es: { pending: 'Por revisar', approved: 'Aprobado', price: 'Precio al cliente', pay: 'Compensación', unknown: 'Por decidir' },
      da: { pending: 'Til gennemgang', approved: 'Godkendt', price: 'Kundepris', pay: 'Betaling', unknown: 'Ikke fastlagt' },
      pl: { pending: 'Do sprawdzenia', approved: 'Zatwierdzone', price: 'Cena dla klienta', pay: 'Wynagrodzenie', unknown: 'Do ustalenia' },
      tr: { pending: 'İncelenecek', approved: 'Onaylandı', price: 'Müşteri fiyatı', pay: 'Ödeme', unknown: 'Belirlenecek' }
    };
    const label = labels[lang] || labels.en;
    const sheet = workbook.addWorksheet(extraWorkLabel(lang).slice(0, 31));
    sheet.addRow([translate('reports.headerDate'), translate('common.projects'), translate('common.personnel'), translate('reports.description'), translate('reports.statusLabel'), translate('reports.totalHoursLabel'), label.price, label.pay]);
    for (const row of rows) sheet.addRow([row.date, row.projectName, row.userName, row.description,
      row.extraWorkStatus === 'APPROVED' ? label.approved : label.pending, row.totalHours,
      row.extraWorkStatus === 'APPROVED' ? row.revenue : null,
      row.extraCompensationUndecided ? label.unknown : row.cost]);
    sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach(column => { column.width = 22; });
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    if (rows.some(row => row.extraCompensationUndecided)) sheet.addRow([extraCostUndecidedLabel(lang)]);
  }
}
