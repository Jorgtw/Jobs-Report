import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { buildWorkSummaryPdfDocument } from '../WorkSummaryPdfDocument';
import { saveAndShareFile } from '../../../utils/fileDownloader';

type Model = ReturnType<typeof buildWorkSummaryPdfDocument>;
const FONT = 'WorkSummary';
const MARGIN = 12;
const WIDTH = 273;
const INK: [number, number, number] = [25, 43, 61];
const BLUE: [number, number, number] = [36, 70, 99];

async function loadFont(doc: jsPDF, name: string, style: 'normal' | 'bold') {
  const response = await fetch(import.meta.env.BASE_URL + 'fonts/' + name);
  if (!response.ok) throw new Error('PDF font: ' + response.status);
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  doc.addFileToVFS(name, btoa(binary));
  doc.addFont(name, FONT, style);
}

export class WorkSummaryPdfRenderer {
  async render(model: Model, filename: string): Promise<void> {
    const doc = new jsPDF('l', 'mm', 'a4');
    await Promise.all([
      loadFont(doc, 'work-summary-regular.ttf', 'normal'),
      loadFont(doc, 'work-summary-bold.ttf', 'bold')
    ]);
    const l = model.l;
    const bottom = 195;
    let y = 16;
    doc.setFont(FONT, 'normal');
    doc.setTextColor(...INK);

    const newPage = () => { doc.addPage('a4', 'landscape'); y = 16; };
    const ensure = (height: number) => { if (y + height > bottom) newPage(); };
    const heading = (title: string, x = MARGIN, at = y, size = 12) => {
      doc.setFont(FONT, 'bold'); doc.setFontSize(size); doc.setTextColor(...INK);
      doc.text(title, x, at);
      doc.setFont(FONT, 'normal');
    };
    const textLine = (text: string, size = 9, width = WIDTH) => {
      doc.setFont(FONT, 'normal'); doc.setFontSize(size); doc.setTextColor(...INK);
      const lines: string[] = doc.splitTextToSize(text, width);
      for (const line of lines) {
        ensure(5); doc.text(line, MARGIN, y); y += 4.5;
      }
    };
    const finalY = () => (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
    const baseStyles = { font: FONT, fontSize: 9, cellPadding: 1.8, textColor: INK, overflow: 'linebreak' as const };
    const baseMargin = { left: MARGIN, right: MARGIN, top: 16, bottom: 16 };

    // Page 1: a single summary, without the previous duplicated dashboard.
    const company = model.companyDetails;
    const logo = company?.logoData;
    let logoPresent = false;
    if (logo?.startsWith('data:image/jpeg;base64,')) {
      try {
        const dimensions = doc.getImageProperties(logo);
        const scale = Math.min(37 / dimensions.width, 22 / dimensions.height);
        doc.addImage(logo, 'JPEG', 285 - dimensions.width*scale, 9, dimensions.width*scale, dimensions.height*scale);
        logoPresent = true;
      } catch (error) { console.warn('Company logo could not be added', error); }
    }
    const metaWidth = logoPresent ? 226 : WIDTH;
    heading(l.title, MARGIN, y, 22); y += 9;
    textLine(model.admin ? l.confidential : l.internal, 10, metaWidth);
    textLine(l.company + ': ' + model.company + '  |  ' + l.generatedBy + ': ' + model.generatedBy + '  |  ' + l.generated + ': ' + model.date, 9, metaWidth);
    const address = [company?.address, company?.city, company?.country].filter(Boolean).join(', ');
    const contacts = [company?.phone, company?.email, company?.vatNumber && 'VAT/CVR: ' + company.vatNumber].filter(Boolean).join('  |  ');
    if (address) textLine(address, 8.5, metaWidth);
    if (contacts) textLine(contacts, 8.5, metaWidth);
    textLine(l.period + ': ' + model.period + (model.currency ? '  |  ' + l.currency + ': ' + model.currency : ''));
    const filters = Object.entries(model.filters);
    if (filters.length > 0) textLine(l.filters + ': ' + filters.map(([k,v]) => k + ': ' + v).join('  |  '), 8.5);
    y += 5;

    if (!model.activityRows.length) textLine(l.noData);
    else {
      ensure(90);
      const start = y;
      const summaryTable = (rows: string[][], title: string, left: number, width: number) => {
        heading(title, left, start);
        autoTable(doc, {
          startY: start + 3, body: rows, theme: 'striped', tableWidth: width,
          margin: { ...baseMargin, left, right: 297-left-width },
          styles: baseStyles, alternateRowStyles: { fillColor: [242, 246, 249] },
          columnStyles: { 0: { cellWidth: width-33 }, 1: { cellWidth: 33, halign: 'right', fontStyle: 'bold' } },
          pageBreak: 'avoid',
          didParseCell: (hook) => {
            if (hook.section === 'body' && Array.isArray(hook.row.raw) && [l.totalHours,l.totalCost,l.margin].includes(String(hook.row.raw[0]))) {
              hook.cell.styles.fontStyle = 'bold'; hook.cell.styles.fillColor = [224,233,241];
            }
          }
        });
        return finalY();
      };
      // All group labels and numeric values fit in their own columns; there is only one copy of each KPI.
      const a = summaryTable(model.operationalRows, l.overview, MARGIN, model.admin ? 100 : WIDTH);
      const b = model.admin ? summaryTable(model.economicRows, l.economic + ' (' + model.currency + ')', 119, 166) : a;
      y = Math.max(a,b) + 8;
    }

    if (model.admin && model.activityRows.length) {
      ensure(58); heading(l.status); y += 3;
      autoTable(doc, {
        startY: y, theme: 'striped', head: [[l.status,l.reports,l.totalHours,l.recordedValue + ' (' + model.currency + ')']],
        body: model.statusRows, margin: baseMargin, styles: baseStyles,
        headStyles: { font: FONT, fontStyle: 'bold', fillColor: BLUE, textColor: [255,255,255] },
        columnStyles: { 0: { cellWidth: 120 }, 1: { cellWidth: 39, halign: 'right' }, 2: { cellWidth: 42, halign: 'right' }, 3: { cellWidth: 72, halign: 'right' } },
        pageBreak: 'avoid'
      });
      y = finalY() + 6;
      for (const note of model.notes) textLine(note, 8);
    }

    const table = (title: string, headers: string[], rows: string[][], widths: number[], numeric: number[], total?: string[], forceNewPage = false) => {
      if (!rows.length) return;
      if (forceNewPage) newPage(); else ensure(38);
      heading(title); y += 4;
      const columnStyles: Record<number, {cellWidth: number; halign?: 'right'|'center'}> = {};
      widths.forEach((width,i) => { columnStyles[i] = { cellWidth: width, ...(numeric.includes(i) ? { halign: 'right' } : i === 0 ? { halign: 'center' } : {}) }; });
      autoTable(doc, {
        startY: y, head: [headers], body: rows,
        ...(total ? { foot: [total], showFoot: 'lastPage' as const } : {}),
        theme: 'striped', margin: baseMargin, tableWidth: WIDTH,
        styles: { ...baseStyles, fontSize: 8.3, cellPadding: 1.5, valign: 'top' },
        headStyles: { font: FONT, fontStyle: 'bold', fontSize: 8, fillColor: BLUE, textColor: [255,255,255] },
        footStyles: { font: FONT, fontStyle: 'bold', fillColor: [224,233,241], textColor: INK },
        alternateRowStyles: { fillColor: [244,247,250] }, columnStyles, showHead: 'everyPage', rowPageBreak: 'avoid',
      });
      y = finalY() + 5;
    };
    table(l.activities, [l.entry,l.date,l.client,l.project,l.worker,l.description,l.ordinary,l.extra,l.extraWork,l.night,l.holiday,l.totalHours],
      model.activityRows, [10,24,28,32,28,59,13,15,18,14,15,17], [6,7,8,9,10,11], model.activityTotals, true);
    if (model.admin) {
      // Short reference values connect both detail tables without cramming all columns into one row.
      table(l.costs + ' (' + model.currency + ')', [l.entry,l.date,l.project,l.worker,l.labour,l.subcontract,l.expenseShort,l.costShort,l.recordedValue],
        model.costRows, [11,25,46,38,27,27,32,33,34], [4,5,6,7,8], model.costTotals);
      table(l.compensation + ' (' + model.currency + ')', [l.entry,l.project,l.worker,l.method,l.quantity,l.rate,l.fixed,l.labourCost],
        model.compensationRows, [11,52,47,38,34,32,29,30], [5,6,7]);
    }

    const pages = doc.getNumberOfPages();
    for (let page = 1; page <= pages; page++) {
      doc.setPage(page);
      doc.setFont(FONT, 'normal'); doc.setFontSize(8); doc.setTextColor(85,94,104);
      if (page > 1) doc.text(l.title + '  |  ' + (model.admin ? l.confidential : l.internal), MARGIN, 8);
      doc.setDrawColor(200,211,221); doc.line(MARGIN, 199, 285, 199);
      doc.text(model.admin ? l.confidential : l.internal, MARGIN, 204);
      doc.text(l.page + ' ' + page + ' / ' + pages, 285, 204, {align:'right'});
    }
    await saveAndShareFile(doc.output('blob'), filename.endsWith('.pdf') ? filename : filename + '.pdf', 'application/pdf');
  }
}
