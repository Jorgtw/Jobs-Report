import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AmountInput } from '../../src/components/AmountInput';

function Fixture() {
  const [amount, setAmount] = useState(0);
  const [override, setOverride] = useState<number>();
  const [required, setRequired] = useState<number>();
  return <main>
    <label>Amount<AmountInput value={amount} step="0.01" onValueChange={v => setAmount(v ?? 0)} /></label>
    <output data-testid="amount-value">{amount}</output>
    <label>Override<AmountInput value={override ?? 250} min="0" step="0.01" onValueChange={setOverride} /></label>
    <output data-testid="override-value">{override ?? 'inherited'}</output>
    <label>Required<AmountInput value={required} min="0" step="0.01" required onValueChange={setRequired} /></label>
    <button type="button">Blur</button>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Fixture />);
