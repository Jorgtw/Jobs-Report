export const RETENTION_MS = 60 * 24 * 60 * 60 * 1000;
type Entry = { name: string; id: string | null; created_at?: string | null };
type Bucket = {
  list: (path: string, options: { limit: number; offset: number; sortBy: { column: string; order: 'asc' } }) => Promise<{ data: Entry[] | null; error: unknown }>;
  remove: (paths: string[]) => Promise<{ error: unknown }>;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = 100;

// Snapshot the listing before deleting so that pagination offsets cannot skip files.
export async function collectExpiredPhotos(bucket: Bucket, nowMs: number): Promise<string[]> {
  if (!Number.isFinite(nowMs)) throw new Error('Invalid clock');
  async function entries(path: string): Promise<Entry[]> {
    const found: Entry[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await bucket.list(path, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
      if (error || !data) throw new Error('Photo listing failed');
      found.push(...data);
      if (data.length < PAGE) return found;
    }
  }
  const expired: string[] = [];
  for (const company of await entries('')) {
    if (company.id !== null || !UUID.test(company.name)) continue;
    for (const message of await entries(company.name)) {
      if (message.id !== null || !UUID.test(message.name)) continue;
      const folder = `${company.name}/${message.name}`;
      for (const file of await entries(folder)) {
        const basename = file.name.endsWith('.jpg') ? file.name.slice(0, -4) : '';
        const created = file.created_at ? Date.parse(file.created_at) : NaN;
        if (file.id && UUID.test(basename) && Number.isFinite(created) && created <= nowMs - RETENTION_MS) expired.push(`${folder}/${file.name}`);
      }
    }
  }
  return expired;
}

export async function purgeExpiredPhotos(bucket: Bucket, nowMs: number): Promise<number> {
  const paths = await collectExpiredPhotos(bucket, nowMs);
  for (let i = 0; i < paths.length; i += PAGE) {
    const { error } = await bucket.remove(paths.slice(i, i + PAGE));
    if (error) throw new Error('Photo removal failed');
  }
  return paths.length;
}
