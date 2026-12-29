import assert from 'node:assert/strict';import {createServer} from 'vite';import {chromium} from 'playwright';
const server=await createServer({configFile:'scripts/role-privacy.config.ts'});await server.listen();
try{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
try{const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>new URL(r.request().url()).origin==='http://127.0.0.1:5198'?r.continue():r.abort());
const open=async(role,route)=>{await page.goto('http://127.0.0.1:5198/scripts/fixtures/role-privacy.html?lang=en&role='+role+'#/'+route);};
await open('supervisor','home');await page.getByText('TEST supervisor',{exact:false}).first().waitFor();await page.getByText('Reports to review').waitFor();assert.equal(await page.getByText('Show financial data').count(),0);
await open('supervisor','clients');await page.getByText('TEST client',{exact:true}).waitFor();assert.equal(await page.getByRole('button').count(),0);
await open('supervisor','projects');await page.getByText('TEST project',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'New Project'}).count(),0);await page.getByRole('button').first().click();await page.getByText('Clean room',{exact:false}).first().waitFor();assert.equal(await page.locator('form').count(),0);assert.equal(await page.getByText('Billing Condition',{exact:true}).count(),0);
await open('supervisor','personnel');await page.getByText('TEST worker',{exact:true}).waitFor();assert.equal(await page.getByRole('button').count(),0);
await open('supervisor','subcontractors');await page.getByText('TEST supplier',{exact:true}).waitFor();
await open('supervisor','work-summary');await page.getByText('TEST project',{exact:true}).waitFor();assert.match(await page.locator('body').innerText(),/4\.00 h/);assert.doesNotMatch(await page.locator('body').innerText(),/Margin|Revenue|Cost/);
await open('supervisor','reports');await page.getByText('TEST work report',{exact:false}).first().waitFor();
await open('operator','home');await page.getByText('TEST operator',{exact:false}).first().waitFor();assert.equal(await page.getByText('Show financial data').count(),0);
await open('operator','clients');await page.getByText('Access denied').waitFor();await open('operator','projects');await page.getByText('TEST project',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'New Project'}).count(),0);
await open('operator','work-summary');await page.getByText('Access denied').waitFor();
await open('admin','home');await page.getByText('Show financial data').waitFor();await open('admin','clients');await page.getByRole('button',{name:'New Client'}).waitFor();await open('admin','projects');await page.getByRole('button',{name:'New Project'}).waitFor();
assert.deepEqual(errors,[]);console.log('PASS mobile role UI: supervisor read-only clients and projects, operational staff/supplier/summary, reports; worker no financial data; admin retains management.');
}finally{await browser.close()}}finally{await server.close()}
