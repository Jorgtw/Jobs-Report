import { jsPDF } from 'jspdf';
import autoTableModule from 'jspdf-autotable';
const autoTable = typeof autoTableModule === 'function' ? autoTableModule : (autoTableModule as unknown as { default: typeof autoTableModule }).default;
import { type Language, resolveKey } from '../../i18n';
import { customerInterventionLabels } from './customerInterventionLabels';
import { extraWorkLabel } from '../extraWork';
import { notoSansRegular, notoSansBold } from './fonts/notoSans';

export interface CustomerInterventionData {
  description: string;
  notes: string;
  isCompleted: boolean | null;
  satisfaction: 'yes' | 'no' | null;
  photos: string[];
  photoCaptions?: string[];
  signature: string;
  customerRepresentative?: string;
  signedAt?: string;
  technicianConfirmed?: boolean;
  technicianName?: string;
}

const n = (value: unknown) => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
const dateEU = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split('-').reverse().join('/') : value || '---';

export function buildCustomerInterventionPDF(reports: any[], project: any, client: any, company: any, personnel: any[], data: CustomerInterventionData, lang: Language, now = new Date()) {
  const t = (key: string) => resolveKey(lang, key);
  const L = customerInterventionLabels(lang);
  const doc = new jsPDF({orientation:'p',unit:'mm',format:'a4',putOnlyUsedFonts:true});
  doc.addFileToVFS('NotoSans-Regular.ttf', notoSansRegular); doc.addFont('NotoSans-Regular.ttf','NotoSans','normal');
  doc.addFileToVFS('NotoSans-Bold.ttf', notoSansBold); doc.addFont('NotoSans-Bold.ttf','NotoSans','bold');
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 14, CW = W - 2*M, bottom = H-16;
  const dark = [15, 23, 42] as const, muted = [71, 85, 105] as const, teal = [4, 115, 91] as const;
  const dates = reports.map(r => r.date).filter(Boolean).sort() as string[];
  const from = dateEU(dates[0]), to = dateEU(dates[dates.length-1]);
  const period = from === to ? from : from + ' - ' + to;
  const ref = '#INT-' + (project?.id || reports[0]?.id || '').slice(0,6).toUpperCase();
  const generated = now.toLocaleDateString({en:'en-GB',it:'it-IT',es:'es-ES',da:'da-DK',pl:'pl-PL',tr:'tr-TR'}[lang]);
  const printable = (v: unknown) => String(v ?? '');
  const font = (size:number, bold=false, color:readonly [number,number,number]=dark) => { doc.setFont('NotoSans',bold?'bold':'normal'); doc.setFontSize(size);doc.setTextColor(...color); };
  const txt = (value:unknown,x:number,py:number,size=10,bold=false,color:readonly [number,number,number]=dark,align:'left'|'right'='left') => { font(size,bold,color);doc.text(printable(value),x,py,{align}); };
  const split = (value:unknown,width:number,size=9,bold=false):string[] => {font(size,bold);return doc.splitTextToSize(printable(value),width);};
  const line = (py:number) => {doc.setDrawColor(210,220,226);doc.setLineWidth(.3);doc.line(M,py,W-M,py);};
  let y=12;
  const continuation = () => {doc.addPage();txt(t('reports.interventionReport'),M,10,10,true);txt(ref,W-M,10,8,true,muted,'right');line(14);y=20;};
  const ensure = (height:number) => {if(y+height>bottom) continuation();};
  const section = (name:string, required=12) => {ensure(required+7);txt(name,M,y,11,true);line(y+2);y+=7;};
  const paragraph = (value:unknown, size=9, color:readonly [number,number,number]=muted) => {for(const l of split(value,CW,size)){ensure(5);txt(l,M,y,size,false,color);y+=4.5;}y+=2;};
  const amount = (v:number) => v.toFixed(2)+' h';
  const team = new Map<string,{date:string,name:string,regular:number,ordinary:number,overtime:number,festive:number,night:number,extra:number}>();
  const people = new Set<string>();
  const nameOf = (id:string, fallback?:string) => (personnel?.find(u=>u.id===id)?.name || fallback || '---').trim();
  const entry = (date:string,id:string,name:string) => {
    const key=date+'|'+(id || name);
    if(!team.has(key))team.set(key,{date,name,regular:0,ordinary:0,overtime:0,festive:0,night:0,extra:0});
    people.add(id || name);
    return team.get(key)!;
  };
  const tasks: {date:string,text:string}[]=[];
  const extras: {date:string,description:string,status:string}[]=[];
  const materials: string[]=[];
  for(const r of [...reports].sort((a,b)=>String(a.date).localeCompare(String(b.date)))) {
    const day=dateEU(r.date);
    const addWorker=(id:string,name:string,raw:any) => {
      const row=entry(day,id,name),total=n(raw.manualTotalHours ?? raw.totalHours),overtime=n(raw.overtimeHours),festive=n(raw.festiveHours),night=n(raw.nightHours);
      row.regular+=total;row.overtime+=overtime;row.festive+=festive;row.night+=night;row.ordinary+=n(raw.ordinaryHours ?? Math.max(0,total-overtime-festive-night));
    };
    addWorker(r.userId,nameOf(r.userId,r.userName||t('reports.mainWorker')),r);
    for(const aw of r.additionalWorkers || []) addWorker(aw.userId,nameOf(aw.userId,aw.personName),aw);
    for(const task of r.completedActivities || []) if(typeof task?.text==='string' && task.text.trim()) tasks.push({date:day,text:task.text.trim()});
    for(const extra of r.extraWork || []) {
      if(extra.description?.trim()) extras.push({date:day,description:extra.description.trim(),status:extra.status==='APPROVED'?L.approved:L.pendingApproval});
      for(const worker of extra.workers || []) entry(day,worker.workerId,nameOf(worker.workerId)).extra+=n(worker.hours);
    }
    // Never print private reimbursement, travel, costs, rates or notes.
    for(const expense of r.expenses || []) if(expense.isBillable===true && expense.type==='CANTIERE' && expense.description?.trim()) materials.push(expense.description.trim());
  }
  const rows=[...team.values()], sum=rows.reduce((s,r)=>s+r.regular+r.extra,0);
  // White header and thin rule; the company logo remains optional.
  const companyNameLines=split(company?.name || 'JobsReport',CW-42,11,true);
  companyNameLines.forEach((v,i)=>txt(v,M,y+i*4.5,11,true));
  txt(ref,W-M,y,9,true,muted,'right');y+=Math.max(1,companyNameLines.length)*4.5+5.5;
  font(18,true); const title=split(t('reports.interventionReport').toUpperCase(),CW,18,true); for(const l of title){txt(l,M,y,18,true);y+=7;}
  txt(L.copy.toUpperCase(),M,y,8,true,muted);txt(generated,W-M,y,8,false,muted,'right');y+=4;line(y);y+=7;
  const logo=company?.logoData;
  const headerTop=y;
  const companyWidth=logo?CW-39:CW;
  const companyText=[company?.address,company?.city,company?.country].filter(Boolean).join(', ');
  const contact=[company?.phone?'Tel: '+company.phone:'',company?.email?'Email: '+company.email:'',company?.vatNumber?'CVR: '+company.vatNumber:''].filter(Boolean).join('   ');
  for(const value of [companyText,contact]) if(value){for(const l of split(value,companyWidth,8)){txt(l,M,y,8,false,muted);y+=4;}}
  if(logo?.startsWith('data:image/')){try{const p=doc.getImageProperties(logo);const ratio=Math.min(31/p.width,18/p.height);doc.addImage(logo,p.fileType,W-M-p.width*ratio,headerTop-4,p.width*ratio,p.height*ratio);y=Math.max(y,headerTop+16);}catch{console.warn('Invalid company logo');}}
  y+=3;
  const leftX=M,rightX=M+CW/2+2,half=CW/2-5;
  txt(t('common.clients').toUpperCase(),leftX,y,7.5,true,muted);txt(t('common.projects').toUpperCase(),rightX,y,7.5,true,muted);y+=5;
  const clientLines=split(client?.name||'---',half,11,true),projectLines=split(project?.name||'---',half,11,true);
  clientLines.forEach((v,i)=>txt(v,leftX,y+i*4.5,11,true));projectLines.forEach((v,i)=>txt(v,rightX,y+i*4.5,11,true));
  y+=Math.max(clientLines.length,projectLines.length)*4.5;
  const addressLines=split(project?.address||'',half,8);addressLines.forEach((v,i)=>txt(v,rightX,y+i*4,8,false,muted));
  txt(t('reports.workPeriod')+': '+period,leftX,y,8,false,muted);y+=Math.max(1,addressLines.length)*4+4;
  line(y);y+=4;
  const cardW=(CW-4)/3;
  [[String(people.size).padStart(2,'0'),L.members],[amount(sum),L.personHours],[String(tasks.length).padStart(2,'0'),L.tasks]].forEach(([value,label],i)=>{
    const x=M+i*(cardW+2);doc.setFillColor(246,249,250);doc.setDrawColor(225,232,235);doc.roundedRect(x,y,cardW,20,1,1,'FD');
    txt(value,x+4,y+8,15,true,teal);const lines=split(label.toUpperCase(),cardW-7,7,true);lines.slice(0,2).forEach((v,j)=>txt(v,x+4,y+13+j*3.1,7,true,muted));
  });
  y+=26;
  section(L.scope);
  if(data.description?.trim())paragraph(data.description,9,dark);
  const groups=new Map<string,string[]>();for(const task of tasks){const list=groups.get(task.date)||[];list.push(task.text);groups.set(task.date,list);}
  for(const [day,list] of groups){
    if(from!==to){ensure(6);txt(day,M,y,8,true,muted);y+=5;}
    for(let i=0;i<list.length;i+=2){
      const pair=list.slice(i,i+2).map(s=>split(s,half-8,9));
      const height=Math.max(...pair.map(p=>p.length))*4.2+2.6;ensure(height);
      pair.forEach((ls,j)=>{const x=j?rightX:leftX;doc.setDrawColor(4,115,91);doc.setLineWidth(.3);doc.rect(x,y-3,3,3);doc.line(x+.45,y-1.6,x+1.25,y-.8);doc.line(x+1.25,y-.8,x+2.6,y-2.6);ls.forEach((v,k)=>txt(v,x+5,y+k*4.2,9));});
      y+=height;
    }
  }
  y+=2;
  if(extras.length){
    section(extraWorkLabel(lang));
    for(const extra of extras)paragraph((from!==to?extra.date+' - ':'')+extra.description+' ('+extra.status+')',8,dark);
  }
  section(t('reports.workTeam'),15);
  const cols=[...(from!==to?[{name:t('reports.headerDate'),key:'date' as const}]:[]),{name:t('reports.workerCol'),key:'name' as const},
    ...(rows.some(r=>r.overtime||r.festive||r.night)?[{name:t('reports.ordinaryHours'),key:'ordinary' as const}]:[]),
    ...(rows.some(r=>r.overtime)?[{name:t('reports.headerExtra'),key:'overtime' as const}]:[]),...(rows.some(r=>r.festive)?[{name:t('reports.headerFestive'),key:'festive' as const}]:[]),...(rows.some(r=>r.night)?[{name:t('reports.headerNight'),key:'night' as const}]:[]),...(rows.some(r=>r.extra)?[{name:extraWorkLabel(lang),key:'extra' as const}]:[]),{name:L.hours,key:'total' as const}];
  const body=rows.map(r=>cols.map(c=>c.key==='date'||c.key==='name'?printable(r[c.key]):amount(c.key==='total'?r.regular+r.extra:r[c.key])));
  const foot=cols.map(c=>c.key==='name'?printable(t('reports.totalTeamHours')).toUpperCase():c.key==='date'?'':amount(c.key==='total'?sum:rows.reduce((s,r)=>s+r[c.key as 'ordinary'|'overtime'|'festive'|'night'|'extra'],0)));
  const styles:Record<number,any>={};cols.forEach((c,i)=>styles[i]=c.key==='name'?{cellWidth:'auto'}:c.key==='date'?{cellWidth:25}:{halign:'right',cellWidth:cols.length>5?21:34});
  autoTable(doc,{startY:y,margin:{left:M,right:M,top:19,bottom:16},head:[cols.map(c=>printable(c.name))],body,foot:[foot],showFoot:'lastPage',theme:'plain',styles:{font:'NotoSans'},headStyles:{fillColor:[245,248,249],textColor:[71,85,105],fontStyle:'bold',fontSize:8},bodyStyles:{fontSize:9,textColor:[15,23,42],cellPadding:2,lineColor:[223,230,234],lineWidth:{bottom:.2,top:0,left:0,right:0}},footStyles:{fillColor:[241,248,245],textColor:[4,115,91],fontSize:8.5,fontStyle:'bold'},columnStyles:styles,didParseCell:cell=>{if(cell.section==='foot'&&cols[cell.column.index]?.key!=='name'&&cols[cell.column.index]?.key!=='date')cell.cell.styles.halign='right';}});
  y=(doc as any).lastAutoTable.finalY+8;
  if(materials.length){section(L.materials);for(const material of materials)paragraph(material,8,dark);}
  if(data.notes?.trim()){section(t('reports.interventionFinalNotes'));paragraph(data.notes,9,dark);}
  const signed=Boolean(data.signature && data.customerRepresentative?.trim());
  const proofLines=split(L.signatureCovers,CW,8);
  ensure((signed?44:31)+(proofLines.length*4)+(data.technicianConfirmed?7:0));
  section(L.acknowledgement);
  txt(L.workStatus+':',M,y,8.5,true,muted);txt(data.isCompleted===true?L.completed:data.isCompleted===false?L.notCompleted:L.unspecified,M+40,y,9,true,data.isCompleted===true?teal:dark);
  y+=5;
  txt(L.acknowledgement+': '+(signed?L.signed:L.pending),M,y,9,true,signed?teal:dark);y+=5;
  const satisfactionLabel=data.satisfaction==='yes'?t('common.yes'):data.satisfaction==='no'?t('common.no'):L.unspecified;
  paragraph(t('reports.satisfiedWithIntervention')+': '+satisfactionLabel,8,dark);
  txt(L.representative+':',M,y,8.5,false,muted);const repLines=split(data.customerRepresentative||'',CW-47,9);
  repLines.forEach((v,i)=>txt(v,M+47,y+i*4,9));if(!data.customerRepresentative){doc.setDrawColor(210,220,226);doc.line(M+47,y+1,W-M,y+1);}y+=Math.max(repLines.length,1)*4+1;
  const dateSigned=signed&&data.signedAt?dateEU(data.signedAt.slice(0,10)):'';
  txt(L.date+': '+dateSigned,M,y,8.5,false,muted);txt(t('reports.clientSignature')+':',rightX,y,8.5,false,muted);y+=3;
  if(signed){const props=doc.getImageProperties(data.signature);const ratio=Math.min((half-6)/props.width,20/props.height);doc.addImage(data.signature,props.fileType,rightX,y,props.width*ratio,props.height*ratio,undefined,'FAST');y+=22;}
  else{doc.setDrawColor(210,220,226);doc.line(M+20,y,rightX-8,y);doc.line(rightX,y+6,W-M,y+6);y+=9;}
  if(data.technicianConfirmed){paragraph(t('reports.interventionTechnicianPdf')+': '+(data.technicianName||'---'),8,dark);}
  if(signed)paragraph(L.signatureCovers,8,muted);
  if(data.photos?.length){ensure(7);txt(L.photosAttached+': '+data.photos.length,M,y,8.5,true,muted);y+=5;}
  // Photographs are separate, use original aspect ratio and optional captions;
  // no photo pages when no attachments were selected.
  const photoPage=(indices:number[])=>{
    doc.addPage();txt(t('reports.interventionPhotoDoc'),M,14,13,true);txt(ref,W-M,21,8,true,muted,'right');line(25);
    const slot=(H-43)/indices.length;
    indices.forEach((idx,i)=>{
      const top=30+i*slot;const caption=(data.photoCaptions?.[idx]||'').trim();const capLines=split(L.photo+' '+(idx+1)+(caption?' - '+caption:''),CW,9,true);
      capLines.forEach((l,j)=>txt(l,M,top+j*4,9,true));
      const boxY=top+capLines.length*4+2, boxH=slot-capLines.length*4-7;
      const props=doc.getImageProperties(data.photos[idx]);const scale=Math.min(CW/props.width,boxH/props.height);
      const iw=props.width*scale,ih=props.height*scale;
      doc.addImage(data.photos[idx],props.fileType,M+(CW-iw)/2,boxY+(boxH-ih)/2,iw,ih,undefined,'FAST');
    });
  };
  for(let i=0;i<(data.photos?.length||0);i+=2)photoPage(Array.from({length:Math.min(2,data.photos.length-i)},(_,j)=>i+j));
  const pages=doc.getNumberOfPages();
  for(let i=1;i<=pages;i++){doc.setPage(i);line(H-12);const footer=split([company?.name,'JobsReport',project?.name,ref].filter(Boolean).join(' | '),CW-28,7);txt(footer[0]||ref,M,H-7,7,false,muted);txt(i+' / '+pages,W-M,H-7,7,false,muted,'right');}
  const cleanProjName=String(project?.name||'Intervento').replace(/[^\p{L}\p{N}_-]+/gu,'_');
  return {doc,fileName:'Rapporto_Intervento_'+period.replace(/\//g,'-').replace(/\s+-\s+/g,'_a_')+'_'+cleanProjName+'.pdf'};
}
