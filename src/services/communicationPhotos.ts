import { supabase } from './supabase';
import { compressCommunicationPhoto } from '../utils/communicationPhoto';

const BUCKET = 'communication-photos';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_COMPRESSED_BYTES = 4 * 1024 * 1024;

function messageFolder(companyId: string, messageId: string): string {
  if (!UUID.test(companyId) || !UUID.test(messageId)) throw new Error('Invalid photo destination');
  return `${companyId.toLowerCase()}/${messageId.toLowerCase()}`;
}

/** Validate and compress before a message is sent. */
export async function prepareCommunicationPhoto(file: File): Promise<Blob> {
  const compressed = await compressCommunicationPhoto(file);
  if (compressed.size > MAX_COMPRESSED_BYTES) throw new Error('Compressed image is too large');
  return compressed;
}

/** Upload only after the parent message has been saved successfully. */
export async function uploadPreparedCommunicationPhoto(companyId: string, messageId: string, compressed: Blob): Promise<string> {
  const folder = messageFolder(companyId, messageId);
  if (!compressed.size || compressed.type !== 'image/jpeg' || compressed.size > MAX_COMPRESSED_BYTES) throw new Error('Invalid compressed image');
  const path = `${folder}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, compressed, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return path;
}

export async function uploadCommunicationPhoto(companyId: string, messageId: string, file: File): Promise<string> {
  messageFolder(companyId, messageId);
  return uploadPreparedCommunicationPhoto(companyId, messageId, await prepareCommunicationPhoto(file));
}

/** Storage SELECT policy must enforce the message's authorization and expiry. */
export async function listCommunicationPhotoPaths(companyId: string, messageId: string): Promise<string[]> {
  const folder = messageFolder(companyId, messageId);
  const paths: string[] = [];
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.storage.from(BUCKET).list(folder, { limit: pageSize, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw error;
    if (!data) throw new Error('Photo listing unavailable');
    paths.push(...data.filter(item => item.name.endsWith('.jpg')).map(item => `${folder}/${item.name}`));
    if (data.length < pageSize) return paths;
  }
}

/** Download the protected object. The caller must revoke any created object URL. */
export async function downloadCommunicationPhoto(path: string): Promise<Blob> {
  const parts = path.split('/');
  if (parts.length !== 3 || !UUID.test(parts[0]) || !UUID.test(parts[1]) || !/^[0-9a-f-]{36}\.jpg$/i.test(parts[2])) throw new Error('Invalid photo path');
  const { data, error } = await supabase.storage.from(BUCKET).download(path);
  if (error) throw error;
  if (!data) throw new Error('Photo unavailable');
  return data;
}
