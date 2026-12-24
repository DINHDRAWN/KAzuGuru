import { createBrowserRouter, Navigate, Outlet, ScrollRestoration } from 'react-router';
import { Activity } from './screens/Activity.tsx';
import { AddMaterial } from './screens/AddMaterial.tsx';
import { AiSpending } from './screens/AiSpending.tsx';
import { Appearance } from './screens/Appearance.tsx';
import { AskNew, AskPanel } from './screens/Ask.tsx';
import { AskSource } from './screens/AskSource.tsx';
import { Course } from './screens/Course.tsx';
import { Courses } from './screens/Courses.tsx';
import { CourseLookPicker } from './screens/CourseLookPicker.tsx';
import { EditCourse } from './screens/EditCourse.tsx';
import { Home } from './screens/Home.tsx';
import { Login } from './screens/Login.tsx';
import { Create } from './screens/Create.tsx';
import { Practice } from './screens/Practice.tsx';
import { ExamHome, ExamRun } from './screens/Exam.tsx';
import { ExamAnswers, ExamResults } from './screens/ExamResults.tsx';
import { EditExam, EditSet } from './screens/EditTitle.tsx';
import { SetProgress } from './screens/SetProgress.tsx';
import { SavedAnswer, SavedAnswers } from './screens/Saved.tsx';
import { NewCourse } from './screens/NewCourse.tsx';
import { Settings } from './screens/Settings.tsx';
import { SourcePage } from './screens/SourcePage.tsx';
import { SummaryPage, SummarySource } from './screens/Summary.tsx';
import { Sync } from './screens/Sync.tsx';
import { Topics } from './screens/Topics.tsx';
import { useSession } from './sync/hooks.ts';
import { PrintHost } from './components/PrintDoc.tsx';
import { TabLayout } from './components/Screens.tsx';

/** The app requires a login (SPEC, Security). Until then, and after a new password, only Log in shows. */
function Root() {
  const session = useSession();
  if (!session) return null;
  if (session.state !== 'active') return <Login session={session} />;
  return (
    <>
      <Outlet />
      <ScrollRestoration />
      <PrintHost />
    </>
  );
}

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      // Home, Courses and Settings share the floating bottom bar. It stays mounted while the page
      // changes, so its highlight can glide from tab to tab (DESIGN.md, Patterns).
      {
        element: <TabLayout />,
        children: [
          { path: '/', element: <Home /> },
          { path: '/courses', element: <Courses /> },
          { path: '/settings', element: <Settings /> },
        ],
      },
      // C6: the icon and colour picker is part of the form it was opened from, which stays open.
      { path: '/courses/new', element: <NewCourse />, children: [{ path: 'look', element: <CourseLookPicker /> }] },
      // A9: Ask is a panel over the course, so the course stays underneath it.
      { path: '/courses/:courseId', element: <Course />, children: [{ path: 'ask/:conversationId', element: <AskPanel /> }] },
      { path: '/courses/:courseId/edit', element: <EditCourse />, children: [{ path: 'look', element: <CourseLookPicker /> }] },
      { path: '/courses/:courseId/topics', element: <Topics /> },
      { path: '/courses/:courseId/material/new', element: <AddMaterial /> },
      { path: '/courses/:courseId/materials/:materialId/pages/:pageNumber', element: <SourcePage /> },
      { path: '/courses/:courseId/create', element: <Create /> },
      { path: '/courses/:courseId/sets/:setId', element: <SetProgress /> },
      { path: '/courses/:courseId/sets/:setId/edit', element: <EditSet /> },
      { path: '/courses/:courseId/practice', element: <Practice /> },
      { path: '/practice', element: <Practice /> },
      { path: '/courses/:courseId/exams/:examId', element: <ExamHome /> },
      { path: '/courses/:courseId/exams/:examId/edit', element: <EditExam /> },
      { path: '/courses/:courseId/exams/:examId/runs/:runId', element: <ExamRun /> },
      { path: '/courses/:courseId/exams/:examId/runs/:runId/results', element: <ExamResults /> },
      { path: '/courses/:courseId/exams/:examId/runs/:runId/answers', element: <ExamAnswers /> },
      { path: '/courses/:courseId/ask', element: <AskNew /> },
      { path: '/courses/:courseId/saved', element: <SavedAnswers /> },
      { path: '/courses/:courseId/answers/:answerId', element: <SavedAnswer /> },
      { path: '/courses/:courseId/answers/:answerId/sources/:number', element: <AskSource /> },
      { path: '/courses/:courseId/summaries/:summaryId', element: <SummaryPage /> },
      { path: '/courses/:courseId/summaries/:summaryId/sources/:number', element: <SummarySource /> },
      { path: '/sync', element: <Sync /> },
      { path: '/settings/appearance', element: <Appearance /> },
      { path: '/settings/activity', element: <Activity /> },
      { path: '/settings/ai-spending', element: <AiSpending /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
