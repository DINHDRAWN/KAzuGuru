import type { Material, Topic } from '@kazuguru/shared';
import { KIND_LABELS } from '../screens/kinds.ts';

/** C3: what is happening with a file, as one line for the user. `problem` lines show in red. */
export function statusLine(
  material: Material,
  topics: Topic[],
  upload: { sent: number; size: number } | undefined,
): { text: string; problem: boolean } {
  const of = (done: number, total: number) => (total > 0 ? `, ${done} of ${total}` : '');
  switch (material.status) {
    case 'uploading':
      if (!upload) return { text: 'Uploading from another device', problem: false };
      return { text: upload.sent > 0 ? `Uploading, ${Math.floor((upload.sent / upload.size) * 100)}%` : 'Waiting to upload', problem: false };
    case 'processing':
      if (material.step === 'reading') return { text: `Reading pages with little text${of(material.progress_done, material.progress_total)}`, problem: false };
      if (material.step === 'matching') return { text: `Matching pages to topics${of(material.progress_done, material.progress_total)}`, problem: false };
      return { text: `Reading pages${of(material.progress_done, material.progress_total)}`, problem: false };
    case 'waiting_for_approval':
      return {
        text: `About €${(material.estimate_eur ?? 0).toFixed(2)} to read and match ${material.page_count} ${material.page_count === 1 ? 'page' : 'pages'}`,
        problem: false,
      };
    case 'waiting_for_budget':
      return { text: 'Waiting: the monthly AI limit is reached', problem: true };
    case 'failed':
      return { text: material.error ?? 'Processing failed', problem: true };
    case 'ready': {
      const names = material.topic_ids.flatMap((id) => topics.find((t) => t.id === id)?.name ?? []);
      const covers = names.length === 0 ? 'whole course' : names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
      return { text: `${KIND_LABELS[material.kind]}, ${covers}, ${material.page_count} ${material.page_count === 1 ? 'page' : 'pages'}`, problem: false };
    }
  }
}
