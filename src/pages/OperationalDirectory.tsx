import { useUsers } from '../hooks/useUsers';
import { useSubcontractors } from '../hooks/useSubcontractors';
import { useTranslation } from '../contexts/LanguageContext';
import type { User } from '../types';

export default function OperationalDirectory({user, suppliers=false}:{user:User;suppliers?:boolean}) {
 const {t}=useTranslation(); const company=user.companyId||undefined;
 const staff=useUsers(suppliers?undefined:company,user.id);
 const subs=useSubcontractors(suppliers?company:undefined,user.id);
 const rows=(suppliers?subs.data:staff.data)||[];
 return <div className="space-y-4"><h1 className="text-xl font-bold">{t(suppliers?'common.subcontractors':'common.personnel')}</h1>
   {rows.map(r=><div key={r.id} className="bg-white rounded-xl border p-4"><strong>{r.name}</strong>
   {r.phone && <p><a className="text-blue-700" href={'tel:'+r.phone}>{r.phone}</a></p>}
   {suppliers&&r.contactPerson&&<p>{r.contactPerson}</p>}</div>)}
 </div>;
}
