import { useEffect, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { BackIcon, CoursesIcon, HomeIcon, SettingsIcon } from './Icons.tsx';

function useTitle(title: string) {
  useEffect(() => {
    document.title = title === 'Home' ? 'KAzuGuru' : `${title} · KAzuGuru`;
  }, [title]);
}

/** Home, Courses and Settings: brand, large title and the bottom bar. */
export function TabScreen(props: { title: string; tagline?: boolean; action?: ReactNode; children: ReactNode }) {
  useTitle(props.title);
  return (
    <div className="screen">
      <header className="tab-header">
        <div className="brand">
          KAzuGuru
          {props.tagline && (
            <span lang="de" className="tagline">
              Von K.A. zu Guru
            </span>
          )}
        </div>
        <div className="title-row">
          <h1 className="page-title">{props.title}</h1>
          {props.action}
        </div>
      </header>
      <main className="screen-main">{props.children}</main>
      <BottomBar />
    </div>
  );
}

function BottomBar() {
  const tabs = [
    { to: '/', label: 'Home', icon: <HomeIcon />, end: true },
    { to: '/courses', label: 'Courses', icon: <CoursesIcon />, end: false },
    { to: '/settings', label: 'Settings', icon: <SettingsIcon />, end: false },
  ];
  return (
    <nav aria-label="Main" className="bottom-bar">
      {tabs.map((tab) => (
        <NavLink key={tab.to} to={tab.to} end={tab.end} className="bottom-tab">
          {tab.icon}
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}

/** Every other screen: a back button instead of the bottom bar. */
export function SubScreen(props: {
  title: string;
  back: { to: string; label: string };
  action?: ReactNode;
  /** At the right end of the header, after the title, such as Export. */
  after?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  useTitle(props.title);
  return (
    <div className="screen">
      <header className="sub-header">
        <Link to={props.back.to} aria-label={props.back.label} className="icon-link">
          <BackIcon />
        </Link>
        {props.action}
        {props.after}
      </header>
      <main className="screen-main">{props.children}</main>
      {props.footer && <footer className="screen-footer">{props.footer}</footer>}
    </div>
  );
}
