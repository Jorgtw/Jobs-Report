import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { canApproveExtraWork, extraWorkRevenue, totalExtraWorkRevenue, type ExtraWork } from '../src/services/extraWork';

const fixed: ExtraWork = { id: 'one', description: 'Pulizia vetri', pricing: 'FIXED', status: 'APPROVED', fixedPrice: 350 };
const hourly: ExtraWork = { id: 'two', description: 'Pulizia extra', pricing: 'HOURLY', status: 'APPROVED', hours: 2.5, hourlyPrice: 200 };

describe('extra work revenue', () => {
  it('calculates fixed and hourly extras and keeps pending work out of revenue', () => {
    assert.equal(extraWorkRevenue(fixed), 350);
    assert.equal(extraWorkRevenue(hourly), 500);
    assert.equal(extraWorkRevenue({ ...fixed, status: 'PENDING' }), 0);
    assert.equal(totalExtraWorkRevenue([fixed, hourly, { ...fixed, status: 'PENDING' }]), 850);
  });
  it('rounds to the smallest currency unit and rejects invalid approved amounts', () => {
    assert.equal(extraWorkRevenue({ ...hourly, hours: 1.25, hourlyPrice: 10.1 }), 12.63);
    assert.throws(() => extraWorkRevenue({ ...fixed, fixedPrice: -1 }));
    assert.throws(() => extraWorkRevenue({ ...hourly, hours: Number.NaN }));
    assert.throws(() => extraWorkRevenue({ ...hourly, hourlyPrice: undefined }));
  });
  it('only allows approval of described work with a complete price', () => {
    assert.equal(canApproveExtraWork(fixed), true);
    assert.equal(canApproveExtraWork({ ...fixed, fixedPrice: 0 }), true);
    assert.equal(canApproveExtraWork({ ...fixed, description: ' ' }), false);
    assert.equal(canApproveExtraWork({ ...hourly, hours: 0 }), false);
    assert.equal(canApproveExtraWork({ ...hourly, hourlyPrice: undefined }), false);
  });
});
