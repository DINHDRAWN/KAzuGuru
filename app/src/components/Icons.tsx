import type { ReactNode } from 'react';

/** 2 px line icons, as in design/source. */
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

type P = { size?: number };

export const HomeIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />
  </Icon>
);
export const CoursesIcon = (p: P) => (
  <Icon {...p}>
    <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" />
    <path d="M5 17a3 3 0 0 1 3-3h11" />
  </Icon>
);
export const SettingsIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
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
    <circle cx="12" cy="12" r="2.5" />
  </Icon>
);
export const EyeOffIcon = (p: P) => (
  <Icon size={22} {...p}>
    <path d="M4 4l16 16M10.6 6.1A9.6 9.6 0 0 1 12 6c5.5 0 9 6 9 6a15 15 0 0 1-2.7 3.3M6.3 7.8A15 15 0 0 0 3 12s3.5 6 9 6a8.6 8.6 0 0 0 4-1" />
  </Icon>
);
export const OfflineIcon = (p: P) => (
  <Icon size={18} {...p}>
    <path d="M4 4l16 16M8.5 15.5a5 5 0 0 1 7 0M5 12a10 10 0 0 1 5-2.7M14.5 9.5A10 10 0 0 1 19 12M12 19h.01" />
  </Icon>
);
export const PhoneIcon = (p: P) => (
  <Icon {...p}>
    <rect x="7" y="3" width="10" height="18" rx="2" />
    <path d="M11 18h2" />
  </Icon>
);
export const LaptopIcon = (p: P) => (
  <Icon {...p}>
    <rect x="5" y="5" width="14" height="10" rx="1.5" />
    <path d="M3 19h18" />
  </Icon>
);
export const ServerIcon = (p: P) => (
  <Icon {...p}>
    <rect x="4" y="4" width="16" height="7" rx="1.5" />
    <rect x="4" y="13" width="16" height="7" rx="1.5" />
    <path d="M8 7.5h.01M8 16.5h.01" />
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
    <path d="M14 3v5h5M10 13h6M10 17h6" />
  </Icon>
);
export const DownloadIcon = (p: P) => (
  <Icon size={20} {...p}>
    <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
  </Icon>
);
export const ChatIcon = (p: P) => (
  <Icon size={20} {...p}>
    <path d="M4 5h16v11H9l-5 4z" />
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
    <path d="M6 21V4h11l-2 4 2 4H6" />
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
    <path d="M14 3v4h4M9 12h6M9 16h6" />
  </Icon>
);
export const ClockIcon = (p: P) => (
  <Icon size={20} {...p}>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 8v4l3 2" />
  </Icon>
);

export const ExportIcon = (p: P) => (
  <Icon size={20} {...p}>
    <path d="M12 15V3M7 8l5-5 5 5" />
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
    <path d="M7 3h12a2 2 0 0 1 2 2v12" />
  </Icon>
);

export const CopyIcon = (p: P) => (
  <Icon {...p}>
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M15 9V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h4" />
  </Icon>
);
