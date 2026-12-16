import type { MaterialKind } from '@kazuguru/shared';

/** C2: the kinds of material, as the interface names them. */
export const KIND_LABELS: Record<MaterialKind, string> = {
  script: 'Script',
  slides: 'Slides',
  exercise_sheet: 'Exercise sheet',
  old_exam: 'Old exam',
  notes: 'Notes',
};
