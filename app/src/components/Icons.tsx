import type { ReactNode } from 'react';
import type { CourseIcon } from '@kazuguru/shared';

/**
 * 2 px line icons in two tones, as in design/source (DESIGN.md, Layout): the main shape in the text
 * colour and one detail, wrapped in <Tone>, in `selected-border`. Arrows, plus, close and tick have
 * one tone, and so does every icon on a filled button (see `.icon-tone` in app.css).
 */
function Icon({ size = 24, children }: { size?: number; children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      style={{ flex: 'none' }}
    >
      {children}
    </svg>
  );
}

/** The detail of an icon in the second tone. */
function Tone({ children }: { children: ReactNode }) {
  return <g className="icon-tone">{children}</g>;
}

type P = { size?: number };

export const HomeIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 11l8-7 8 7v9H4z" />
    <Tone>
      <path d="M9.5 20v-6h5v6" />
    </Tone>
  </Icon>
);
export const CoursesIcon = (p: P) => (
  <Icon {...p}>
    <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" />
    <Tone>
      <path d="M9 8.5h6" />
      <path d="M5 17a3 3 0 0 1 3-3h11" />
    </Tone>
  </Icon>
);
export const SettingsIcon = (p: P) => (
  <Icon {...p}>
    <Tone>
      <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
    </Tone>
    <circle cx="16" cy="7" r="3" />
    <circle cx="8" cy="17" r="3" />
  </Icon>
);
export const BackIcon = (p: P) => (
  <Icon {...p}>
    <path d="M15 5l-7 7 7 7" />
  </Icon>
);
export const ChevronIcon = (p: P) => (
  <Icon size={20} {...p}>
    <path d="M9 5l7 7-7 7" />
  </Icon>
);
export const ChevronDownIcon = (p: P) => (
  <Icon {...p}>
    <path d="m6 9 6 6 6-6" />
  </Icon>
);

export const PlusIcon = (p: P) => (
  <Icon size={20} {...p}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
export const UpIcon = (p: P) => (
  <Icon size={20} {...p}>
    <path d="M6 14l6-6 6 6" />
  </Icon>
);
export const CloseIcon = (p: P) => (
  <Icon size={20} {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
);
export const CheckIcon = (p: P) => (
  <Icon size={16} {...p}>
    <path d="M5 12l5 5 9-10" />
  </Icon>
);
export const AlertIcon = (p: P) => (
  <Icon size={16} {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v6M12 16.5v.5" />
  </Icon>
);
export const EyeIcon = (p: P) => (
  <Icon size={22} {...p}>
    <path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" />
    <Tone>
      <circle cx="12" cy="12" r="2.5" />
    </Tone>
  </Icon>
);
export const EyeOffIcon = (p: P) => (
  <Icon size={22} {...p}>
    <path d="M10.6 6.1A9.6 9.6 0 0 1 12 6c5.5 0 9 6 9 6a15 15 0 0 1-2.7 3.3M6.3 7.8A15 15 0 0 0 3 12s3.5 6 9 6a8.6 8.6 0 0 0 4-1" />
    <Tone>
      <path d="M4 4l16 16" />
    </Tone>
  </Icon>
);
export const OfflineIcon = (p: P) => (
  <Icon size={18} {...p}>
    <path d="M8.5 15.5a5 5 0 0 1 7 0M5 12a10 10 0 0 1 5-2.7M14.5 9.5A10 10 0 0 1 19 12M12 19h.01" />
    <Tone>
      <path d="M4 4l16 16" />
    </Tone>
  </Icon>
);
export const PhoneIcon = (p: P) => (
  <Icon {...p}>
    <rect x="7" y="3" width="10" height="18" rx="2" />
    <Tone>
      <path d="M11 18h2" />
    </Tone>
  </Icon>
);
export const LaptopIcon = (p: P) => (
  <Icon {...p}>
    <rect x="5" y="5" width="14" height="10" rx="1.5" />
    <Tone>
      <path d="M3 19h18" />
    </Tone>
  </Icon>
);
export const ServerIcon = (p: P) => (
  <Icon {...p}>
    <rect x="4" y="4" width="16" height="7" rx="1.5" />
    <rect x="4" y="13" width="16" height="7" rx="1.5" />
    <Tone>
      <path d="M8 7.5h.01M8 16.5h.01" />
    </Tone>
  </Icon>
);
export const RetryIcon = (p: P) => (
  <Icon size={20} {...p}>
    <path d="M5 11a7 7 0 0 1 12-4l2 2M19 5v4h-4M19 13a7 7 0 0 1-12 4l-2-2M5 19v-4h4" />
  </Icon>
);
export const FileIcon = (p: P) => (
  <Icon size={22} {...p}>
    <path d="M7 3h7l5 5v13H7z" />
    <path d="M14 3v5h5" />
    <Tone>
      <path d="M10 13h6M10 17h6" />
    </Tone>
  </Icon>
);
export const DownloadIcon = (p: P) => (
  <Icon size={20} {...p}>
    <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
  </Icon>
);
export const ChatIcon = (p: P) => (
  <Icon size={20} {...p}>
    <path d="M4 5h16v11H11l-4 4v-4H4z" />
    <Tone>
      <path d="M8 10.5h8" />
    </Tone>
  </Icon>
);
export const LeftIcon = (p: P) => (
  <Icon size={22} {...p}>
    <path d="M15 5l-7 7 7 7" />
  </Icon>
);
export const RightIcon = (p: P) => (
  <Icon size={22} {...p}>
    <path d="M9 5l7 7-7 7" />
  </Icon>
);
export const FlagIcon = (p: P) => (
  <Icon size={20} {...p}>
    <path d="M6 4h11l-2 4 2 4H6" />
    <Tone>
      <path d="M6 21V4" />
    </Tone>
  </Icon>
);
export const SendIcon = (p: P) => (
  <Icon size={22} {...p}>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </Icon>
);
export const DocumentIcon = (p: P) => (
  <Icon size={16} {...p}>
    <path d="M6 3h8l4 4v14H6z" />
    <path d="M14 3v4h4" />
    <Tone>
      <path d="M9 12h6M9 16h6" />
    </Tone>
  </Icon>
);
export const ClockIcon = (p: P) => (
  <Icon size={20} {...p}>
    <circle cx="12" cy="12" r="8" />
    <Tone>
      <path d="M12 8v4l3 2" />
    </Tone>
  </Icon>
);

export const ExportIcon = (p: P) => (
  <Icon size={20} {...p}>
    <Tone>
      <path d="M12 15V3M7 8l5-5 5 5" />
    </Tone>
    <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
  </Icon>
);

export const HashIcon = (p: P) => (
  <Icon {...p}>
    <path d="M5 9h15M4 15h15M10 3 8 21M16 3l-2 18" />
  </Icon>
);

export const CardsIcon = (p: P) => (
  <Icon size={20} {...p}>
    <rect x="3" y="7" width="14" height="14" rx="2" />
    <Tone>
      <path d="M7 3h12a2 2 0 0 1 2 2v12" />
    </Tone>
  </Icon>
);

export const CopyIcon = (p: P) => (
  <Icon {...p}>
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <Tone>
      <path d="M15 9V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h4" />
    </Tone>
  </Icon>
);

/* The marks of fields on an exam sheet (screens 45 and 48). */
export const PersonIcon = (p: P) => (
  <Icon {...p}>
    <Tone>
      <circle cx="12" cy="8" r="3.5" />
    </Tone>
    <path d="M5 20a7 7 0 0 1 14 0" />
  </Icon>
);
export const PencilIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 20l1-5L16 4l4 4L9 19z" />
    <Tone>
      <path d="M13.5 6.5l4 4" />
    </Tone>
  </Icon>
);
export const CalendarIcon = (p: P) => (
  <Icon {...p}>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <Tone>
      <path d="M4 10h16M9 3v4M15 3v4" />
    </Tone>
  </Icon>
);
export const LockIcon = (p: P) => (
  <Icon {...p}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <Tone>
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Tone>
  </Icon>
);

/* C6: the icons a course can have (screen 46). One tone: they take the colour of the course. */
const COURSE_GLYPHS: Record<CourseIcon, ReactNode> = {
  book: (
    <>
      <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" />
      <path d="M5 17a3 3 0 0 1 3-3h11" />
    </>
  ),
  code: <path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14" />,
  network: (
    <>
      <circle cx="12" cy="5" r="2.5" />
      <circle cx="5" cy="18" r="2.5" />
      <circle cx="19" cy="18" r="2.5" />
      <path d="M10.8 7.2L6.3 15.8M13.2 7.2l4.5 8.6M7.5 18h9" />
    </>
  ),
  scales: <path d="M12 4v16M8 20h8M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z" />,
  maths: <path d="M17 7V5H6l6 7-6 7h11v-2" />,
  flask: <path d="M9 3h6M10 3v6l-5 9.5A1.7 1.7 0 0 0 6.5 21h11a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7.5 15h9" />,
  chart: <path d="M4 4v16h16M8 16v-4M12.5 16V8M17 16v-6" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17" />
    </>
  ),
  speech: <path d="M4 5h16v11H11l-4 4v-4H4z" />,
  chip: (
    <>
      <rect x="7" y="7" width="10" height="10" rx="1.5" />
      <path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" />
    </>
  ),
};

export function CourseGlyph({ icon, size = 24 }: { icon: CourseIcon; size?: number }) {
  return <Icon size={size}>{COURSE_GLYPHS[icon]}</Icon>;
}
