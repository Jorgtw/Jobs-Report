import assert from 'node:assert/strict';import {createServer} from 'vite';import {chromium} from 'playwright';import ExcelJS from 'exceljs';
const server=await createServer({configFile:'scripts/role-privacy.config.ts'});await server.listen();
try{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
try{const page=await browser.newPage({acceptDownloads:true});const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});page.on('dialog',async d=>{errors.push(d.message());console.error('Export dialog:',d.message());await d.dismiss()});await page.route('**/*',r=>new URL(r.request().url()).origin==='http://127.0.0.1:5198'?r.continue():r.abort());
await page.goto('http://127.0.0.1:5198/scripts/fixtures/role-privacy.html?lang=en&role=admin#/work-summary');
await page.getByText('TEST external',{exact:false}).first().waitFor({state:'attached'});await page.getByText('3,805.00',{exact:false}).first().waitFor();
const downloadPromise=page.waitForEvent('download',{timeout:60000});
await page.getByRole('button',{name:'EXCEL',exact:true}).click();
const download=await downloadPromise;assert.match(download.suggestedFilename(),/JobsReport_Export.*\.xlsx/);const workbook=new ExcelJS.Workbook();await workbook.xlsx.readFile(await download.path());
const dash=workbook.getWorksheet('Dashboard'),ext=workbook.getWorksheet('External Costs'),val=c=>c.value?.result??c.value;
assert.equal(val(dash.getCell('C5')),7);assert.equal(val(dash.getCell('D5')),4);assert.equal(val(dash.getCell('E5')),11);assert.equal(val(dash.getCell('F5')),1750);assert.equal(val(dash.getCell('G5')),1000);assert.equal(val(dash.getCell('H5')),45);assert.equal(val(dash.getCell('I5')),6600);assert.equal(val(dash.getCell('J5')),3805);assert.equal(ext.getCell('C5').value,'TEST external');assert.equal(ext.getCell('J5').value,1000);workbook.eachSheet(s=>s.eachRow(row=>row.eachCell(c=>{const fill=c.fill;if(fill?.type==='pattern'&&fill.pattern==='solid'&&fill.fgColor?.argb){const z=fill.fgColor.argb.slice(-6);assert(Math.min(...[0,2,4].map(i=>parseInt(z.slice(i,i+2),16)))>=120,'Dark fill '+s.name+' '+c.address)}})));assert.deepEqual(errors,[]);
console.log('PASS actual admin Excel button and workbook download: 11h, 1000 external cost, 45 parking, 3805 margin, light printable layout.');
}finally{await browser.close()}}finally{await server.close()}
