import { randomBytes } from 'node:crypto';

/**
 * Writes small but valid PDF files for tests: pages with lines of text, or pages with only a
 * drawing (no text), which the server has to send to the AI to be read.
 */
export type TestPage = { lines: string[] } | { drawing: true };

function escape(text: string): string {
  return text.replace(/[\\()]/g, (c) => `\\${c}`);
}

export function makePdf(pages: TestPage[], options: { padBytes?: number } = {}): Buffer {
  const objects: Buffer[] = [];
  const add = (body: Buffer | string) => {
    objects.push(Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1'));
    return objects.length;
  };
  const stream = (content: Buffer) =>
    Buffer.concat([Buffer.from(`<< /Length ${content.length} >>\nstream\n`, 'latin1'), content, Buffer.from('\nendstream', 'latin1')]);

  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(''); // the page tree, filled in below
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const kids: number[] = [];
  for (const page of pages) {
    const content =
      'lines' in page
        ? `BT /F1 12 Tf 50 780 Td 16 TL ${page.lines.map((l) => `(${escape(l)}) Tj T*`).join(' ')} ET`
        : '0.18 0.33 0.85 rg 100 400 380 220 re f 0.7 0.38 0.3 RG 4 w 100 300 m 480 300 l S';
    const contentId = add(stream(Buffer.from(content, 'latin1')));
    kids.push(
      add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${contentId} 0 R >>`),
    );
  }
  objects[1] = Buffer.from(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`, 'latin1');
  // Unused data, to make a large file for upload tests.
  if (options.padBytes) add(stream(randomBytes(options.padBytes)));

  const parts: Buffer[] = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
  let offset = parts[0]!.length;
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(offset);
    const obj = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, 'latin1'), body, Buffer.from('\nendobj\n', 'latin1')]);
    parts.push(obj);
    offset += obj.length;
  });
  const xref = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n `),
    'trailer',
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    'startxref',
    String(offset),
    '%%EOF',
  ].join('\n');
  parts.push(Buffer.from(xref + '\n', 'latin1'));
  return Buffer.concat(parts);
}

/** A course script of `count` pages: page n covers topics[n % topics.length]; some pages are drawings only. */
export function courseScript(count: number, topics: string[], drawingEvery = 20): TestPage[] {
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    if (n % drawingEvery === 0) return { drawing: true } as const;
    const topic = topics[n % topics.length]!;
    return {
      lines: [
        `Chapter ${n}: ${topic}`,
        `This page explains ${topic} with a short example and a definition.`,
        `Students should be able to describe ${topic} in their own words after reading it.`,
      ],
    };
  });
}
