import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { S3Client, ListObjectsV2Command, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { decodePhoto, parsePhotoPath, photoFolder, photoIsCurrent } from './_lib/photo-policy.js';

// Only explicit environment, database and bucket combinations are permitted.
const PROD_URL = 'https://gqetgbqlxljhhcaggoke.supabase.co';
const PROD_BUCKET = 'jobs-report-photos-test';
const TEST_URL = 'https://pquwmzbbmltenwugqdam.supabase.co';
const TEST_BUCKET = 'jobs-report-photos-test';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed' });
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key, R2_ACCOUNT_ID: account,
    R2_ACCESS_KEY_ID: accessKeyId, R2_SECRET_ACCESS_KEY: secretAccessKey, R2_BUCKET_NAME: bucket } = process.env;
  const allowed = (process.env.VERCEL_ENV === 'preview' && url === TEST_URL && bucket === TEST_BUCKET) ||
    (process.env.VERCEL_ENV === 'production' && url === PROD_URL && bucket === PROD_BUCKET);
  if (!allowed || !key || !/^[a-f0-9]{32}$/i.test(account || '') || !accessKeyId || !secretAccessKey) {
    return res.status(503).json({ error: 'Test photo service not configured' });
  }
  // Production uses its own key prefix; preview retains its existing object keys.
  const storagePrefix = process.env.VERCEL_ENV === 'production' ? 'production/' : '';
  const match = /^Bearer\s+([^\s]+)$/i.exec(req.headers.authorization || '');
  if (!match) return res.status(401).json({ error: 'Authentication required' });
  const token = match[1];
  const supabase = createClient(url, key, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return res.status(401).json({ error: 'Invalid session' });
    const action = req.method === 'POST' ? 'upload' : req.query?.action;
    let company, message, path;
    try {
      if (action === 'download') {
        path = String(req.query?.path || '');
        ({ company, message } = parsePhotoPath(path));
      } else if (action === 'list' || action === 'upload') {
        company = String(action === 'upload' ? req.body?.companyId || '' : req.query?.companyId || '');
        message = String(action === 'upload' ? req.body?.messageId || '' : req.query?.messageId || '');
        photoFolder(company, message);
      } else return res.status(400).json({ error: 'Invalid action' });
    } catch { return res.status(400).json({ error: 'Invalid photo path' }); }

    // The user's own token enforces message RLS, not a privileged service key.
    const { data: comm, error: commError } = await supabase.from('internal_communications')
      .select('id, company_id, sender_id').eq('id', message).eq('company_id', company).maybeSingle();
    if (commError || !comm) return res.status(404).json({ error: 'Message not available' });
    if (action === 'upload') {
      const { data: profiles, error: workerError } = await supabase.rpc('jr2_ops_self_profiles');
      const worker=Array.isArray(profiles)?profiles.find(w=>w.auth_id===user.id&&w.company_id===company):null;
      if (workerError || !worker || worker.id !== comm.sender_id) return res.status(403).json({ error: 'Upload not authorized' });
    }
    const s3 = new S3Client({ region: 'auto', endpoint: `https://${account}.r2.cloudflarestorage.com`, credentials: { accessKeyId, secretAccessKey } });
    if (action === 'upload') {
      let data;
      try { data = decodePhoto(req.body?.photo); } catch { return res.status(400).json({ error: 'Invalid JPEG photo' }); }
      const objectKey = photoFolder(company, message) + randomUUID() + '.jpg';
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: storagePrefix + objectKey, Body: data, ContentType: 'image/jpeg' }));
      return res.status(201).json({ path: objectKey });
    }
    if (action === 'list') {
      let tokenPage;
      const paths = [];
      do {
        const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: storagePrefix + photoFolder(company, message), ContinuationToken: tokenPage }));
        for (const obj of page.Contents || []) {
          try { if (!obj.Key?.startsWith(storagePrefix)) continue; const logicalPath = obj.Key.slice(storagePrefix.length); parsePhotoPath(logicalPath); if (photoIsCurrent(obj.LastModified)) paths.push(logicalPath); } catch { /* ignore unexpected keys */ }
        }
        tokenPage = page.IsTruncated ? page.NextContinuationToken : undefined;
        if (page.IsTruncated && !tokenPage) throw new Error('Invalid storage pagination');
      } while (tokenPage);
      return res.status(200).json({ paths });
    }
    const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: storagePrefix + path }));
    if (!object.Body || !photoIsCurrent(object.LastModified) || object.ContentType !== 'image/jpeg' || object.ContentLength > 3 * 1024 * 1024) return res.status(404).json({ error: 'Photo not available' });
    const bytes = Buffer.from(await object.Body.transformToByteArray());
    if (bytes.length > 3 * 1024 * 1024) return res.status(404).json({ error: 'Photo not available' });
    res.setHeader('Content-Type', 'image/jpeg');
    return res.status(200).send(bytes);
  } catch (error) {
    if (error?.name === 'NoSuchKey') return res.status(404).json({ error: 'Photo not available' });
    console.error('Test photo service error:', error?.name || 'unknown');
    return res.status(500).json({ error: 'Photo service unavailable' });
  }
}
