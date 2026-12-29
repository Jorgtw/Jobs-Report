import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createServer} from 'vite';
import {chromium} from 'playwright';
const server=await createServer({configFile:'scripts/role-privacy.config.ts'});await server.listen();
try {
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{errors.push(d.message());await d.dismiss()});
  await page.route('**/*',r=>new URL(r.request().url()).origin==='http://127.0.0.1:5198'?r.continue():r.abort());
  for(const role of ['admin','supervisor','operator']){
    await page.goto('http://127.0.0.1:5198/scripts/fixtures/role-privacy.html?lang=en&role='+role+'#/projects');
    await page.getByText('TEST project',{exact:true}).waitFor();
    const download=page.waitForEvent('download',{timeout:60000});
    await page.getByRole('button',{name:'Print PDF'}).click();
    const file=await download;
    assert.equal(file.suggestedFilename(),'Project_TEST_project.pdf');
    assert.equal(fs.readFileSync(await file.path()).subarray(0,5).toString(),'%PDF-');
    await file.saveAs('scratch/project-pdf-'+role+'.pdf');
    if(role!=='admin')assert.equal(await page.getByRole('button',{name:'New Project'}).count(),0);
    const row=page.getByText('TEST project',{exact:true}).locator('../../..');
    await row.locator('button').first().click();
    if(role==='admin'){
      const noteDownload=page.waitForEvent('download',{timeout:60000});
      await page.getByRole('button',{name:'PDF with internal notes'}).click();
      const f=await noteDownload;
      assert.equal(f.suggestedFilename(),'Project_TEST_project_Internal.pdf');
      await f.saveAs('scratch/project-pdf-admin-internal.pdf');
    }else{
      assert.equal(await page.getByRole('button',{name:'PDF with internal notes'}).count(),0);
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS project PDF actual mobile button: admin, supervisor and operator.');
 } finally {await browser.close()}
} finally {await server.close()}
