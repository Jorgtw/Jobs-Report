import assert from 'node:assert/strict';
import { reportWorkText, toggleReportActivity } from '../src/utils/reportActivities';

const task = { id: 'one', text: 'Pulire pavimento', done: false };
const selected = toggleReportActivity([], task);
assert.deepEqual(selected, [{ id: 'one', text: 'Pulire pavimento' }]);
task.text = 'Testo modificato';
assert.equal(selected[0].text, 'Pulire pavimento');
assert.equal(task.done, false);
assert.deepEqual(toggleReportActivity(selected, task), []);
assert.deepEqual(selected, [{ id: 'one', text: 'Pulire pavimento' }]);
assert.equal(reportWorkText('Lavori', selected, 'Note'), 'Lavori\n- Pulire pavimento\nNote');
assert.equal(reportWorkText('', [], ''), '');
console.log('PASS: report selection, snapshot, deselection and project isolation');
