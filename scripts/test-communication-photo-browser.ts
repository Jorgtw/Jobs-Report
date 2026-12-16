import { compressCommunicationPhoto } from '../src/utils/communicationPhoto';
async function run() {
 const output = document.getElementById('result')!;
 try {
  const canvas = document.createElement('canvas'); canvas.width=2400; canvas.height=1200;
  const ctx=canvas.getContext('2d')!; ctx.fillStyle='#175c8a'; ctx.fillRect(0,0,2400,1200);
  const original=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('source')),'image/png'));
  const blob=await compressCommunicationPhoto(new File([original],'photo.png',{type:'image/png'}));
  const bitmap=await createImageBitmap(blob);
  if(blob.type!=='image/jpeg'||bitmap.width!==1600||bitmap.height!==800) throw new Error('Unexpected image output');
  bitmap.close();
  let rejected=false; try { await compressCommunicationPhoto(new File(['hello'],'bad.txt',{type:'text/plain'})); } catch { rejected=true; }
  if(!rejected) throw new Error('Invalid type accepted');
  output.textContent=`PASS: 2400×1200 PNG → 1600×800 JPEG; tipo non valido rifiutato; ${blob.size} bytes`;
 } catch(e) { output.textContent=`FAIL: ${String(e)}`; }
}
void run();
