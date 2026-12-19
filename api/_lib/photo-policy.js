export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
export const PHOTO_TTL_MS = 60 * 24 * 60 * 60 * 1000;
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const validId = new RegExp(`^${uuid}$`, 'i');
const validPath = new RegExp(`^(${uuid})/(${uuid})/(${uuid})[.]jpg$`, 'i');
export function photoFolder(company, message) {
  if (!validId.test(company || '') || !validId.test(message || '')) throw new Error('Invalid photo destination');
  return `${company.toLowerCase()}/${message.toLowerCase()}/`;
}
export function parsePhotoPath(path) {
  const found = validPath.exec(path || '');
  if (!found) throw new Error('Invalid photo path');
  return { company: found[1].toLowerCase(), message: found[2].toLowerCase() };
}
export function photoIsCurrent(lastModified, now = Date.now()) {
  const modified = new Date(lastModified).getTime();
  return Number.isFinite(modified) && modified <= now && now - modified < PHOTO_TTL_MS;
}
export function decodePhoto(encoded) {
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(MAX_PHOTO_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error('Invalid photo');
  const data = Buffer.from(encoded, 'base64');
  if (data.length < 4 || data.length > MAX_PHOTO_BYTES || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff || data[data.length - 2] !== 0xff || data[data.length - 1] !== 0xd9) throw new Error('Invalid JPEG photo');
  return data;
}
