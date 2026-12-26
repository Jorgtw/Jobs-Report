import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AmountInput } from '../../src/components/AmountInput';
import { TotalHoursInput } from '../../src/components/TotalHoursInput';
import { calculateReportHours } from '../../src/utils/reportHours';

function Fixture() {
  const [start, setStart] = useState('08:00');
  const [end, setEnd] = useState('17:00');
  const [pause, setPause] = useState(1);
  const [manual, setManual] = useState<number>();
  const [helperManual, setHelperManual] = useState<number>();
  const [helperPause, setHelperPause] = useState(1);
  const [extra, setExtra] = useState(0);
  const personal = calculateReportHours(start, end, pause, manual);
  const helper = calculateReportHours(start, end, helperPause, helperManual);
  return <main>
    <label>Start<input type="time" value={start} onChange={e => setStart(e.target.value)} /></label>
    <label>End<input type="time" value={end} onChange={e => setEnd(e.target.value)} /></label>
    <label>Pause<AmountInput value={pause} min="0" step="0.25" onValueChange={v => setPause(v ?? 0)} /></label>
    <label>Extra<AmountInput value={extra} min="0" step="0.25" onValueChange={v => setExtra(v ?? 0)} /></label>
    <TotalHoursInput label="Main total" calculatedHours={calculateReportHours(start, end, pause)} manualHours={manual} onManualChange={setManual} manualLabel="Manual total" resetLabel="Reset main total" resetText="Auto" />
    <label>Helper pause<AmountInput value={helperPause} min="0" step="0.25" onValueChange={v => setHelperPause(v ?? 0)} /></label>
    <TotalHoursInput label="Helper total" calculatedHours={calculateReportHours(start, end, helperPause)} manualHours={helperManual} onManualChange={setHelperManual} manualLabel="Manual total" resetLabel="Reset helper total" resetText="Auto" />
    <output data-testid="team-total">{personal + helper}</output>
    <output data-testid="ordinary">{Math.max(0, personal - extra)}</output>
    <output data-testid="manual">{manual ?? 'auto'}</output>
    <button type="button">Blur</button>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
