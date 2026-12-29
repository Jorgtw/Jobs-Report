import { jsPDF } from 'jspdf';
import { type Language, resolveKey } from '../../i18n';
import type { Client, Project, User } from '../../types';
import { notoSansRegular, notoSansBold } from './fonts/notoSans';

const locales: Record<Language, string> = { it:'it-IT', en:'en-GB', es:'es-ES', da:'da-DK', pl:'pl-PL', tr:'tr-TR' };
const roles = { supervisor:'projects.roleSupervisor', operator:'projects.roleOperator', admin:'projects.roleAdmin', superadmin:'projects.roleSuperadmin' } as const;
const order = { supervisor:0, operator:1, admin:2, superadmin:3 } as const;

/** Operational sheet: deliberately allowlist fields; no financials, credentials or private notes. */
export function buildProjectPdf(project: Project, client: Client | undefined, personnel: User[], companyName: string | undefined, lang: Language, now = new Date(), includeInternalNotes = false) {
  const t = (key: string) => resolveKey(lang, key);
  const doc = new jsPDF({orientation:'p', unit:'mm', format:'a4', putOnlyUsedFonts:true});
  doc.addFileToVFS('NotoSans-Regular.ttf', notoSansRegular);
  doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'normal');
  doc.addFileToVFS('NotoSans-Bold.ttf', notoSansBold);
  doc.addFont('NotoSans-Bold.ttf', 'NotoSans', 'bold');
  const W=210, H=297, M=13, CW=W-2*M, gap=8, half=(CW-gap)/2, right=M+half+gap, bottom=H-22, lh=4.4;
  const title=t('projects.pdfTitle'), generated=now.toLocaleDateString(locales[lang]);
  let y=15;
  const font=(size:number,bold=false)=>{doc.setFont('NotoSans',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(24,30,39)};
  const txt=(value:string,x:number,py:number,size=10,bold=false)=>{font(size,bold);doc.text(value,x,py)};
  const split=(value:string,width:number,size=10,bold=false):string[]=>{font(size,bold);return doc.splitTextToSize(value||'-',width)};
  const line=(py:number)=>{doc.setDrawColor(185,190,195);doc.setLineWidth(.25);doc.line(M,py,W-M,py)};
  const next=()=>{doc.addPage();txt(title,M,12,10,true);line(15);y=22};
  const ensure=(h:number)=>{if(y+h>bottom)next()};
  const para=(value:string,size=10,bold=false)=>{for(const l of split(value,CW,size,bold)){ensure(lh);txt(l,M,y,size,bold);y+=lh}y+=2};
  const section=(name:string)=>{ensure(19);y+=2;txt(name,M,y,11,true);line(y+2);y+=8};
  type Cell={label:string,value:string};
  // Keep the label with its value; long values flow together onto continuation pages.
  const pair=(a:Cell,b?:Cell)=>{
    const c=[a,b].map(v=>v?[...split(v.label,half,8,true).map(s=>({s,b:true,size:8})),...split(v.value,half,10).map(s=>({s,b:false,size:10}))]:[]);
    const rows=Math.max(...c.map(x=>x.length));
    if(rows*lh<=bottom-23)ensure(rows*lh+2);
    else ensure(2*lh);
    for(let i=0;i<rows;i++){ensure(lh);c.forEach((ls,j)=>{if(ls[i]){const {s,b,size}=ls[i];txt(s,j?right:M,y,size,b)}});y+=lh}
    y+=2;
  };
  // Title and status/date sit side by side, with the site and client just below.
  const mainWidth=CW-52, headerRight=M+mainWidth+6;
  const mainHeader=[...split(companyName||'JobsReport',mainWidth,10,true).map(s=>({s,size:10,h:6.5})),...split(title,mainWidth,17,true).map(s=>({s,size:17,h:8})),...split(project.name,mainWidth,14,true).map(s=>({s,size:14,h:6.5}))];
  const status=t(project.status==='closed'?'projects.statusClosed':'projects.statusActive');
  const statusLines=[...split(t('projects.status'),46,8,true).map(s=>({s,b:true})),...split(status,46,9).map(s=>({s,b:true})),...split(generated,46,9).map(s=>({s,b:false}))];
  const start=y; let hy=start;
  for(const entry of mainHeader){ensure(entry.h);txt(entry.s,M,y,entry.size,true);y+=entry.h}
  for(const entry of statusLines){txt(entry.s,headerRight,hy,9,entry.b);hy+=4.5}
  y=Math.max(y,hy)+3;line(y);y+=6;
  pair({label:t('projects.client'),value:project.isInternal?t('projects.activityInternal'):client?.name||'-'},{label:t('projects.address'),value:project.address||'-'});
  section(t('projects.descriptionLabel'));para(project.description||t('common.noData'));
  // Private note content is opt-in and passed only by the admin UI.
  if(includeInternalNotes && project.notes?.trim()){
    section(t('projects.internalNotes'));para(project.notes,9.5);
  }
  const tasks=project.checklist||[];
  if(tasks.length){
    section(t('projects.checklistTitle')+' ('+tasks.filter(task=>task.done).length+'/'+tasks.length+')');
    for(let i=0;i<tasks.length;i+=2){
      const entries=tasks.slice(i,i+2).map(task=>({task,lines:split(task.text||'-',half-7,9.5)}));
      const rows=Math.max(...entries.map(e=>e.lines.length));
      // Normal rows stay together, even across a page break. Exceptionally long tasks flow.
      const rowHeight=rows*lh+2;
      if(rowHeight<=bottom-23)ensure(rowHeight);else ensure(lh);
      for(let k=0;k<rows;k++){
        ensure(lh);
        entries.forEach(({task,lines},j)=>{
          if(!lines[k])return;
          const x=j?right:M;
          if(k===0){doc.setDrawColor(30);doc.setLineWidth(.31);doc.rect(x,y-3.1,3.4,3.4);if(task.done){doc.line(x+.6,y-1.6,x+1.4,y-.6);doc.line(x+1.4,y-.6,x+2.9,y-2.6)}}
          txt(lines[k],x+6,y,9.5);
        });
        y+=lh;
      }
      y+=2;
    }
  }
  const main=[project.siteContactName,project.siteContactRole,project.siteContactPhone,project.siteContactEmail].filter(Boolean).join('\n');
  const clientContact=[client?.mainContactName,client?.mainContactPhone,client?.email].filter(Boolean).join('\n');
  const additional=(project.additionalContacts||[]).map(c=>({label:c.name||t('projects.contactPerson'),value:[c.phone,c.email].filter(Boolean).join('\n')||'-'})).filter(c=>c.label||c.value);
  const contacts:Cell[]=[];
  if(main)contacts.push({label:t('projects.contactPerson'),value:main});
  if(clientContact&&clientContact!==main)contacts.push({label:t('projects.client')+' - '+t('projects.clientContact'),value:clientContact});
  contacts.push(...additional);
  if(contacts.length){section(t('projects.pdfContacts'));for(let i=0;i<contacts.length;i+=2)pair(contacts[i],contacts[i+1])}
  // Only print project-assigned personnel already visible to the signed-in user.
  const assigned=personnel.filter(p=>project.assignedWorkerIds?.includes(p.id)).sort((a,b)=>(order[a.role]??9)-(order[b.role]??9)||a.name.localeCompare(b.name,locales[lang]));
  if(assigned.length){
    section(t('projects.pdfPersonnel')+' ('+assigned.length+')');
    const xs=[M,M+78,M+128], widths=[74,46,54];
    const head=()=>{ensure(12);[t('projects.personName'),t('projects.personRole'),t('projects.personPhone')].forEach((label,i)=>txt(label,xs[i],y,8,true));line(y+2);y+=7};
    head();
    for(const person of assigned){
      const cols=[person.name,roles[person.role]?t(roles[person.role]):'-',person.phone?.trim()||'-'].map((value,i)=>split(value,widths[i],9.5));
      const rows=Math.max(...cols.map(c=>c.length));
      if(rows*lh+3>bottom-y&&rows*lh+12<bottom-23){next();head()}
      for(let k=0;k<rows;k++){
        if(y+lh>bottom){next();head()}
        cols.forEach((ls,j)=>{if(ls[k])txt(ls[k],xs[j],y,9.5,j===0)});y+=lh;
      }
      line(y-.5);y+=2;
    }
  }

  // Footer avoids truncation/overlap even for long project names.
  const pages=doc.getNumberOfPages();
  for(let page=1;page<=pages;page++){doc.setPage(page);line(H-15);txt('JobsReport',M,H-9,8);font(8);doc.text(page+' / '+pages,W-M,H-9,{align:'right'})}
  const name=project.name.replace(/[^\p{L}\p{N}_-]+/gu,'_').slice(0,100)||'project';
  return {doc,fileName:'Project_'+name+(includeInternalNotes ? '_Internal' : '')+'.pdf'};
}
