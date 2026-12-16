import { createBrowserRouter, Navigate, Outlet, ScrollRestoration } from 'react-router';
import { Activity } from './screens/Activity.tsx';
import { AddMaterial } from './screens/AddMaterial.tsx';
import { AiSpending } from './screens/AiSpending.tsx';
import { Course } from './screens/Course.tsx';
import { Courses } from './screens/Courses.tsx';
import { EditCourse } from './screens/EditCourse.tsx';
import { Home } from './screens/Home.tsx';
import { Login } from './screens/Login.tsx';
import { NewCourse } from './screens/NewCourse.tsx';
import { Settings } from './screens/Settings.tsx';
import { SourcePage } from './screens/SourcePage.tsx';
import { Sync } from './screens/Sync.tsx';
import { Topics } from './screens/Topics.tsx';
import { useSession } from './sync/hooks.ts';

/** The app requires a login (SPEC, Security). Until then, and after a new password, only Log in shows. */
function Root() {
  const session = useSession();
  if (!session) return null;
  if (session.state !== 'active') return <Login session={session} />;
  return (
    <>
      <Outlet />
      <ScrollRestoration />
    </>
  );
}

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/courses', element: <Courses /> },
      { path: '/courses/new', element: <NewCourse /> },
      { path: '/courses/:courseId', element: <Course /> },
      { path: '/courses/:courseId/edit', element: <EditCourse /> },
      { path: '/courses/:courseId/topics', element: <Topics /> },
      { path: '/courses/:courseId/material/new', element: <AddMaterial /> },
      { path: '/courses/:courseId/materials/:materialId/pages/:pageNumber', element: <SourcePage /> },
      { path: '/sync', element: <Sync /> },
      { path: '/settings', element: <Settings /> },
      { path: '/settings/activity', element: <Activity /> },
      { path: '/settings/ai-spending', element: <AiSpending /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
