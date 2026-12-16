import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { webcrypto } from 'node:crypto';
if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
const company = '11111111-1111-4111-8111-111111111111';
const message = '22222222-2222-4222-8222-222222222222';
const calls: any[] = [];
let shouldFail = false;
const fakeBucket = {
 upload: async (...args:any[]) => {calls.push(args);return {error:shouldFail?new Error('denied'):null};},
 list: async (folder:string) => ({data:[{name:'33333333-3333-4333-8333-333333333333.jpg'},{name:'ignored.txt'}],error:null}),
 download: async () => ({data:new Blob(['image']),error:null})
};
const fakeClient = {storage:{from:(name:string)=>{assert.equal(name,'communication-photos');return fakeBucket;}}};
const exportsObj:any = {};
const compiled = ts.transpileModule(fs.readFileSync('src/services/communicationPhotos.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
new Function('exports','require',compiled)(exportsObj,(name:string)=>name==='./supabase'?{supabase:fakeClient}:{compressCommunicationPhoto:async()=>new Blob(['compressed'],{type:'image/jpeg'})});
await assert.rejects(exportsObj.uploadCommunicationPhoto('../bad',message,{}));
assert.equal(calls.length,0);
const path = await exportsObj.uploadCommunicationPhoto(company,message,{});
assert.ok(path.startsWith(`${company}/${message}/`) && path.endsWith('.jpg'));
assert.equal(calls[0][2].upsert,false);
assert.deepEqual(await exportsObj.listCommunicationPhotoPaths(company,message),[`${company}/${message}/33333333-3333-4333-8333-333333333333.jpg`]);
await assert.rejects(exportsObj.downloadCommunicationPhoto('../bad'));
shouldFail = true;
await assert.rejects(exportsObj.uploadCommunicationPhoto(company,message,{}),/denied/);
console.log('PASS photo transport: validates paths, uploads privately without overwrite, filters listing and propagates errors');
shouldFail = false;
const prepared = await exportsObj.prepareCommunicationPhoto({});
assert.equal(prepared.type,'image/jpeg');
await exportsObj.uploadPreparedCommunicationPhoto(company,message,prepared);
await exportsObj.uploadPreparedCommunicationPhoto(company,'99999999-9999-4999-8999-999999999999',prepared);
await assert.rejects(exportsObj.uploadPreparedCommunicationPhoto(company,message,new Blob(['x'],{type:'text/plain'})),/Invalid/);
console.log('PASS photo preparation: compressed image can be reused for several messages; invalid output rejected');
