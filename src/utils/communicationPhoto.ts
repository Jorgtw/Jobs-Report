/** Maximum input is bounded before decoding; output is JPEG without original metadata. */
export const PHOTO_MAX_INPUT_BYTES = 15 * 1024 * 1024;
export const PHOTO_MAX_EDGE = 1600;
const supported = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function photoDimensions(width: number, height: number, maxEdge = PHOTO_MAX_EDGE) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || !Number.isFinite(maxEdge) || maxEdge < 1) throw new Error('Invalid image dimensions');
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export async function compressCommunicationPhoto(file: File): Promise<Blob> {
  if (!supported.has(file.type)) throw new Error('Unsupported image type');
  if (!file.size || file.size > PHOTO_MAX_INPUT_BYTES) throw new Error('Image size is invalid');
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const { width, height } = photoDimensions(image.width, image.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image processing unavailable');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      result => result ? resolve(result) : reject(new Error('Image compression failed')), 'image/jpeg', 0.8
    ));
  } finally {
    image.close();
  }
}
