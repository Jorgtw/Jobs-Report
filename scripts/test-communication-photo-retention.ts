import assert from 'node:assert/strict';
import { collectExpiredPhotos, purgeExpiredPhotos, RETENTION_MS } from '../supabase/functions/purge-communication-photos/retention';
const company='11111111-1111-4111-8111-111111111111', message='22222222-2222-4222-8222-222222222222';
const now=Date.parse('2026-12-15T12:00:00Z');
const file=(n:number,time:number)=>({name:`${n.toString(16).padStart(8,'0')}-3333-4333-8333-333333333333.jpg`,id:`object-${n}`,created_at:new Date(time).toISOString()});
const entries:Record<string,any[]>={'':[{name:company,id:null}], [company]:[{name:message,id:null}], [`${company}/${message}`]:[...Array.from({length:105},(_,i)=>file(i,now-RETENTION_MS-1)),file(200,now-RETENTION_MS),file(201,now-RETENTION_MS+1),{name:'bad.jpg',id:'bad',created_at:'bad'}]};
const removed:string[][]=[];
const bucket={list:async(path:string,opts:any)=>({data:(entries[path]||[]).slice(opts.offset,opts.offset+opts.limit),error:null}),remove:async(paths:string[])=>{removed.push(paths);return {error:null};}};
const expired=await collectExpiredPhotos(bucket,now);
assert.equal(expired.length,106);
assert.equal(await purgeExpiredPhotos(bucket,now),106);
assert.deepEqual(removed.map(x=>x.length),[100,6]);
assert.ok(!expired.some(x=>x.endsWith(file(201,now).name)));
const failed={...bucket,list:async()=>({data:null,error:new Error('failed')})};
await assert.rejects(collectExpiredPhotos(failed,now),/listing/);
const failedRemoval={...bucket,remove:async()=>({error:new Error('failed')})};
await assert.rejects(purgeExpiredPhotos(failedRemoval,now),/removal/);
await assert.rejects(collectExpiredPhotos(bucket,NaN),/clock/);
// If the second batch fails, a later run must remove only the remaining files.
const retryEntries = structuredClone(entries);
let calls = 0;
const retryBucket = {
  list: async (path: string, opts: any) => ({ data: (retryEntries[path] || []).slice(opts.offset, opts.offset + opts.limit), error: null }),
  remove: async (paths: string[]) => {
    calls++;
    if (calls === 2) return { error: new Error('temporary failure') };
    for (const path of paths) {
      const slash = path.lastIndexOf('/');
      const folder = path.slice(0, slash), name = path.slice(slash + 1);
      retryEntries[folder] = (retryEntries[folder] || []).filter((entry: any) => entry.name !== name);
    }
    return { error: null };
  }
};
await assert.rejects(purgeExpiredPhotos(retryBucket, now), /removal/);
assert.equal(await purgeExpiredPhotos(retryBucket, now), 6);
assert.equal(await purgeExpiredPhotos(retryBucket, now), 0);
assert.ok((retryEntries[`${company}/${message}`] || []).some((entry: any) => entry.name === file(201, now).name));
console.log('PASS photo retention: exact 60-day boundary, pagination, batching and error propagation');
