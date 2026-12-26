import React from 'react';
import { AmountInput } from './AmountInput';

interface TotalHoursInputProps {
  calculatedHours: number;
  manualHours?: number;
  onManualChange: (value: number | undefined) => void;
  label: string;
  manualLabel: string;
  resetLabel: string;
  resetText: string;
}

/** Automatic hours are visible; an intentional override can always be cleared. */
export function TotalHoursInput({ calculatedHours, manualHours, onManualChange, label, manualLabel, resetLabel, resetText }: TotalHoursInputProps): React.ReactElement {
  const manual = manualHours !== undefined && manualHours !== null;
  return <div className="min-w-0 flex flex-col gap-0.5">
    <AmountInput
      min="0"
      step="0.01"
      value={manualHours ?? calculatedHours}
      onValueChange={onManualChange}
      onFocus={event => { if (!manual) event.currentTarget.select(); }}
      aria-label={label}
      title={manual ? manualLabel : label}
      className={`w-full min-w-0 px-1 py-1 bg-white border rounded-lg text-center font-black outline-none h-[30px] text-[11px] sm:text-sm ${manual ? 'border-amber-400 text-amber-700' : 'border-slate-200 text-blue-600'}`}
    />
    {manual && <button type="button" onClick={() => onManualChange(undefined)} title={resetLabel} aria-label={resetLabel} className="text-[10px] font-semibold text-blue-600 hover:underline text-center">
      {resetText}
    </button>}
  </div>;
}
