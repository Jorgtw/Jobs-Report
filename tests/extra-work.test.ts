import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { canApproveExtraWork, extraWorkRevenue, extraWorkCompensation, totalExtraWorkRevenue, type ExtraWork } from '../src/services/extraWork';

const fixed: ExtraWork = { id: 'one', description: 'Pulizia vetri', pricing: 'FIXED', status: 'APPROVED', fixedPrice: 350, workers: [] };
const hourly: ExtraWork = { id: 'two', description: 'Pulizia extra', pricing: 'HOURLY', status: 'APPROVED', workers: [{ workerId: 'peppe', hours: 1, compensation: 100 }, { workerId: 'antonio', hours: 1.5, compensation: 200 }], hourlyPrice: 200 };

describe('extra work revenue', () => {
  it('calculates fixed and hourly extras and keeps pending work out of revenue', () => {
    assert.equal(extraWorkRevenue(fixed), 350);
    assert.equal(extraWorkRevenue(hourly), 500);
    assert.equal(extraWorkRevenue({ ...fixed, status: 'PENDING' }), 0);
    assert.equal(totalExtraWorkRevenue([fixed, hourly, { ...fixed, status: 'PENDING' }]), 850);
  });
  it('rounds to the smallest currency unit and rejects invalid approved amounts', () => {
    assert.equal(extraWorkRevenue({ ...hourly, workers: [{ workerId: 'peppe', hours: 1.25 }], hourlyPrice: 10.1 }), 12.63);
    assert.throws(() => extraWorkRevenue({ ...fixed, fixedPrice: -1 }));
    assert.throws(() => extraWorkRevenue({ ...hourly, workers: [{ workerId: 'peppe', hours: Number.NaN }] }));
    assert.throws(() => extraWorkRevenue({ ...hourly, hourlyPrice: undefined }));
  });
  it('only allows approval of described work with a complete price', () => {
    assert.equal(canApproveExtraWork(fixed), true);
    assert.equal(canApproveExtraWork({ ...fixed, fixedPrice: 0 }), true);
    assert.equal(canApproveExtraWork({ ...fixed, description: ' ' }), false);
    assert.equal(canApproveExtraWork({ ...hourly, workers: [{ workerId: 'peppe', hours: 0 }] }), false);
    assert.equal(canApproveExtraWork({ ...hourly, hourlyPrice: undefined }), false);
  });
  it('sums worker hours and separately agreed compensation without duplicating a worker', () => {
    assert.equal(extraWorkCompensation(hourly), 300);
    assert.equal(extraWorkCompensation({ ...hourly, status: 'PENDING' }), 0);
    assert.throws(() => extraWorkRevenue({ ...hourly, workers: [hourly.workers[0], hourly.workers[0]] }));
    assert.throws(() => extraWorkCompensation({ ...hourly, workers: [{ workerId: 'peppe', hours: 1 }] }));
  });
});
