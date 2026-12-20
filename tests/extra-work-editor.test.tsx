import { it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ExtraWorkEditor } from '../src/components/ExtraWorkEditor';
import type { ExtraWork } from '../src/services/extraWork';

const value: ExtraWork[] = [{ id: 'one', description: 'Vetri', pricing: 'HOURLY', status: 'PENDING', workers: [{ workerId: 'w', hours: 2 }] }];

it('shows worker hours without displaying client prices or pay to the worker', () => {
  const html = renderToStaticMarkup(<ExtraWorkEditor value={value} onChange={() => {}} lang="it" canPrice={false} workers={[{ id: 'w', name: 'Peppe' }]} />);
  assert.ok(html.includes('Ore extra'));
  assert.ok(!html.includes('Tariffa al cliente'));
  assert.ok(!html.includes('Compenso extra'));
  assert.ok(!html.includes('Approva'));
});

it('allows managers to enter prices and case-by-case compensation', () => {
  const html = renderToStaticMarkup(<ExtraWorkEditor value={value} onChange={() => {}} lang="it" canPrice workers={[{ id: 'w', name: 'Peppe' }]} />);
  assert.ok(html.includes('Tariffa al cliente'));
  assert.ok(html.includes('Compenso extra'));
});
