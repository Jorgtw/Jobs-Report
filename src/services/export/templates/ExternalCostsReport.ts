import * as ExcelJS from 'exceljs';
import { ReportData, ReportTemplate } from '../ReportEngine';
import { getCatalogT } from '../i18n-catalog';
import { adminExcelLabels } from '../adminExcelLabels';
import { getExternalCostRows } from '../externalCostRows';
import { applyHeaderStyle, applySubHeaderStyle, applyTableHeaderStyle, applyDataStyle, ReportStyles } from '../utils/formatters';
import { parseDateSafe } from '../utils/dateUtils';

export class ExternalCostsReport implements ReportTemplate {
 name='External Costs Register';
 type='ECONOMIC' as const;
 async render(workbook: ExcelJS.Workbook, data: ReportData): Promise<void> {
  const t=getCatalogT(data.language), L=adminExcelLabels(data.language);
  const sheet=workbook.addWorksheet(t.sheetExtCosts,{pageSetup:{paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'1:4'},views:[{state:'frozen',ySplit:4}]});
  sheet.columns=[11,18,13,16,17,20,9,13,11,12,25,10].map(width=>({width}));
  sheet.getColumn(12).hidden=true; // project ID, stable dashboard reconciliation key
  sheet.mergeCells('A1:K1');sheet.getCell('A1').value=t.extTitle;applyHeaderStyle(sheet.getCell('A1'));sheet.getRow(1).height=29;
  sheet.mergeCells('A2:K2');sheet.getCell('A2').value=L.externalNote;applySubHeaderStyle(sheet.getCell('A2'));sheet.getCell('A2').alignment={wrapText:true,vertical:'middle'};sheet.getRow(2).height=29;
  const [date,supplier,client,project,description,amount]=t.extHeaders;
  const headers=[date,supplier,L.operator,client,project,description,L.externalHours,L.compensation,L.rate,amount,L.source,'project_id'];
  headers.forEach((h,i)=>{const cell=sheet.getCell(4,i+1);cell.value=h;applyTableHeaderStyle(cell);cell.alignment={horizontal:'center',vertical:'middle',wrapText:true};});
  sheet.getRow(4).height=34;
  const rows=getExternalCostRows(data);
  rows.forEach((r,i)=>{
   const row=sheet.getRow(i+5);row.values=[parseDateSafe(r.date)||r.date,r.supplier,r.worker,r.client,r.project,r.description,r.hours,r.method,r.rate,r.amount,r.check,r.projectId];
   row.eachCell((c,j)=>{applyDataStyle(c,j===1||j===7||j===9||j===10?'right':'left');c.alignment={...c.alignment,wrapText:true};});
   row.getCell(1).numFmt='dd/mm/yyyy'; row.getCell(7).numFmt='0.00 "h"'; row.getCell(9).numFmt=ReportStyles.currencyFormat;row.getCell(10).numFmt=ReportStyles.currencyFormat;
   row.height= Math.max(38, Math.ceil(r.check.length/28)*13+8, Math.ceil(r.description.length/20)*13+8);
  });
  const end=rows.length+4, total=end+1;
  sheet.autoFilter={from:'A4',to:'K'+Math.max(4,end)};
  sheet.mergeCells('A'+total+':F'+total);
  sheet.getCell('A'+total).value=t.extTotal;
  sheet.getCell('G'+total).value=rows.length?{formula:'SUM(G5:G'+end+')',result:rows.reduce((s,r)=>s+(r.hours||0),0)} as any:0;
  sheet.getCell('J'+total).value=rows.length?{formula:'SUM(J5:J'+end+')',result:rows.reduce((s,r)=>s+r.amount,0)} as any:0;
  for(let i=1;i<=11;i++){const c=sheet.getCell(total,i);c.font={name:'Arial',size:10,bold:true,color:{argb:'FF000000'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF2F2F2'}};c.border=ReportStyles.borders.standard;}
  sheet.getCell('G'+total).numFmt='0.00 "h"';sheet.getCell('J'+total).numFmt=ReportStyles.currencyFormat;sheet.getRow(total).height=22;
  sheet.pageSetup.printArea='A1:K'+total;
 }
}
