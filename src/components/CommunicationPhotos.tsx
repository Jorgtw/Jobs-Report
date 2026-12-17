import { useEffect, useState } from 'react';
import { downloadCommunicationPhoto, listCommunicationPhotoPaths } from '../services/communicationPhotos';

// A message can arrive through realtime before its photo finishes uploading.
// Retry only a few times when the first listing is empty; never poll indefinitely.
export function CommunicationPhotos({ companyId, messageId, label, revision }: { companyId: string; messageId: string; label: string; revision: number }) {
  const [images, setImages] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const urls: string[] = [];
    setImages([]);
    async function load(attempt: number) {
      try {
        const paths = await listCommunicationPhotoPaths(companyId, messageId);
        if (cancelled) return;
        if (!paths.length && attempt < 3) {
          timer = setTimeout(() => { void load(attempt + 1); }, [1000, 4000, 10000][attempt]);
          return;
        }
        for (const path of paths) {
          try {
            const blob = await downloadCommunicationPhoto(path);
            if (cancelled) return;
            const url = URL.createObjectURL(blob);
            urls.push(url);
            setImages([...urls]);
          } catch { /* An expired or inaccessible photo is not displayed. */ }
        }
      } catch { /* No attachment list available. */ }
    }
    void load(0);
    return () => { cancelled = true; if (timer) clearTimeout(timer); urls.forEach(url => URL.revokeObjectURL(url)); };
  }, [companyId, messageId, revision]);
  if (!images.length) return null;
  return <div className="mt-2 flex flex-wrap gap-2">{images.map(url => <a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt={label} className="max-w-[200px] max-h-[200px] rounded-lg object-contain" /></a>)}</div>;
}
