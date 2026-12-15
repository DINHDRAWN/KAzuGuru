import { createBrowserRouter, Navigate, Outlet, ScrollRestoration } from 'react-router';
import { Course } from './screens/Course.tsx';
import { Courses } from './screens/Courses.tsx';
import { EditCourse } from './screens/EditCourse.tsx';
import { Home } from './screens/Home.tsx';
import { NewCourse } from './screens/NewCourse.tsx';
import { Settings } from './screens/Settings.tsx';
import { Topics } from './screens/Topics.tsx';

function Root() {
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
      { path: '/settings', element: <Settings /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
