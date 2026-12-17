import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Course, ExerciseType } from '@kazuguru/shared';
import { DownloadIcon } from '../components/Icons.tsx';
import { LATER, LaterNote, useLaterNote } from '../components/Later.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { createSet } from '../db/exercises.ts';
import { formatDate } from '../lib/dates.ts';
import { deviceKind, formatMegabytes } from '../lib/device.ts';
import { BYTES_PER_PAGE, coursePageImages, downloadCourse, downloadState, freeSpace, newestMaterial } from '../lib/download.ts';
import { db } from '../db/db.ts';
import { useServerState } from '../sync/hooks.ts';

/** SPEC, Download for offline: the button offers to create 50 exercises and 2 mock exams first. */
const MORE_EXERCISES = 50;
const MORE_EXAMS = 2;

/** Download for offline: the size first, then the page images; when it was last done. */
export function DownloadRow({ course, exercises }: { course: Course; exercises: number }) {
  const server = useServerState();
  const [note, showNote] = useLaterNote();
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(true);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [space, setSpace] = useState<number | null>(null);
  const info = useLiveQuery(async () => {
    const pages = await coursePageImages(course.id);
    return { pages: pages.length, state: await downloadState(course.id), newest: await newestMaterial(course.id) };
  }, [course.id]);

  useEffect(() => {
    if (open) void freeSpace().then(setSpace);
  }, [open]);

  if (!info) return null;
  const size = info.pages * BYTES_PER_PAGE;
  const where = deviceKind() === 'device' ? 'this device' : `this ${deviceKind()}`;
  let status = `Not on ${where} yet`;
  if (progress) status = `Downloading, ${progress.done} of ${progress.total} pages`;
  else if (info.state) {
    status = `Downloaded on ${formatDate(info.state.at.slice(0, 10))}`;
    if (info.newest && (!info.state.newestMaterial || info.newest > info.state.newestMaterial)) status += ', newer material since';
  }

  async function start() {
    setOpen(false);
    try {
      if (more) {
        const files = (await db.materials.where('course_id').equals(course.id).toArray()).filter((m) => m.deleted_at === null && m.status === 'ready');
        const base = { courseId: course.id, topicIds: [], materialIds: files.map((m) => m.id), types: ['multiple_choice', 'open_text'] as ExerciseType[], difficulty: 'exam' as const };
        await createSet({ ...base, count: MORE_EXERCISES });
        for (let i = 0; i < MORE_EXAMS; i++) await createSet({ ...base, count: 1, exam: { minutes: 60, points: 40 } });
      }
      await downloadCourse(course.id, (done, total) => setProgress({ done, total }));
    } catch {
      showNote('The download stopped: your mini PC could not be reached. Try again when you are online.');
    } finally {
      setProgress(null);
    }
  }

  return (
    <div>
      <div className="download-row">
        <span>{status}</span>
        <button
          type="button"
          className="btn btn-text"
          aria-describedby="download-note"
          disabled={progress !== null}
          onClick={() => (server?.status === 'away' ? showNote(LATER.downloadNeedsServer) : setOpen(true))}
        >
          <DownloadIcon />
          Download
        </button>
      </div>
      <LaterNote note={note} id="download-note" />
      <Sheet
        open={open}
        title="Download for offline"
        text={
          <>
            The original images of {info.pages} {info.pages === 1 ? 'page' : 'pages'}, about {formatMegabytes(size)}, are saved on {where}.
            This course's {exercises} {exercises === 1 ? 'exercise is' : 'exercises are'} here already.
            {space !== null && space < size * 2 && <strong> {where[0]!.toUpperCase() + where.slice(1)} is short of space.</strong>}
          </>
        }
        onClose={() => setOpen(false)}
      >
        <label className="check-row check-row-inline">
          <input type="checkbox" checked={more} onChange={(e) => setMore(e.target.checked)} />
          Create {MORE_EXERCISES} more exercises and {MORE_EXAMS} mock exams first
        </label>
        <button type="button" className="btn btn-primary" onClick={() => void start()}>
          Download
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </Sheet>
    </div>
  );
}
