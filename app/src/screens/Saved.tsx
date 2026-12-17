import { Link, useParams } from 'react-router';
import { AnswerBlock, QuestionBubble } from '../components/Answer.tsx';
import { ChevronIcon } from '../components/Icons.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { useCourse, useMaterials, useMessage, useSaved } from '../db/hooks.ts';
import { formatDate } from '../lib/dates.ts';
import { CourseNotFound } from './CourseNotFound.tsx';

/** A7: the saved answers of a course, readable offline. */
export function SavedAnswers() {
  const { courseId } = useParams();
  const course = useCourse(courseId);
  const saved = useSaved(courseId);

  if (course === undefined || saved === undefined) return null;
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
      {saved.length === 0 ? (
        <div className="empty-card">No saved answers yet. Save an answer in Ask to read it here, also without internet.</div>
      ) : (
        <ul className="card plain-list">
          {saved.map(({ answer, question }) => (
            <li key={answer.id} className="row">
              <Link to={`/courses/${course.id}/answers/${answer.id}`} className="row-link row-main saved-row">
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
          ))}
        </ul>
      )}
    </SubScreen>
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
