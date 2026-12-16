import React from 'react';
import { createRoot } from 'react-dom/client';
import { LanguageProvider, useTranslation } from '../src/contexts/LanguageContext';
import ProjectsView from '../src/pages/ProjectsView';
import '../src/index.css';
function Demo() {
 const {lang,setLang}=useTranslation();
 return <main className="max-w-6xl mx-auto p-4"><div className="mb-4 p-4 bg-amber-50 border border-amber-300 rounded-xl text-sm"><strong>ANTEPRIMA LOCALE — PROGETTI, CHECKLIST E CONTATTI.</strong> Dati fittizi salvati solo in questo browser. Nessun collegamento all’app o al database online.</div><label className="block mb-4">Lingua: <select value={lang} onChange={e=>setLang(e.target.value as any)}>{['it','en','es','da','pl','tr'].map(l=><option key={l}>{l}</option>)}</select></label><ProjectsView user={{id:'demo-admin',name:'Admin prova',username:'demo',password:'',role:'admin',status:'active',companyId:'demo-company',createdAt:0}} /></main>;
}
createRoot(document.getElementById('root')!).render(<LanguageProvider><Demo /></LanguageProvider>);
