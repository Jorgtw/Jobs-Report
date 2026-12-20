import { canApproveExtraWork, type ExtraWork, type ExtraWorkPricing } from '../services/extraWork';

const labels = {
  it: { title: 'Lavori extra', add: 'Aggiungi extra', description: 'Descrizione', method: 'Calcolo', fixed: 'Per intervento', hourly: 'A ore', hours: 'Ore extra', fixedPrice: 'Prezzo al cliente', hourlyPrice: 'Tariffa al cliente per ora', pending: 'Da verificare', approved: 'Approvato', approve: 'Approva', reopen: 'Riapri', remove: 'Rimuovi', incomplete: 'Inserisci descrizione e prezzo per approvare.' },
  en: { title: 'Extra work', add: 'Add extra', description: 'Description', method: 'Pricing', fixed: 'Per visit', hourly: 'Hourly', hours: 'Extra hours', fixedPrice: 'Customer price', hourlyPrice: 'Customer hourly rate', pending: 'To review', approved: 'Approved', approve: 'Approve', reopen: 'Reopen', remove: 'Remove', incomplete: 'Enter a description and price to approve.' },
  es: { title: 'Trabajos adicionales', add: 'Añadir extra', description: 'Descripción', method: 'Cálculo', fixed: 'Por intervención', hourly: 'Por horas', hours: 'Horas extra', fixedPrice: 'Precio al cliente', hourlyPrice: 'Tarifa por hora al cliente', pending: 'Por revisar', approved: 'Aprobado', approve: 'Aprobar', reopen: 'Reabrir', remove: 'Eliminar', incomplete: 'Introduce descripción y precio para aprobar.' },
  da: { title: 'Ekstra arbejde', add: 'Tilføj ekstra', description: 'Beskrivelse', method: 'Beregning', fixed: 'Pr. besøg', hourly: 'Pr. time', hours: 'Ekstra timer', fixedPrice: 'Pris til kunden', hourlyPrice: 'Timepris til kunden', pending: 'Til gennemgang', approved: 'Godkendt', approve: 'Godkend', reopen: 'Genåbn', remove: 'Fjern', incomplete: 'Angiv beskrivelse og pris for at godkende.' },
  pl: { title: 'Prace dodatkowe', add: 'Dodaj pracę', description: 'Opis', method: 'Rozliczenie', fixed: 'Za wizytę', hourly: 'Godzinowo', hours: 'Dodatkowe godziny', fixedPrice: 'Cena dla klienta', hourlyPrice: 'Stawka godzinowa dla klienta', pending: 'Do sprawdzenia', approved: 'Zatwierdzone', approve: 'Zatwierdź', reopen: 'Otwórz ponownie', remove: 'Usuń', incomplete: 'Podaj opis i cenę, aby zatwierdzić.' },
  tr: { title: 'Ek işler', add: 'Ek iş ekle', description: 'Açıklama', method: 'Hesaplama', fixed: 'İş başına', hourly: 'Saatlik', hours: 'Ek saat', fixedPrice: 'Müşteri fiyatı', hourlyPrice: 'Müşteri saat ücreti', pending: 'İncelenecek', approved: 'Onaylandı', approve: 'Onayla', reopen: 'Yeniden aç', remove: 'Kaldır', incomplete: 'Onay için açıklama ve fiyat girin.' }
} as const;

interface Props {
  value: ExtraWork[];
  onChange: (items: ExtraWork[]) => void;
  lang: keyof typeof labels;
  canPrice: boolean;
  workers: { id: string; name: string }[];
  disabled?: boolean;
}

const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900';
const numeric = (value: string): number | undefined => value === '' ? undefined : Number(value);

export function ExtraWorkEditor({ value, onChange, lang, canPrice, workers, disabled = false }: Props) {
  const l = labels[lang] || labels.en;
  const edit = (id: string, patch: Partial<ExtraWork>) => onChange(value.map(item =>
    item.id === id ? { ...item, ...patch, status: 'PENDING' } : item
  ));
  const setStatus = (id: string, status: ExtraWork['status']) => onChange(value.map(item =>
    item.id === id ? { ...item, status } : item
  ));
  return <section className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50 p-4">
    <div className="flex items-center justify-between gap-3">
      <h3 className="font-bold text-slate-900">{l.title}</h3>
      <button type="button" disabled={disabled} onClick={() => onChange([...value, { id: crypto.randomUUID(), description: '', pricing: 'FIXED', status: 'PENDING', workers: !canPrice && workers.length === 1 ? [{ workerId: workers[0].id, hours: 0 }] : [] }])}
        className="rounded-lg bg-white px-3 py-2 text-sm font-bold text-blue-700 disabled:opacity-50">{l.add}</button>
    </div>
    {value.map(item => <div key={item.id} className="space-y-3 rounded-xl border border-blue-100 bg-white p-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-bold text-slate-600">{item.status === 'APPROVED' ? l.approved : l.pending}</span>
        <button type="button" disabled={disabled} onClick={() => onChange(value.filter(x => x.id !== item.id))}
          className="text-sm text-red-700 disabled:opacity-50">{l.remove}</button>
      </div>
      <label className="block text-xs font-bold text-slate-700">{l.description}
        <input required disabled={disabled} value={item.description} onChange={e => edit(item.id, { description: e.target.value })} className={input} />
      </label>
      <label className="block text-xs font-bold text-slate-700">{l.method}
        <select disabled={disabled} value={item.pricing} onChange={e => edit(item.id, { pricing: e.target.value as ExtraWorkPricing })} className={input}>
          <option value="FIXED">{l.fixed}</option><option value="HOURLY">{l.hourly}</option>
        </select>
      </label>
      {workers.map(worker => {
        const entry = item.workers.find(w => w.workerId === worker.id);
        const setWorker = (patch: { hours?: number; compensation?: number }) => edit(item.id, {
          workers: item.workers.map(w => w.workerId === worker.id ? { ...w, ...patch } : w)
        });
        return <div key={worker.id} className="space-y-2">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={disabled} checked={!!entry}
            onChange={e => edit(item.id, { workers: e.target.checked ? [...item.workers, { workerId: worker.id, hours: 0 }] : item.workers.filter(w => w.workerId !== worker.id) })} />{worker.name}</label>
          {entry && <label className="block text-xs font-bold text-slate-700">{l.hours}
            <input type="number" min="0" step="0.01" disabled={disabled} value={entry.hours} onChange={e => setWorker({ hours: numeric(e.target.value) ?? 0 })} className={input} />
          </label>}
          {entry && canPrice && <label className="block text-xs font-bold text-slate-700">{({ it: 'Compenso extra', en: 'Extra compensation', es: 'Compensación adicional', da: 'Ekstra betaling', pl: 'Dodatkowe wynagrodzenie', tr: 'Ek ödeme' })[lang]}
            <input type="number" min="0" step="0.01" disabled={disabled} value={entry.compensation ?? ''} onChange={e => setWorker({ compensation: numeric(e.target.value) })} className={input} />
          </label>}
        </div>;
      })}
      {canPrice && <label className="block text-xs font-bold text-slate-700">{item.pricing === 'FIXED' ? l.fixedPrice : l.hourlyPrice}
        <input type="number" min="0" step="0.01" disabled={disabled} value={(item.pricing === 'FIXED' ? item.fixedPrice : item.hourlyPrice) ?? ''}
          onChange={e => edit(item.id, item.pricing === 'FIXED' ? { fixedPrice: numeric(e.target.value) } : { hourlyPrice: numeric(e.target.value) })} className={input} />
      </label>}
      {canPrice && <div>
        {item.status === 'PENDING' && <button type="button" disabled={disabled || !canApproveExtraWork(item)} onClick={() => setStatus(item.id, 'APPROVED')}
          className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{l.approve}</button>}
        {item.status === 'APPROVED' && <button type="button" disabled={disabled} onClick={() => setStatus(item.id, 'PENDING')}
          className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-bold text-slate-800 disabled:opacity-50">{l.reopen}</button>}
        {item.status === 'PENDING' && !canApproveExtraWork(item) && <p className="mt-1 text-xs text-slate-500">{l.incomplete}</p>}
      </div>}
    </div>)}
  </section>;
}
