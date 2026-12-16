import { useEffect, useState } from 'react';
import { downloadCommunicationPhoto, listCommunicationPhotoPaths } from '../services/communicationPhotos';

export function CommunicationPhotos({ companyId, messageId, label }: { companyId: string; messageId: string; label: string }) {
  const [images, setImages] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    setImages([]);
    (async () => {
      try {
        const paths = await listCommunicationPhotoPaths(companyId, messageId);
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
    })();
    return () => { cancelled = true; urls.forEach(url => URL.revokeObjectURL(url)); };
  }, [companyId, messageId]);
  if (!images.length) return null;
  return <div className="mt-2 flex flex-wrap gap-2">{images.map(url => <a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt={label} className="max-w-[200px] max-h-[200px] rounded-lg object-contain" /></a>)}</div>;
}
