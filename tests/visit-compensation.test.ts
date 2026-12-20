import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { visitCostEntries, fixedCostEntries } from '../src/services/workerCompensation';
import { calculateFinancials } from '../src/services/billingEngine';
import type { WorkReport } from '../src/types';

const report = (id: string, extra: Partial<WorkReport> = {}): WorkReport => ({
  id, userId: 'peppe', projectId: 'acme', date: '2026-12-02', startTime: '08:00', endTime: '10:00',
  breakHours: 0, totalHours: 2, description: '', notes: '', expenses: [],
  additionalWorkers: [{ userId: 'antonio' } as WorkReport['additionalWorkers'][number]], createdAt: 1, ...extra
});

const visit = (amount: number, recognized: boolean) => calculateFinancials({
  compensation: { method: 'PER_VISIT', fixedAmount: amount }, recognizeVisitCost: recognized,
  totalHours: 2, overtimeHours: 0, totalExpenses: 0, isInternal: false, sellingPrice: 100,
  hourlyCost: 50, overtimeCost: 75, extraCost: 0, isSubcontractor: false
}).cost;

describe('compensation per visit', () => {
  it('pays each assigned worker once for each intervention', () => {
    const entries = visitCostEntries([report('one'), report('two', { date: '2026-12-16' })]);
    const sum = ['one', 'two'].reduce((total, id) => total + visit(300, entries.has(id + '_main')) + visit(500, entries.has(id + '_aw_0')), 0);
    assert.equal(sum, 1600);
  });
  it('does not pay a duplicate worker twice and excludes absence', () => {
    const entries = visitCostEntries([report('one', { additionalWorkers: [{ userId: 'peppe' }, { userId: 'antonio' }] as WorkReport['additionalWorkers'] }), report('absence', { activityType: 'sickness' })]);
    assert.deepEqual([...entries], ['one_main', 'one_aw_1']);
    assert.equal(visit(300, entries.has('one_aw_0')), 0);
  });
  it('preserves one fixed-project payment across visits', () => {
    const entries = fixedCostEntries([report('one'), report('two', { date: '2026-12-16' })]);
    assert.equal(entries.has('one_main'), true);
    assert.equal(entries.has('two_main'), false);
  });
});
