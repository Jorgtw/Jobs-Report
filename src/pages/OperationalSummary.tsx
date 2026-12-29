import { useReports } from '../hooks/useReports';
import { useProjects } from '../hooks/useProjects';
import { useClients } from '../hooks/useClients';
import { useTranslation } from '../contexts/LanguageContext';
import type { User } from '../types';

export default function OperationalSummary({user}:{user:User}) {
 const {t}=useTranslation(), company=user.companyId||undefined;
 const {data:reports=[]}=useReports(company,user.id);
 const {data:projects=[]}=useProjects(company,user.id);
 const {data:clients=[]}=useClients(company,user.id);
 return <section className="space-y-4"><h1 className="text-xl font-bold">{t('common.workSummary')}</h1>
  {projects.map(p=>{const rs=reports.filter(r=>r.projectId===p.id);const hours=rs.reduce((s,r)=>s+(r.totalHours||0)+(r.additionalWorkers||[]).reduce((a,w)=>a+(w.totalHours||0),0)+(r.extraWork||[]).reduce((a,e)=>a+e.workers.reduce((b,w)=>b+(w.hours||0),0),0),0);return <div key={p.id} className="rounded-xl border bg-white p-4"><strong>{p.name}</strong><p>{clients.find(c=>c.id===p.clientId)?.name||''}</p><p>{t('common.reports')}: {rs.length} · {t('reports.totalHoursLabel')}: {hours.toFixed(2)} h</p></div>})}
 </section>;
}
