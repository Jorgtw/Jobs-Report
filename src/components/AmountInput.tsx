import React, { useState } from 'react';

type AmountInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue' | 'onChange'> & {
  value: number | null | undefined;
  onValueChange: (value: number | undefined) => void;
};

/** Keeps the editable string separate from the numeric form value. */
export function AmountInput({ value, onValueChange, onFocus, onBlur, ...props }: AmountInputProps) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <input
      {...props}
      type="number"
      inputMode="decimal"
      value={draft ?? (value == null ? '' : String(value))}
      onFocus={event => {
        if (event.currentTarget.value === '0') event.currentTarget.select();
        onFocus?.(event);
      }}
      onChange={event => {
        const input = event.currentTarget;
        if (input.validity.badInput) {
          // A partially typed number (e.g. a minus sign) is not a cleared field.
          setDraft(input.value);
          return;
        }
        // Keep the zero before a decimal point, but never a redundant leading zero.
        const next = input.value.replace(/^(-?)0+(?=\d)/, '$1');
        setDraft(next);
        const amount = next === '' ? undefined : Number(next);
        if (amount === undefined || Number.isFinite(amount)) onValueChange(amount);
      }}
      onBlur={event => {
        setDraft(null);
        onBlur?.(event);
      }}
    />
  );
}
