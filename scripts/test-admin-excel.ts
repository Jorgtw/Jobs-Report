import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import type { ReportData } from '../src/services/export/ReportEngine';
import type { ReportSummary } from '../src/types';
import { DashboardCommesse } from '../src/services/export/templates/DashboardCommesse';
import { ExternalCostsReport } from '../src/services/export/templates/ExternalCostsReport';
import { EmployeeSummaryReport } from '../src/services/export/templates/EmployeeSummaryReport';
import { CustomerWorkReport } from '../src/services/export/templates/CustomerWorkReport';
import { EmployeeMonthlyReport } from '../src/services/export/templates/EmployeeMonthlyReport';
import { WorkEntriesRegister } from '../src/services/export/templates/WorkEntriesRegister';
import { ProjectRevenueRegister } from '../src/services/export/templates/ProjectRevenueRegister';
import { BillingAttachment } from '../src/services/export/templates/BillingAttachment';
import { applyPrintFriendlyWorkbook } from '../src/services/export/utils/formatters';
import { getCatalogT } from '../src/services/export/i18n-catalog';
import { getExternalCostRows } from '../src/services/export/externalCostRows';
const names = process.env.ADMIN_EXCEL_PREVIEW === '1' ? JSON.parse(process.env.ADMIN_EXCEL_NAMES || '{}') : {};
const project={id:'p1',clientId:'c1',name:names.project||'Demo project',financialAgreement:'hourly',sellingPrice:600,status:'active',isInternal:false};
const client={id:'c1',name:names.client||'Demo client'};
const contractor={id:'sub1',name:names.supplier||'Demo contractor',billingType:'fixed',amount:250} as any;
const workers=[{id:'one',name:names.main||'Worker A'},{id:'two',name:names.colleague||'Worker B'},{id:'three',name:names.external||'Worker C',subcontractorId:contractor.id}];
const row=(i:number,hours:number,sub:boolean):ReportSummary=>({id:'r1_'+i,reportId:'r1',date:'2026-12-29',projectName:project.name,clientName:client.name,clientId:client.id,userName:workers[i].name,userId:workers[i].id,startTime:'08:00',endTime:'17:00',breakHours:1,totalHours:hours,totalExpenses:0,description:'Cleaning rooms',revenue:hours*600,cost:hours*250,hourlyCost:250,personnelCost:sub?0:hours*250,subcontractorCost:sub?hours*250:0,subcontractorId:sub?contractor.id:null,compensationMethod:'HOURLY',overtimeHours:0,overtimeCost:0,projectId:project.id,invoiceStatus:'Pending',createdAt:Date.now()});
const data: ReportData={companyName:names.company||'Demo company',language:'en',summaries:[{...row(0,3,false),totalExpenses:45,expenses:[{id:'parking-test',type:'CANTIERE',amount:45,description:'Parking'}]},row(1,4,false),row(2,4,true)],projects:[project],workers,subcontractors:[contractor],clients:[client],printFriendly:true};
const make=async(d:ReportData)=>{const w=new ExcelJS.Workbook();for(const t of [new DashboardCommesse(),new EmployeeSummaryReport(),new ExternalCostsReport(),new CustomerWorkReport(),new EmployeeMonthlyReport(),new BillingAttachment(),new WorkEntriesRegister(),new ProjectRevenueRegister()])await t.render(w,d);applyPrintFriendlyWorkbook(w);return w;};
const check=async(lang:string,d:ReportData,expectedExternal:number,expectedMargin:number)=>{
 const w=await make({...d,language:lang});
 const t=getCatalogT(lang), dash=w.getWorksheet(t.sheetDashboard)!, ext=w.getWorksheet(t.sheetExtCosts)!;
 const val=(c:any)=>c.value?.result??c.value;
 assert.equal(val(dash.getCell('C5')),7);
 assert.equal(val(dash.getCell('D5')),4);
 assert.equal(val(dash.getCell('E5')),11);
 assert.equal(val(dash.getCell('F5')),1750);
 assert.equal(val(dash.getCell('G5')),expectedExternal);
 assert.equal(val(dash.getCell('H5')),45);
 assert.equal(val(dash.getCell('I5')),6600);
 assert.equal(val(dash.getCell('J5')),expectedMargin);
 assert.equal(ext.getCell('B5').value,contractor.name);
 assert.equal(ext.getCell('C5').value,workers[2].name);
 assert.equal(ext.getCell('G5').value,4);
 assert.equal(ext.getCell('I5').value,250);
 assert.equal(ext.getCell('J5').value,1000);
 assert.equal(val(ext.getCell('J'+ext.rowCount)),expectedExternal);
 assert(dash.getCell('G5').formula?.includes('!J:J'));
 const employee=w.getWorksheet(t.sheetEmpSummary)!;assert(!employee.getColumn(1).values?.includes(workers[2].name));
 w.eachSheet(s=>s.eachRow(r=>r.eachCell(c=>{
  const fill=c.fill;
  if(fill?.type==='pattern'&&fill.pattern==='solid'&&fill.fgColor?.argb) {
    const z=fill.fgColor.argb.slice(-6);const channels=[0,2,4].map(i=>parseInt(z.slice(i,i+2),16));
    assert(Math.min(...channels)>=120,'Dark fill '+s.name+' '+c.address+' '+z);
  }
  assert.notEqual(c.font?.color?.argb?.toUpperCase(),'FFFFFFFF','white text '+s.name+' '+c.address);
 })));
 return w;
};
async function run(){
 for(const lang of ['en','it','da','es','pl','tr'])await check(lang,data,1000,3805);
 await check('en',{...data,externalCosts:[{id:'extra',date:'2026-12-30',supplierName:'Manual supplier',clientId:client.id,projectId:project.id,description:'Extra equipment',amount:200}]},1200,3605);
 const onlyFixed={...data,summaries:[{...row(2,4,true),compensationMethod:'FIXED_PROJECT' as const,fixedAmount:500,fixedCostRecognized:true,subcontractorCost:500},{...row(2,4,true),id:'r2',reportId:'r2',fixedAmount:500,compensationMethod:'FIXED_PROJECT' as const,fixedCostRecognized:false,subcontractorCost:0}]};
 assert.equal(getExternalCostRows(onlyFixed).reduce((s,r)=>s+r.amount,0),500);
 const w=await check('en',data,1000,3805);
 const out=process.env.ADMIN_EXCEL_PREVIEW==='1'?'Sommario_lavori_anteprima.xlsx':'admin-excel-test.xlsx';
 await w.xlsx.writeFile(out);
 const read=new ExcelJS.Workbook();await read.xlsx.readFile(out);
 assert.equal((read.getWorksheet('Dashboard')!.getCell('J5').value as any).result,3805);
 assert.equal(read.getWorksheet('External Costs')!.getCell('J5').value,1000);
 console.log('PASS: six languages, 7+4=11 h, external cost 1000 once, parking 45, projected margin 3805, separate manual cost and fixed recognition, no dark fills, XLSX round trip.');
}
run().catch(e=>{console.error(e);process.exit(1)});
