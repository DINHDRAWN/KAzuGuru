import type { Course, CourseColor, CourseIcon } from '@kazuguru/shared';
import { CourseGlyph } from './Icons.tsx';

export const ICON_NAMES: Record<CourseIcon, string> = {
  book: 'Book',
  code: 'Code',
  network: 'Network',
  scales: 'Scales',
  maths: 'Maths',
  flask: 'Flask',
  chart: 'Chart',
  globe: 'Globe',
  speech: 'Speech',
  chip: 'Chip',
};

export const COLOR_NAMES: Record<CourseColor, string> = {
  blue: 'Blue',
  teal: 'Teal',
  green: 'Green',
  yellow: 'Yellow',
  violet: 'Violet',
  pink: 'Pink',
  grey: 'Grey',
};

export interface Look {
  icon: CourseIcon;
  color: CourseColor;
}

/**
 * C6: the icon and colour of a course. One made by an app from before milestone 10 shows the book
 * in blue until the server has given it its own (with the next sync).
 */
export function courseLook(course: Pick<Course, 'icon' | 'color'>): Look {
  return { icon: course.icon ?? 'book', color: course.color ?? 'blue' };
}

/** "Network, teal", as the field on Add course shows it (screen 45). */
export function lookText({ icon, color }: Look): string {
  return `${ICON_NAMES[icon]}, ${COLOR_NAMES[color].toLowerCase()}`;
}

/** Tile and icon sizes: exam rows on Home, Courses, the course screen, the picker's preview. */
const SIZES = { row: 22, list: 26, title: 30, preview: 34 } as const;

/**
 * C6: a course's icon on its coloured tile (DESIGN.md, Patterns). The name is always beside it, so
 * the colour is never the only sign, and screen readers skip the tile.
 */
export function CourseTile({ look, size }: { look: Look; size: keyof typeof SIZES }) {
  return (
    <span className={`course-tile course-tile-${size} course-color-${look.color}`} aria-hidden="true">
      <CourseGlyph icon={look.icon} size={SIZES[size]} />
    </span>
  );
}
