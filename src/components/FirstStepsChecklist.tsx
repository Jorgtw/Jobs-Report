import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../contexts/LanguageContext';

const steps = [
  { id: 'company', label: 'dashboard.firstStepsCompany', path: '/profile?tab=company' },
  { id: 'client', label: 'dashboard.firstStepsClient', path: '/clients' },
  { id: 'people', label: 'dashboard.firstStepsPeople', path: '/personnel' },
  { id: 'project', label: 'dashboard.firstStepsProject', path: '/projects' },
  { id: 'report', label: 'dashboard.firstStepsReport', path: '/reports' },
] as const;

type ChecklistState = { completed: string[]; hidden: boolean };

function loadChecklist(key: string): ChecklistState {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    return {
      completed: Array.isArray(saved.completed) ? saved.completed.filter((id: unknown) => typeof id === 'string') : [],
      hidden: saved.hidden === true,
    };
  } catch {
    return { completed: [], hidden: false };
  }
}

const FirstStepsChecklist: React.FC<{ companyId: string; userId: string }> = ({ companyId, userId }) => {
  const { t } = useTranslation();
  const storageKey = `jobsreport.firstSteps.v1.${companyId}.${userId}`;
  const [state, setState] = useState<ChecklistState>(() => loadChecklist(storageKey));

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(state)); }
    catch { /* The guide remains usable for the current session. */ }
  }, [storageKey, state]);

  if (state.hidden) {
    return <button type="button" onClick={() => setState(prev => ({ ...prev, hidden: false }))} className="mb-3 text-sm font-semibold text-blue-700 underline">{t('dashboard.firstStepsShow')}</button>;
  }

  return (
    <section aria-labelledby="first-steps-title" className="mb-3 rounded-2xl border border-blue-100 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <h2 id="first-steps-title" className="text-sm font-bold text-slate-900">{t('dashboard.firstStepsTitle')}</h2>
        <button type="button" onClick={() => setState(prev => ({ ...prev, hidden: true }))} className="text-xs font-semibold text-blue-700 underline">{t('dashboard.firstStepsHide')}</button>
      </div>
      <p className="mt-1 text-xs text-slate-600">{t('dashboard.firstStepsHint')}</p>
      <ol className="mt-3 space-y-2">
        {steps.map(step => (
          <li key={step.id} className="flex items-center gap-3">
            <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-slate-800">
              <input type="checkbox" checked={state.completed.includes(step.id)} onChange={event => {
                const checked = event.target.checked;
                setState(prev => ({ ...prev, completed: checked ? [...prev.completed.filter(id => id !== step.id), step.id] : prev.completed.filter(id => id !== step.id) }));
              }} />
              <span>{t(step.label)}</span>
            </label>
            <Link to={step.path} aria-label={`${t('dashboard.firstStepsOpen')}: ${t(step.label)}`} className="shrink-0 text-xs font-semibold text-blue-700 underline">{t('dashboard.firstStepsOpen')}</Link>
          </li>
        ))}
      </ol>
    </section>
  );
};
export default FirstStepsChecklist;
