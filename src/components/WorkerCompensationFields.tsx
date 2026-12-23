import { useEffect, useState } from 'react';
import type { WorkerCompensation } from '../types';
import { useTranslation } from '../contexts/LanguageContext';

export function WorkerCompensationFields({ value, onChange, defaultHourlyRate }: { value: WorkerCompensation; onChange: (value: WorkerCompensation) => void; defaultHourlyRate?: number }) {
  const { t, lang } = useTranslation();
  const [editingRate, setEditingRate] = useState(false);
  const [rateDraft, setRateDraft] = useState('');
  useEffect(() => {
    if (!editingRate) setRateDraft(String(value.hourlyRate ?? defaultHourlyRate ?? ''));
  }, [value.hourlyRate, defaultHourlyRate, editingRate]);
  const rateHints: Record<string, { inherited: string; custom: string }> = {
    it: { inherited: 'Tariffa della scheda personale. Modificala per questo progetto.', custom: 'Tariffa specifica del progetto. Svuota il campo per usare quella della scheda personale.' },
    en: { inherited: 'Rate from the personnel record. Change it for this project.', custom: 'Project-specific rate. Clear the field to use the personnel record rate.' },
    da: { inherited: 'Sats fra medarbejderkortet. Ret den for dette projekt.', custom: 'Projektspecifik sats. Ryd feltet for at bruge medarbejderens sats.' },
    es: { inherited: 'Tarifa de la ficha del personal. Cámbiala para este proyecto.', custom: 'Tarifa específica del proyecto. Vacía el campo para usar la tarifa de la ficha.' },
    pl: { inherited: 'Stawka z karty pracownika. Zmień ją dla tego projektu.', custom: 'Stawka dla projektu. Wyczyść pole, aby użyć stawki z karty pracownika.' },
    tr: { inherited: 'Personel kartındaki ücret. Bu proje için değiştirebilirsiniz.', custom: 'Projeye özel ücret. Personel kartındaki ücreti kullanmak için alanı temizleyin.' }
  };
  const visitLabels: Record<string, { method: string; amount: string }> = {
    it: { method: 'Per intervento', amount: 'Compenso per intervento' },
    en: { method: 'Per visit', amount: 'Pay per visit' },
    es: { method: 'Por intervención', amount: 'Compensación por intervención' },
    da: { method: 'Pr. besøg', amount: 'Betaling pr. besøg' },
    pl: { method: 'Za wizytę', amount: 'Wynagrodzenie za wizytę' },
    tr: { method: 'İş başına', amount: 'İş başına ödeme' }
  };
  const visit = visitLabels[lang] || visitLabels.en;
  const cls = 'w-full rounded border border-slate-300 p-2 text-sm';
  return <div className="grid sm:grid-cols-3 gap-3">
    <label>{t('reports.compensationMethod')}<select className={cls} value={value.method} onChange={e => onChange({ ...value, method: e.target.value as WorkerCompensation['method'] })}>
      <option value="HOURLY">{t('reports.compensationHourly')}</option><option value="PER_UNIT">{t('reports.compensationPerUnit')}</option><option value="PER_VISIT">{visit.method}</option><option value="FIXED_PROJECT">{t('reports.compensationFixed')}</option>
    </select></label>
    {value.method === 'HOURLY' && <label>{t('reports.projectHourlyRate')}<input className={cls} type="number" min="0" max="1000000000000" step="0.01" placeholder={t('reports.projectHourlyRateDefault')} value={rateDraft} onFocus={() => setEditingRate(true)} onBlur={() => setEditingRate(false)} onChange={e => { setRateDraft(e.target.value); onChange({ ...value, hourlyRate: e.target.value === '' ? undefined : Number(e.target.value) }); }} /><span className="block mt-1 text-xs text-slate-500">{value.hourlyRate == null ? (rateHints[lang] || rateHints.en).inherited : (rateHints[lang] || rateHints.en).custom}</span></label>}
    {value.method === 'PER_UNIT' && <><label>{t('reports.unitRate')}<input className={cls} required type="number" min="0" step="0.01" value={value.unitRate ?? ''} onChange={e => onChange({ ...value, unitRate: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
      <label>{t('reports.unitName')}<input className={cls} maxLength={80} value={value.unitName || ''} onChange={e => onChange({ ...value, unitName: e.target.value })} /></label></>}
    {value.method === 'FIXED_PROJECT' && <label>{t('reports.fixedAmount')}<input className={cls} required type="number" min="0" step="0.01" value={value.fixedAmount ?? ''} onChange={e => onChange({ ...value, fixedAmount: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>}
    {value.method === 'PER_VISIT' && <label>{visit.amount}<input className={cls} required type="number" min="0" max="1000000000000" step="0.01" value={value.fixedAmount ?? ''} onChange={e => onChange({ ...value, fixedAmount: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>}
  </div>;
}



