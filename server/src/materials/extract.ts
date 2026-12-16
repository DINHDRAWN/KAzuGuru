import { spawn } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

/** Reading pages with Poppler (SPEC, Architecture: PDF reading on the server). */

export class ExtractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExtractError';
  }
}

/** Runs a program without a shell and returns what it printed. */
function output(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on('data', (chunk) => (stderr = (stderr + chunk).slice(-2000)));
    child.on('error', (error) => reject(new ExtractError(`${command} could not run: ${error.message}`)));
    child.on('close', (code) =>
      code === 0 ? resolve(Buffer.concat(chunks).toString('utf8')) : reject(new ExtractError(`${command} failed: ${stderr.trim()}`)),
    );
  });
}

export async function pdfPageCount(file: string): Promise<number> {
  const info = await output('pdfinfo', [file]);
  const pages = Number(/^Pages:\s+(\d+)/m.exec(info)?.[1]);
  if (!Number.isInteger(pages) || pages < 1) throw new ExtractError('The PDF has no pages.');
  return pages;
}

export async function pdfPageText(file: string, page: number): Promise<string> {
  const text = await output('pdftotext', ['-f', String(page), '-l', String(page), '-layout', '-enc', 'UTF-8', file, '-']);
  // Layout spacing helps reading; trailing spaces and form feeds do not.
  return text.replace(/\f/g, '').replace(/[ \t]+$/gm, '').trim();
}

/** Renders one PDF page as PNG, unless it exists already, and returns its path. */
export async function renderPdfPage(file: string, page: number, folder: string): Promise<string> {
  const target = join(folder, `page-${page}`);
  const path = `${target}.png`;
  if (await exists(path)) return path;
  // 100 dpi: sharp enough to read on a phone, small enough to send to the AI.
  await output('pdftoppm', ['-f', String(page), '-l', String(page), '-png', '-r', '100', '-singlefile', file, target]);
  return path;
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** About this many characters make one page of a text file. */
export const TEXT_PAGE_CHARS = 3000;

/** Splits a text file into pages of about 3,000 characters, at paragraph or line ends. */
export function splitText(text: string): string[] {
  const clean = text.replace(/\r\n?/g, '\n').trim();
  if (!clean) return [''];
  const pages: string[] = [];
  let rest = clean;
  while (rest.length > TEXT_PAGE_CHARS) {
    const window = rest.slice(0, TEXT_PAGE_CHARS);
    let cut = window.lastIndexOf('\n\n');
    if (cut < TEXT_PAGE_CHARS / 2) cut = window.lastIndexOf('\n');
    if (cut < TEXT_PAGE_CHARS / 2) cut = window.lastIndexOf(' ');
    if (cut < TEXT_PAGE_CHARS / 2) cut = TEXT_PAGE_CHARS;
    pages.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) pages.push(rest);
  return pages;
}

export async function textFilePages(file: string): Promise<string[]> {
  return splitText(await readFile(file, 'utf8'));
}

/** A page with less text than this is sent to the AI as an image to be read (SPEC, AI design). */
export const LITTLE_TEXT = 100;
