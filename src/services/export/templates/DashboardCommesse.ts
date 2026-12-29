import * as ExcelJS from 'exceljs';
import { extraCostUndecidedLabel } from '../../extraWork';
import { ReportData, ReportTemplate } from '../ReportEngine';
import { getCatalogT } from '../i18n-catalog';
import { adminExcelLabels } from '../adminExcelLabels';
import { getExternalCostRows } from '../externalCostRows';
import { applyHeaderStyle, applySubHeaderStyle, applyTableHeaderStyle, applyDataStyle, ReportStyles } from '../utils/formatters';

const round=(v:number)=>Math.round(v*100)/100;
export class DashboardCommesse implements ReportTemplate {
 name='Dashboard Commesse';
 type='ECONOMIC' as const;
 async render(workbook:ExcelJS.Workbook,data:ReportData):Promise<void>{
  const t=getCatalogT(data.language), L=adminExcelLabels(data.language);
  const sheet=workbook.addWorksheet(t.sheetDashboard,{pageSetup:{paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'1:4'},views:[{state:'frozen',xSplit:2,ySplit:4}]});
  sheet.columns=[22,23,10,10,10,13,16,11,13,13,11,10].map(width=>({width}));
  sheet.getColumn(12).hidden=true;
  const title=(row:number,end:string,value:string,sub=false)=>{
   sheet.mergeCells('A'+row+':'+end+row);const c=sheet.getCell('A'+row);c.value=value;
   (sub?applySubHeaderStyle:applyHeaderStyle)(c);c.alignment={wrapText:true,vertical:'middle'};sheet.getRow(row).height=sub?26:29;
  };
  title(1,'K',t.dashTitle);
  const range=data.filters?.startDate&&data.filters?.endDate?data.filters.startDate+' - '+data.filters.endDate:t.allPeriod;
  title(2,'K',t.periodPrefix+range+' | '+t.companyPrefix+data.companyName+' | '+t.generatedPrefix+new Date().toLocaleDateString(),true);
  const headers=[...t.dashHeaders.slice(0,3),L.externalHours,L.totalHours,...t.dashHeaders.slice(3,6),L.expectedRevenue,L.estimatedMargin,L.estimatedMarginPct,'project_id'];
  const header=(n:number,labels:string[])=>{labels.forEach((v,i)=>{const c=sheet.getCell(n,i+1);c.value=v;applyTableHeaderStyle(c);c.alignment={vertical:'middle',horizontal:'center',wrapText:true};});sheet.getRow(n).height=33;};
  header(4,headers);
  const external=getExternalCostRows(data);
  const extSheet=t.sheetExtCosts.replace(/'/g,"''");
  const totals=Array(8).fill(0) as number[];
  const validStatus=(s:string|undefined)=>s||'Pending';
  const billable=(r:any,p:any)=>!p.isInternal&&!r.isInternal&&validStatus(r.invoiceStatus)!=='NonBillable';
  const hourlyValue=(r:any,p:any)=>billable(r,p)?(r.isExtraWork?(r.extraWorkStatus==='APPROVED'?r.revenue||0:0):p.financialAgreement==='hourly'?(r.totalHours||0)*(p.sellingPrice||0):0):0;
  let row=5,missing=false;
  for(const p of data.projects){
   const entries=data.summaries.filter(r=>r.projectId===p.id);
   const costs=external.filter(r=>r.projectId===p.id);
   if(!entries.length&&!costs.length)continue;
   const internal=round(entries.filter(r=>!r.subcontractorId).reduce((s,r)=>s+(r.totalHours||0),0));
   const outside=round(entries.filter(r=>!!r.subcontractorId).reduce((s,r)=>s+(r.totalHours||0),0));
   const staff=round(entries.reduce((s,r)=>s+(r.personnelCost||0),0));
   const supplier=round(costs.reduce((s,r)=>s+r.amount,0));
   const expenses=round(entries.reduce((s,r)=>s+(r.totalExpenses||0),0));
   const revenue=round(entries.reduce((s,r)=>s+hourlyValue(r,p),0)+(p.financialAgreement==='fixed'&&entries.some(r=>!r.isExtraWork&&billable(r,p))?(p.sellingPrice||0):0));
   const margin=round(revenue-staff-supplier-expenses), marginPct=revenue?margin/revenue:0;
   const costFormula="SUMIF('"+extSheet+"'!L:L,L"+row+",'"+extSheet+"'!J:J)";
   const client=data.clients?.find(x=>x.id===p.clientId)?.name||p.clientId||'';
   sheet.getRow(row).values=[client,p.name,internal,outside,{formula:'SUM(C'+row+':D'+row+')',result:internal+outside},staff,{formula:costFormula,result:supplier},expenses,revenue,{formula:'I'+row+'-SUM(F'+row+':H'+row+')',result:margin},{formula:'IFERROR(J'+row+'/I'+row+',0)',result:marginPct},p.id];
   for(let j=1;j<=11;j++){const c=sheet.getCell(row,j);applyDataStyle(c,j<=2?'left':'right');c.alignment={...c.alignment,wrapText:true};if(j>=3)c.numFmt=j<=5?'0.00 "h"':j===11?'0.0%':ReportStyles.currencyFormat;}
   sheet.getRow(row).height=26;
   [internal,outside,internal+outside,staff,supplier,expenses,revenue,margin].forEach((v,i)=>totals[i]+=v);
   missing ||= entries.some(r=>!r.subcontractorId&&r.totalHours>0&&r.personnelCost===0&&(!r.compensationMethod||r.compensationMethod==='HOURLY'));
   row++;
  }
  const last=row-1;
  sheet.mergeCells('A'+row+':B'+row);sheet.getCell('A'+row).value=t.dashTotal;
  for(let j=3;j<=10;j++){const c=sheet.getCell(row,j),col=String.fromCharCode(64+j);c.value=last>=5?{formula:'SUM('+col+'5:'+col+last+')',result:round(totals[j-3])} as any:0;c.numFmt=j<=5?'0.00 "h"':ReportStyles.currencyFormat;}
  sheet.getCell(row,11).value={formula:'IFERROR(J'+row+'/I'+row+',0)',result:totals[6]?totals[7]/totals[6]:0} as any;sheet.getCell(row,11).numFmt='0.0%';
  function totalStyle(n:number,cols:number){for(let j=1;j<=cols;j++){const c=sheet.getCell(n,j);c.font={name:'Arial',size:10,bold:true,color:{argb:'FF000000'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF2F2F2'}};c.border=ReportStyles.borders.standard;}sheet.getRow(n).height=24;}
  totalStyle(row,11);
  row+=2;title(row++,'K',L.note+(missing?' '+t.dashWarning:''),true);if(missing)sheet.getRow(row-1).height=40;
  row++;title(row++,'K',t.dashStatusSummaryTitle);
  header(row,[...t.dashStatusHeaders,L.statusValue]);sheet.getRow(row).height=42;row++;
  const start=row;
  for(const status of ['Pending','ReadyToInvoice','Fatturato','Pagato','NonBillable'] as const){
   const entries=data.summaries.filter(r=>validStatus(r.invoiceStatus)===status);
   const value=round(entries.reduce((s,r)=>{const p=data.projects.find(x=>x.id===r.projectId);return s+(p?.financialAgreement==='hourly'?hourlyValue(r,p):0);},0));
   const hours=round(entries.reduce((s,r)=>s+(r.totalHours||0),0));
   sheet.getRow(row).values=[t.adminStatusLabels[status]||status,new Set(entries.map(r=>r.reportId||r.id.replace(/_main$|_aw_\d+$/,''))).size,hours,value];
   for(let j=1;j<=4;j++){const c=sheet.getCell(row,j);applyDataStyle(c,j===1?'left':'right');if(j===3)c.numFmt='0.00 "h"';if(j===4)c.numFmt=ReportStyles.currencyFormat;}
   sheet.getRow(row).height=24;row++;
  }
  sheet.getCell(row,1).value=t.empSummaryTotal;
  for(let j=2;j<=4;j++){const col=String.fromCharCode(64+j),c=sheet.getCell(row,j);c.value={formula:'SUM('+col+start+':'+col+(row-1)+')',result:round(Array.from({length:row-start},(_,i)=>Number(sheet.getCell(start+i,j).value)||0).reduce((s,v)=>s+v,0))} as any;if(j===3)c.numFmt='0.00 "h"';if(j===4)c.numFmt=ReportStyles.currencyFormat;}
  totalStyle(row,4);row+=2;title(row++,'K',L.statusNote,true);
  if(data.summaries.some(r=>r.extraCompensationUndecided))title(row++,'K',extraCostUndecidedLabel(data.language),true);
  sheet.pageSetup.printArea='A1:K'+(row-1);
 }
}
