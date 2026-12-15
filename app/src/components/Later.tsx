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
  material: 'Adding material is not available yet.',
  aiSpending: 'AI spending is not available yet. It comes with the AI features.',
  activity: 'The activity log is not available yet. It comes with the server.',
  export: 'Export is not available yet. It comes with the server.',
  account: 'There is no account yet. It comes with the server.',
} as const;
