import assert from 'node:assert/strict';
import { registerMessagingServiceWorker } from '../src/services/messagingServiceWorker';

let calls: Array<{ url: string; scope: string }> = [];
let registration: any;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
  serviceWorker: { register: async (url: string, options: { scope: string }) => {
    calls.push({ url, scope: options.scope });
    return registration;
  } }
} });

registration = { active: { state: 'activated' } };
assert.equal(await registerMessagingServiceWorker(), registration);
assert.deepEqual(calls, [{ url: '/firebase-messaging-sw.js', scope: '/firebase-push-scope/' }]);

class WorkerFixture extends EventTarget { state = 'installing'; }
const worker = new WorkerFixture();
registration = { active: null, installing: worker, waiting: null };
const pending = registerMessagingServiceWorker();
await Promise.resolve();
worker.state = 'activated';
worker.dispatchEvent(new Event('statechange'));
assert.equal(await pending, registration);

const failed = new WorkerFixture();
registration = { active: null, installing: failed, waiting: null };
const failedPending = registerMessagingServiceWorker();
await Promise.resolve();
failed.state = 'redundant';
failed.dispatchEvent(new Event('statechange'));
await assert.rejects(failedPending, /failed/);
console.log('PASS messaging worker: separate scope, activation and failed installation');

