import type jsPDF from 'jspdf';

/** Render the transcript below an existing heading. Each photo is already an authorized JPEG. */
export function appendConversationMessages(
  doc: jsPDF,
  messages: Array<{ header: string; content: string; photos?: Uint8Array[] }>,
  startY: number
): number {
  const margin = 14;
  const bottom = doc.internal.pageSize.getHeight() - margin;
  const width = doc.internal.pageSize.getWidth() - margin * 2;
  let y = startY;
  const ensure = (height: number) => {
    if (y + height > bottom) { doc.addPage(); y = margin; }
  };
  for (const message of messages) {
    ensure(12);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    const headers: string[] = doc.splitTextToSize(message.header, width);
    for (const line of headers) { ensure(5); doc.text(line, margin, y); y += 5; }
    doc.setFont('helvetica', 'normal');
    const lines: string[] = doc.splitTextToSize(message.content || '', width);
    for (const line of lines) { ensure(5); doc.text(line, margin, y); y += 5; }
    for (const photo of message.photos || []) {
      const props = doc.getImageProperties(photo);
      if (!props.width || !props.height) throw new Error('Invalid photo dimensions');
      const scale = Math.min(width / props.width, (bottom - margin) / props.height);
      const photoWidth = props.width * scale;
      const photoHeight = props.height * scale;
      y += 3;
      ensure(photoHeight);
      doc.addImage(photo, 'JPEG', margin, y, photoWidth, photoHeight);
      y += photoHeight + 5;
    }
    y += 5;
  }
  return y;
}
