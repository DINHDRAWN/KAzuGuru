import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { COURSE_ICONS } from '@kazuguru/shared';
import * as Icons from './Icons.tsx';

/** DESIGN.md, Layout: arrows, plus, close and tick have one tone; so do the alert sign and the hash. */
const ONE_TONE = [
  'BackIcon',
  'ChevronIcon',
  'ChevronDownIcon',
  'PlusIcon',
  'UpIcon',
  'CloseIcon',
  'CheckIcon',
  'AlertIcon',
  'RetryIcon',
  'DownloadIcon',
  'LeftIcon',
  'RightIcon',
  'SendIcon',
  'HashIcon',
];

/** The sizes the icons had before they got two tones (milestone 10 keeps them). */
const SIZES: Record<string, number> = {
  HomeIcon: 24,
  CoursesIcon: 24,
  SettingsIcon: 24,
  BackIcon: 24,
  ChevronIcon: 20,
  ChevronDownIcon: 24,
  PlusIcon: 20,
  UpIcon: 20,
  CloseIcon: 20,
  CheckIcon: 16,
  AlertIcon: 16,
  EyeIcon: 22,
  EyeOffIcon: 22,
  OfflineIcon: 18,
  PhoneIcon: 24,
  LaptopIcon: 24,
  ServerIcon: 24,
  RetryIcon: 20,
  FileIcon: 22,
  DownloadIcon: 20,
  ChatIcon: 20,
  LeftIcon: 22,
  RightIcon: 22,
  FlagIcon: 20,
  SendIcon: 22,
  DocumentIcon: 16,
  ClockIcon: 20,
  ExportIcon: 20,
  HashIcon: 24,
  CardsIcon: 20,
  CopyIcon: 24,
};

// The interface icons; a course's own icon (CourseGlyph) takes the course colour and has one tone.
const icons = Object.entries(Icons).filter(([name]) => name.endsWith('Icon')) as [string, FunctionComponent<{ size?: number }>][];
const draw = (icon: FunctionComponent<{ size?: number }>) => renderToStaticMarkup(createElement(icon));

describe('icons in two tones (DESIGN.md, Layout)', () => {
  it('draws one detail of an icon in the second tone, and arrows, plus, close and tick in one', () => {
    for (const [name, icon] of icons) {
      const tones = draw(icon).match(/class="icon-tone"/g)?.length ?? 0;
      expect(tones, name).toBe(ONE_TONE.includes(name) ? 0 : 1);
    }
  });

  it('keeps the names and sizes of the icons', () => {
    const names = icons.map(([name]) => name);
    for (const [name, size] of Object.entries(SIZES)) {
      expect(names, name).toContain(name);
      expect(draw(Icons[name as keyof typeof Icons] as FunctionComponent<{ size?: number }>), name).toContain(`width="${size}"`);
    }
  });
});

describe('course icons (C6)', () => {
  it('draws each of the 10 course icons in one tone', () => {
    for (const icon of COURSE_ICONS) {
      const svg = renderToStaticMarkup(createElement(Icons.CourseGlyph, { icon }));
      expect(svg, icon).toContain('<path');
      expect(svg, icon).not.toContain('icon-tone');
    }
  });
});
