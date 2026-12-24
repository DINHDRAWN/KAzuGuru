import { useEffect, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { BackIcon, CoursesIcon, HomeIcon, SettingsIcon } from './Icons.tsx';

function useTitle(title: string) {
  useEffect(() => {
    document.title = title === 'Home' ? 'KAzuGuru' : `${title} · KAzuGuru`;
  }, [title]);
}

/**
 * Home, Courses and Settings, with the floating bottom bar over them. The bar stays mounted while
 * the page changes, so its highlight glides to the new tab; the new page fades in (DESIGN.md).
 */
export function TabLayout() {
  const { pathname } = useLocation();
  return (
    <>
      <div key={pathname} className="tab-page">
        <Outlet />
      </div>
      {/* The page scrolls under the bar and fades into the background. */}
      <div className="bottom-fade" aria-hidden="true" />
      <BottomBar />
    </>
  );
}

/** Home, Courses and Settings: brand and large title; the bottom bar comes from TabLayout. */
export function TabScreen(props: { title: string; tagline?: boolean; action?: ReactNode; children: ReactNode }) {
  useTitle(props.title);
  return (
    <div className="screen tab-screen">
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
    </div>
  );
}

const TABS = [
  { to: '/', label: 'Home', icon: <HomeIcon />, end: true },
  { to: '/courses', label: 'Courses', icon: <CoursesIcon />, end: false },
  { to: '/settings', label: 'Settings', icon: <SettingsIcon />, end: false },
];

/** The floating bar (screens 43, 44): round, with a round highlight behind the current tab. */
function BottomBar() {
  const { pathname } = useLocation();
  const current = TABS.findIndex((tab) => (tab.end ? pathname === tab.to : pathname.startsWith(tab.to)));
  return (
    <nav aria-label="Main" className="bottom-bar">
      <div className="bottom-bar-tabs">
        {current >= 0 && <span className="bottom-bar-highlight" aria-hidden="true" style={{ transform: `translateX(${current * 100}%)` }} />}
        {TABS.map((tab) => (
          <NavLink key={tab.to} to={tab.to} end={tab.end} className="bottom-tab">
            {tab.icon}
            {tab.label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

/** Every other screen: a back button instead of the bottom bar. */
export function SubScreen(props: {
  title: string;
  back: { to: string; label: string };
  /** Instead of following the back link, such as going back in the history to a form that is still open. */
  onBack?: () => void;
  action?: ReactNode;
  /** At the right end of the header, after the title, such as Export. */
  after?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  useTitle(props.title);
  const { onBack } = props;
  return (
    <div className="screen">
      <header className="sub-header">
        <Link
          to={props.back.to}
          aria-label={props.back.label}
          className="icon-link"
          onClick={
            onBack
              ? (event) => {
                  event.preventDefault();
                  onBack();
                }
              : undefined
          }
        >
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
