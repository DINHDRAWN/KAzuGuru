/**
 * X1, X2, X4, X5: saving, sharing, copying and printing an export, all on the device. In the
 * Android app, the WebView can neither print nor download, so the app's own bridge does both:
 * Android's print service (which also saves PDFs) and the share sheet.
 */

type AndroidBridge = {
  print(title: string): void;
  /** false if the file could not be written. */
  shareFile(name: string, mime: string, content: string): boolean;
};

function androidBridge(): AndroidBridge | undefined {
  return (window as unknown as { KazuguruAndroid?: AndroidBridge }).KazuguruAndroid;
}

/** Saves a text file: the share sheet on phones (Save to Files, send), a download on laptops. */
export async function saveTextFile(name: string, mime: string, content: string): Promise<void> {
  const android = androidBridge();
  if (android) {
    if (!android.shareFile(name, mime, content)) throw new Error('The file could not be saved.');
    return;
  }
  const file = new File([content], name, { type: mime });
  const phone = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  if (phone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      // Sharing is not allowed here: download instead.
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Copies text; false if the device does not allow it. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older WebViews: copy from a hidden text field.
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.append(field);
    field.select();
    const done = document.execCommand('copy');
    field.remove();
    return done;
  }
}

/** Opens the print dialog for the page as it is; the print style sheet shows only the export. */
export function printPage(title: string): void {
  const android = androidBridge();
  if (android) return android.print(title);
  // The title names the PDF when it is saved.
  const before = document.title;
  document.title = title;
  window.addEventListener('afterprint', () => (document.title = before), { once: true });
  window.print();
}
