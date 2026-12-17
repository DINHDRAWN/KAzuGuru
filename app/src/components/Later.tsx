import { useCallback, useState } from 'react';

/**
 * Features of later milestones keep their buttons. Tapping one explains that it is not
 * available yet, in a note that screen readers announce.
 */
export function useLaterNote(): [string, (message: string) => void] {
  const [note, setNote] = useState('');
  const show = useCallback((message: string) => {
    // Clearing first makes screen readers announce the same message again on a second tap.
    setNote('');
    requestAnimationFrame(() => setNote(message));
  }, []);
  return [note, show];
}

export function LaterNote({ note, id }: { note: string; id?: string }) {
  return (
    <p className="note" role="status" id={id}>
      {note}
    </p>
  );
}

export const LATER = {
  makeExercise: 'Making an exercise from an answer is not available yet. It comes with exercises.',
  practise: 'Practice is not available yet. It comes with exercises.',
  create: 'Creating exercises and mock exams is not available yet.',
  download: 'Downloading a course for offline use is not available yet.',
  /** SPEC, Offline use: a button that needs internet explains why it is not available. */
  needsServer: 'Adding material needs a connection to your mini PC. Try again when you are online.',
  askNeedsServer: 'Asking a new question needs a connection to your mini PC. Saved answers can be read without it.',
} as const;
