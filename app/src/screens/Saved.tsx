import { Link, useParams } from 'react-router';
import type { Message } from '@kazuguru/shared';
import { AnswerBlock, QuestionBubble } from '../components/Answer.tsx';
import { ChevronIcon } from '../components/Icons.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { useCourse, useMaterials, useMessage, useSaved, useSavedSummaries } from '../db/hooks.ts';
import { summaryCount, summaryFiles, summaryPath } from '../components/Summary.tsx';
import { formatDate } from '../lib/dates.ts';
import { CourseNotFound } from './CourseNotFound.tsx';

/** A7: the saved answers of a course, readable offline. */
export function SavedAnswers() {
  const { courseId } = useParams();
  const course = useCourse(courseId);
  const saved = useSaved(courseId);
  const summaries = useSavedSummaries(courseId);
  const materials = useMaterials(courseId);

  if (course === undefined || saved === undefined || summaries === undefined || materials === undefined) return null;
  if (course === null) return <CourseNotFound />;

  return (
    <SubScreen
      title="Saved answers"
      back={{ to: `/courses/${course.id}/ask`, label: 'Back to Ask' }}
      action={
        <div className="ask-heading">
          <h1 className="ask-title">Saved answers</h1>
          <span className="subtitle">{course.name}</span>
        </div>
      }
    >
      {saved.length === 0 && summaries.length === 0 ? (
        <div className="empty-card">No saved answers yet. Save an answer in Ask to read it here, also without internet.</div>
      ) : (
        <ul className="card plain-list">
          {/* S5: summaries are saved by themselves and listed with the answers, newest first. */}
          {[
            ...summaries.map((summary) => ({ at: summary.created_at, summary, answer: null, question: undefined })),
            ...saved.map(({ answer, question }) => ({ at: answer.created_at, summary: null, answer, question })),
          ]
            .sort((a, b) => b.at.localeCompare(a.at))
            .map(({ summary, answer, question }) =>
              summary ? (
                <li key={summary.id} className="row">
                  <Link to={summaryPath(summary, 'saved')} className="row-link row-main saved-row">
                    <span className="row-title-small">{summary.title}</span>
                    <span className="row-detail">
                      {summaryFiles(summary, materials)} · {summaryCount(summary)}
                    </span>
                    <span className="row-detail">Summary from {formatDate(summary.created_at.slice(0, 10))}</span>
                  </Link>
                  <span className="row-margin row-margin-muted" aria-hidden="true">
                    <ChevronIcon />
                  </span>
                </li>
              ) : (
                <SavedRow key={answer!.id} courseId={course.id} answer={answer!} question={question} />
              ),
            )}
        </ul>
      )}
    </SubScreen>
  );
}

function SavedRow({ courseId, answer, question }: { courseId: string; answer: Message; question: Message | undefined }) {
  return (
    <li className="row">
      <Link to={`/courses/${courseId}/answers/${answer.id}`} className="row-link row-main saved-row">
        <span className="row-title-small">{question?.text ?? 'Answer'}</span>
        <span className="row-detail">
          {answer.text.replace(/\s*\[\d+\]/g, '').slice(0, 140)}
          {answer.text.length > 140 ? '…' : ''}
        </span>
        <span className="row-detail">Saved answer from {formatDate(answer.created_at.slice(0, 10))}</span>
      </Link>
      <span className="row-margin row-margin-muted" aria-hidden="true">
        <ChevronIcon />
      </span>
    </li>
  );
}

/** One saved answer with its question and sources. */
export function SavedAnswer() {
  const { courseId, answerId } = useParams();
  const course = useCourse(courseId);
  const answer = useMessage(answerId);
  const question = useMessage(answer?.reply_to ?? undefined);
  const materials = useMaterials(courseId);

  if (course === undefined || answer === undefined || question === undefined || materials === undefined) return null;
  if (course === null || answer === null) return <CourseNotFound />;

  return (
    <SubScreen
      title="Answer"
      back={{ to: `/courses/${course.id}/saved`, label: 'Back to saved answers' }}
      action={
        <div className="ask-heading">
          <h1 className="ask-title">Answer</h1>
          <span className="subtitle">{course.name}</span>
        </div>
      }
    >
      <div className="ask-turn">
        {question && <QuestionBubble text={question.text} />}
        <AnswerBlock answer={answer} question={question ?? undefined} materials={materials} from="saved" />
      </div>
    </SubScreen>
  );
}
