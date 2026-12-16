import { useState } from 'react';
const key = 'jobs-report-2-project-demo-v1';
const initial = () => { try { return JSON.parse(localStorage.getItem(key) || 'null') || [{ id:'demo-project', clientId:'demo-client', name:'Pulizia uffici - esempio', description:'Attività ricorrenti', checklist:[{id:'one',text:'Pulire i pavimenti',done:false},{id:'two',text:'Pulire le superfici',done:true}], status:'active', createdAt:Date.now() }]; } catch { return []; } };
export const useProjects = () => {
 const [data,setData] = useState<any[]>(initial);
 const save = (next:any[]) => { localStorage.setItem(key,JSON.stringify(next)); setData(next); };
 return {data,createProject:{mutateAsync:async (project:any) => save([...data,{...project,id:crypto.randomUUID(),createdAt:Date.now()}])},updateProject:{mutateAsync:async ({id,data:project}:any) => save(data.map(p=>p.id===id?{...p,...project}:p))},deleteProject:{mutateAsync:async (id:string) => save(data.filter(p=>p.id!==id))}};
};
