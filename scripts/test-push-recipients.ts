import assert from 'node:assert/strict';
import { selectRecipientIds } from '../supabase/functions/send-push-notification/recipients';
const ids = ['sender', 'alice', 'bob'];
assert.deepEqual(selectRecipientIds(ids, 'sender', 'all', null), ['alice', 'bob']);
assert.deepEqual(selectRecipientIds(ids, 'sender', 'role', 'admin'), ['alice', 'bob']); // role already filtered by database query
assert.deepEqual(selectRecipientIds(ids, 'sender', 'user', 'alice'), ['alice']);
assert.deepEqual(selectRecipientIds(ids, 'sender', 'user', 'outsider'), []);
assert.deepEqual(selectRecipientIds(ids, 'sender', 'user', null), []);
assert.deepEqual(selectRecipientIds(ids, 'sender', 'project', 'p', ['bob', 'outsider']), ['bob']);
assert.deepEqual(selectRecipientIds(ids, 'sender', 'project', 'p'), []);
assert.deepEqual(selectRecipientIds(ids, 'sender', 'unknown', null), []);
console.log('Push recipient selection: 8 checks passed');
