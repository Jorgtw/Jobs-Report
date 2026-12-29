import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildProjectPdf} from '../src/services/export/projectPdf';
import type {Project,Client,User} from '../src/types';
import type {Language} from '../src/i18n';
const project:Project={id:'demo',clientId:'client',name:'Pulizia uffici – esempio',description:'Pulizia completa degli uffici, servizi igienici e spazi comuni. Verificare lo stato dei locali prima di lasciare il sito.',address:'Via Esempio 12, Copenaghen',status:'active',createdAt:0,siteContactName:'Referente di esempio',siteContactPhone:'+45 00 00 00 00',siteContactEmail:'site@example.invalid',checklist:[{id:'one',text:'Pulire scrivanie e superfici',done:true},{id:'two',text:'Aspirare e lavare i pavimenti',done:false},{id:'three',text:'Igienizzare i servizi igienici',done:false}],additionalContacts:[{id:'extra',name:'Reception',phone:'00000000',email:'reception@example.invalid'}],assignedWorkerIds:['worker','supervisor','no-phone'],sellingPrice:99999,financialAgreement:'hourly',notes:'PRIVATE_SENTINEL',workerCompensations:{worker:{method:'HOURLY',hourlyRate:88888}}};
const client:Client={id:'client',name:'Cliente dimostrativo',vatNumber:'',billingAddress:'',mainContactName:'Referente cliente',mainContactPhone:'11111111',email:'customer@example.invalid',notes:'PRIVATE_CLIENT',status:'active',createdAt:0};
const personnel:User[]=[{id:'worker',name:'Collaboratore A',username:'PRIVATE_USERNAME',password:'PRIVATE_PASSWORD',role:'operator',status:'active',phone:'+45 00000001',hourlyRate:77777,createdAt:0},{id:'supervisor',name:'Supervisor fixture',username:'PRIVATE_SUPER',password:'PRIVATE_PASSWORD',role:'supervisor',status:'active',phone:'+45 00000002',createdAt:0},{id:'no-phone',name:'Worker without phone',username:'',password:'',role:'operator',status:'active',createdAt:0},{id:'unassigned',name:'UNASSIGNED_SENTINEL',username:'',password:'',role:'operator',status:'active',phone:'+45 00000003',createdAt:0}];
for(const lang of ['it','en','da','es','pl','tr'] as Language[]){
  const {doc}=buildProjectPdf(project,client,personnel,'Impresa dimostrativa',lang,new Date('2026-12-29'));
  assert.equal(doc.getNumberOfPages(),1);
  fs.writeFileSync('scratch/project-sheet-'+lang+'.pdf',Buffer.from(doc.output('arraybuffer')));
}
const {doc}=buildProjectPdf({...project,checklist:Array.from({length:80},(_,i)=>({id:String(i),text:'Attività '+i+' '+ 'descrizione lunga '.repeat(5),done:i%2===0}))},client,personnel,'Impresa dimostrativa','it');
assert(doc.getNumberOfPages()>2);
fs.writeFileSync('scratch/project-sheet-long.pdf',Buffer.from(doc.output('arraybuffer')));
const internal=buildProjectPdf(project,client,personnel,'Impresa dimostrativa','en',new Date('2026-12-29'),true);
assert.equal(internal.fileName,'Project_Pulizia_uffici_esempio_Internal.pdf');
fs.writeFileSync('scratch/project-sheet-internal.pdf',Buffer.from(internal.doc.output('arraybuffer')));
console.log('PASS six languages, internal notes opt-in, plus multi-page project sheet');
