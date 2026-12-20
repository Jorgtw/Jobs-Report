import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { allocateExtraWork, canApproveExtraWork, extraWorkRevenue, extraWorkCompensation, reportExtraHours, totalExtraWorkRevenue, type ExtraWork } from '../src/services/extraWork';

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
    assert.equal(reportExtraHours([hourly], 'peppe'), 1);
    assert.equal(reportExtraHours([hourly], 'antonio'), 1.5);
    assert.equal(reportExtraHours([hourly]), 2.5);
    assert.equal(extraWorkCompensation(hourly), 300);
    assert.equal(extraWorkCompensation({ ...hourly, status: 'PENDING' }), 0);
    assert.throws(() => extraWorkRevenue({ ...hourly, workers: [hourly.workers[0], hourly.workers[0]] }));
    assert.throws(() => extraWorkCompensation({ ...hourly, workers: [{ workerId: 'peppe', hours: 1 }] }));
  });
  it('allocates hourly revenue without double-counting or losing rounding cents', () => {
    const extra = { ...hourly, hourlyPrice: 0.01, workers: Array.from({ length: 100 }, (_, i) => ({ workerId: String(i), hours: 0.5 })) };
    const rows = allocateExtraWork(extra, 'author');
    assert.equal(rows.reduce((sum, row) => sum + Math.round(row.revenue * 100), 0), 50);
    assert.ok(rows.every(row => row.revenue >= 0));
    assert.equal(allocateExtraWork({ ...fixed, workers: [] }, 'author')[0].revenue, 350);
    assert.equal(allocateExtraWork({ ...hourly, status: 'PENDING' }, 'author').reduce((n, row) => n + row.revenue, 0), 0);
  });
});
