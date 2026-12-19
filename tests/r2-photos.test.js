import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { S3Client, PutObjectCommand, ListObjectsV2Command, GetObjectCommand } from '@aws-sdk/client-s3';
import handler from '../api/communication-photos.js';
import { decodePhoto, photoIsCurrent, parsePhotoPath } from '../api/_lib/photo-policy.js';

const company = '20000000-0000-4000-8000-000000000001';
const message = '40000000-0000-4000-8000-000000000001';
const sender = '30000000-0000-4000-8000-000000000001';
const recipient = '30000000-0000-4000-8000-000000000002';
const file = `${company}/${message}/50000000-0000-4000-8000-000000000001.jpg`;
Object.assign(process.env, { VERCEL_ENV: 'preview', VITE_SUPABASE_URL: 'https://pquwmzbbmltenwugqdam.supabase.co', VITE_SUPABASE_ANON_KEY: 'test-key', R2_ACCOUNT_ID: 'a'.repeat(32), R2_ACCESS_KEY_ID: 'test', R2_SECRET_ACCESS_KEY: 'test', R2_BUCKET_NAME: 'jobs-report-photos-test' });
let identity = 'sender';
let visible = true;
let sent = [];
let objects = [];
const oldFetch = globalThis.fetch;
const oldSend = S3Client.prototype.send;
globalThis.fetch = async (input) => {
  const url = String(input);
  if (url.includes('/auth/v1/user')) return Response.json({ id: identity });
  if (url.includes('/rest/v1/internal_communications')) return Response.json(visible ? { id: message, company_id: company, sender_id: sender } : null);
  if (url.includes('/rest/v1/workers')) return Response.json({ id: identity === 'sender' ? sender : recipient });
  throw new Error('Unexpected request');
};
S3Client.prototype.send = async function (command) {
  sent.push(command);
  if (command instanceof ListObjectsV2Command) return { Contents: objects };
  if (command instanceof GetObjectCommand) return objects[0];
  if (command instanceof PutObjectCommand) return {};
  throw new Error('Unexpected command');
};
after(() => { globalThis.fetch = oldFetch; S3Client.prototype.send = oldSend; });
function response() {
  return { headers: {}, statusCode: 0, setHeader(k,v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(v) { this.value = v; return this; }, send(v) { this.value = v; return this; } };
}
async function call(method, query = {}, body = {}, authorization = 'Bearer test-session') {
  const res = response();
  await handler({ method, query, body, headers: { authorization } }, res);
  return res;
}
test('validates paths, JPEG bytes and expiry', () => {
  assert.equal(parsePhotoPath(file).message, message);
  assert.throws(() => parsePhotoPath(`${file}/../other`));
  assert.throws(() => decodePhoto(Buffer.from('not an image').toString('base64')));
  assert.equal(photoIsCurrent(new Date(Date.now() - 61 * 86400000)), false);
  assert.equal(photoIsCurrent(new Date(Date.now() - 86400000)), true);
});
test('rejects unauthenticated and inaccessible messages before accessing R2', async () => {
  sent = [];
  assert.equal((await call('GET', { action: 'list', companyId: company, messageId: message }, {}, '')).statusCode, 401);
  visible = false;
  assert.equal((await call('GET', { action: 'list', companyId: company, messageId: message })).statusCode, 404);
  assert.equal(sent.length, 0);
  visible = true;
});
test('only sender uploads and recipients cannot upload', async () => {
  const photo = Buffer.from([255,216,255,1,2,255,217]).toString('base64');
  identity = 'recipient'; sent = [];
  assert.equal((await call('POST', {}, { companyId: company, messageId: message, photo })).statusCode, 403);
  assert.equal(sent.length, 0);
  identity = 'sender';
  const res = await call('POST', {}, { companyId: company, messageId: message, photo });
  assert.equal(res.statusCode, 201);
  assert.equal(sent[0] instanceof PutObjectCommand, true);
  assert.ok(res.value.path.startsWith(`${company}/${message}/`));
});
test('lists only valid current images and denies expired downloads', async () => {
  identity = 'recipient'; sent = [];
  objects = [{ Key: file, LastModified: new Date() }, { Key: file.replace('.jpg', '2.jpg'), LastModified: new Date() }, { Key: file, LastModified: new Date(Date.now() - 61 * 86400000) }];
  const list = await call('GET', { action: 'list', companyId: company, messageId: message });
  assert.deepEqual(list.value.paths, [file]);
  objects = [{ LastModified: new Date(Date.now() - 61 * 86400000), ContentType: 'image/jpeg', Body: { transformToByteArray: async () => new Uint8Array([1]) } }];
  const download = await call('GET', { action: 'download', path: file });
  assert.equal(download.statusCode, 404);
});
test('fails closed outside test project', async () => {
  process.env.R2_BUCKET_NAME = 'other-bucket'; sent = [];
  assert.equal((await call('GET', { action: 'list', companyId: company, messageId: message })).statusCode, 503);
  assert.equal(sent.length, 0);
  process.env.R2_BUCKET_NAME = 'jobs-report-photos-test';
});

test('requires isolated production and preview configurations', async () => {
  const prev = { ...process.env };
  try {
    process.env.VERCEL_ENV = 'production';
    assert.equal((await call('GET', { action: 'list', companyId: company, messageId: message })).statusCode, 503);
    process.env.VITE_SUPABASE_URL = 'https://gqetgbqlxljhhcaggoke.supabase.co';
    process.env.R2_BUCKET_NAME = 'jobs-report-photos-test';
    objects = [{ Key: 'production/' + file, LastModified: new Date() }]; sent = [];
    const result = await call('GET', { action: 'list', companyId: company, messageId: message });
    assert.equal(result.statusCode, 200);
    assert.deepEqual(result.value.paths, [file]);
    assert.equal(sent[0].input.Prefix, 'production/' + company + '/' + message + '/');
    const photo = Buffer.from([255,216,255,1,2,255,217]).toString('base64'); identity = 'sender'; sent = [];
    assert.equal((await call('POST', {}, { companyId: company, messageId: message, photo })).statusCode, 201);
    assert.ok(sent[0].input.Key.startsWith('production/' + company + '/' + message + '/'));
    process.env.VERCEL_ENV = 'preview';
    assert.equal((await call('GET', { action: 'list', companyId: company, messageId: message })).statusCode, 503);
  } finally { Object.assign(process.env, prev); }
});
