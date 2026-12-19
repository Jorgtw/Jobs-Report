import { supabase } from './supabase';
import { compressCommunicationPhoto } from '../utils/communicationPhoto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_COMPRESSED_BYTES = 3 * 1024 * 1024;
const API = '/api/communication-photos';

function messageFolder(companyId: string, messageId: string): string {
  if (!UUID.test(companyId) || !UUID.test(messageId)) throw new Error('Invalid photo destination');
  return `${companyId.toLowerCase()}/${messageId.toLowerCase()}`;
}

async function requestPhotoApi(url: string, init: RequestInit = {}): Promise<Response> {
  if (typeof window !== 'undefined' && (window as any).Capacitor?.isNative) throw new Error('Photo test is available in the web preview only');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('A valid session is required');
  const response = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${session.access_token}` }, cache: 'no-store' });
  if (!response.ok) throw new Error('Photo service unavailable');
  return response;
}

export async function prepareCommunicationPhoto(file: File): Promise<Blob> {
  const compressed = await compressCommunicationPhoto(file);
  if (compressed.size > MAX_COMPRESSED_BYTES) throw new Error('Compressed image is too large');
  return compressed;
}

export async function uploadPreparedCommunicationPhoto(companyId: string, messageId: string, compressed: Blob): Promise<string> {
  messageFolder(companyId, messageId);
  if (!compressed.size || compressed.type !== 'image/jpeg' || compressed.size > MAX_COMPRESSED_BYTES) throw new Error('Invalid compressed image');
  const encoded = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result.split(',')[1]) : reject(new Error('Cannot read image'));
    reader.onerror = () => reject(new Error('Cannot read image'));
    reader.readAsDataURL(compressed);
  });
  const response = await requestPhotoApi(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ companyId, messageId, photo: encoded }) });
  const result = await response.json();
  if (typeof result.path !== 'string') throw new Error('Photo upload unavailable');
  return result.path;
}

export async function uploadCommunicationPhoto(companyId: string, messageId: string, file: File): Promise<string> {
  messageFolder(companyId, messageId);
  return uploadPreparedCommunicationPhoto(companyId, messageId, await prepareCommunicationPhoto(file));
}

export async function listCommunicationPhotoPaths(companyId: string, messageId: string): Promise<string[]> {
  messageFolder(companyId, messageId);
  const params = new URLSearchParams({ action: 'list', companyId, messageId });
  const response = await requestPhotoApi(`${API}?${params}`);
  const result = await response.json();
  if (!Array.isArray(result.paths) || !result.paths.every((path: unknown) => typeof path === 'string')) throw new Error('Photo listing unavailable');
  return result.paths;
}

export async function downloadCommunicationPhoto(path: string): Promise<Blob> {
  const parts = path.split('/');
  if (parts.length !== 3 || !UUID.test(parts[0]) || !UUID.test(parts[1]) || !UUID.test(parts[2].replace(/\.jpg$/i, '')) || !/\.jpg$/i.test(parts[2])) throw new Error('Invalid photo path');
  const params = new URLSearchParams({ action: 'download', path });
  return (await requestPhotoApi(`${API}?${params}`)).blob();
}
