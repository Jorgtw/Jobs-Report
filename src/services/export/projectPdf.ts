import { jsPDF } from 'jspdf';
import { type Language, resolveKey } from '../../i18n';
import type { Client, Project, User } from '../../types';
import { notoSansRegular, notoSansBold } from './fonts/notoSans';

const locales: Record<Language, string> = { it:'it-IT', en:'en-GB', es:'es-ES', da:'da-DK', pl:'pl-PL', tr:'tr-TR' };

/** Operational sheet: deliberately allowlist fields; no financials, credentials or private notes. */
export function buildProjectPdf(project: Project, client: Client | undefined, personnel: User[], companyName: string | undefined, lang: Language, now = new Date()) {
  const t = (key: string) => resolveKey(lang, key);
  const doc = new jsPDF({orientation:'p', unit:'mm', format:'a4', putOnlyUsedFonts:true});
  doc.addFileToVFS('NotoSans-Regular.ttf', notoSansRegular);
  doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'normal');
  doc.addFileToVFS('NotoSans-Bold.ttf', notoSansBold);
  doc.addFont('NotoSans-Bold.ttf', 'NotoSans', 'bold');
  const W=210, H=297, M=15, CW=W-2*M, bottom=H-22;
  const title=t('projects.pdfTitle'), generated=now.toLocaleDateString(locales[lang]);
  let y=17;
  const font=(size:number,bold=false)=>{doc.setFont('NotoSans',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(24,30,39)};
  const txt=(value:string,x:number,py:number,size=10,bold=false)=>{font(size,bold);doc.text(value,x,py)};
  const split=(value:string,width:number,size=10,bold=false):string[]=>{font(size,bold);return doc.splitTextToSize(value,width)};
  const line=(py:number)=>{doc.setDrawColor(185,190,195);doc.setLineWidth(.25);doc.line(M,py,W-M,py)};
  const next=()=>{doc.addPage();txt(title,M,13,10,true);line(16);y=23};
  const ensure=(h:number)=>{if(y+h>bottom)next()};
  const para=(value:string,size=10,bold=false,indent=0)=>{for(const l of split(value||'—',CW-indent,size,bold)){ensure(5);txt(l,M+indent,y,size,bold);y+=5}y+=2};
  const section=(name:string)=>{ensure(17);y+=3;txt(name,M,y,11,true);line(y+2);y+=8};
  const field=(label:string,value?:string)=>{if(value?.trim()){ensure(12);para(label,8,true);para(value)}};
  para(companyName||'JobsReport',11,true);
  para(title,19,true);
  para(project.name,16,true);
  para(generated,9);
  line(y);y+=7;
  field(t('projects.client'),project.isInternal?t('projects.activityInternal'):client?.name);
  field(t('projects.address'),project.address);
  field(t('projects.status'),t(project.status==='closed'?'projects.statusClosed':'projects.statusActive'));
  section(t('projects.descriptionLabel'));
  para(project.description||t('common.noData'));
  const tasks=project.checklist||[];
  if(tasks.length){
    section(t('projects.checklistTitle')+' ('+tasks.filter(task=>task.done).length+'/'+tasks.length+')');
    for(const task of tasks) {
      const lines=split(task.text||'—',CW-9,10);
      ensure(6);
      doc.setDrawColor(30);doc.setLineWidth(.35);doc.rect(M,y-3.4,3.8,3.8);
      if(task.done){doc.line(M+.7,y-1.6,M+1.6,y-.5);doc.line(M+1.6,y-.5,M+3.1,y-2.7)}
      for(const value of lines){ensure(5);txt(value,M+7,y);y+=5}
      y+=2;
    }
  }
  const main=[project.siteContactName,project.siteContactRole,project.siteContactPhone,project.siteContactEmail].filter(Boolean).join(' | ');
  const clientContact=[client?.mainContactName,client?.mainContactPhone,client?.email].filter(Boolean).join(' | ');
  const additional=(project.additionalContacts||[]).map(c=>[c.name,c.phone,c.email].filter(Boolean).join(' | ')).filter(Boolean);
  if(main||clientContact||additional.length) {
    section(t('projects.pdfContacts'));
    field(t('projects.contactPerson'),main);
    if(clientContact&&clientContact!==main)field(t('projects.client')+' - '+t('projects.clientContact'),clientContact);
    if(additional.length){ensure(12);para(t('projects.additionalContacts'),8,true);for(const contact of additional)para(contact)}
  }
  const assigned=personnel.filter(p=>project.assignedWorkerIds?.includes(p.id));
  if(assigned.length){section(t('projects.pdfPersonnel'));for(const p of assigned)para(p.name)}
  // Footer avoids truncation/overlap even for long project names.
  const pages=doc.getNumberOfPages();
  for(let page=1;page<=pages;page++){doc.setPage(page);line(H-15);txt('JobsReport',M,H-9,8);font(8);doc.text(page+' / '+pages,W-M,H-9,{align:'right'})}
  const name=project.name.replace(/[^\p{L}\p{N}_-]+/gu,'_').slice(0,100)||'project';
  return {doc,fileName:'Project_'+name+'.pdf'};
}
