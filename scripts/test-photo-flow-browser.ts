import { jsPDF } from 'jspdf';
import { prepareCommunicationPhoto, uploadPreparedCommunicationPhoto, listCommunicationPhotoPaths, downloadCommunicationPhoto } from '../src/services/communicationPhotos';
import { appendConversationMessages } from '../src/utils/conversationPdf';
async function run(){
 const result=document.getElementById('result')!;
 try {
  const canvas=document.createElement('canvas');canvas.width=2400;canvas.height=1200;const ctx=canvas.getContext('2d')!;ctx.fillStyle='#336699';ctx.fillRect(0,0,2400,1200);
  const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG failed')),'image/png'));
  const photo=await prepareCommunicationPhoto(new File([png],'test.png',{type:'image/png'}));
  const c='11111111-1111-4111-8111-111111111111', m='22222222-2222-4222-8222-222222222222';
  const path=await uploadPreparedCommunicationPhoto(c,m,photo);
  const paths=await listCommunicationPhotoPaths(c,m);if(paths.length!==1||paths[0]!==path)throw Error('Listing failed');
  const downloaded=await downloadCommunicationPhoto(path);const image=await createImageBitmap(downloaded);if(image.width!==1600||image.height!==800)throw Error('Dimensions');image.close();
  const doc=new jsPDF();appendConversationMessages(doc,[{header:'Prova',content:'Messaggio fittizio',photos:[new Uint8Array(await downloaded.arrayBuffer())]}],20);
  if(!doc.output().includes('/Subtype /Image'))throw Error('Photo absent from PDF');
  result.textContent='PASS: foto compressa, caricata e recuperata in memoria, inclusa nel PDF';
 } catch(e){result.textContent='FAIL: '+String(e);}
}
void run();
