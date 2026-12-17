import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { parseNumber, type AttemptAnswer, type Exercise, type NumericSolution, type TextSolution } from '@kazuguru/shared';

/**
 * Answering an exercise (E2; screens 26, 28, 30, 31, 33): multiple choice, a number with its
 * working, text on lined paper, or code with line numbers and a row of keys.
 */

export const LETTERS = 'ABCDEF';

/** An editor for one answer, kept as an attempt's answer (used by mock exams). */
export function AnswerEditor(props: { exercise: Exercise; answer: AttemptAnswer | undefined; onChange: (answer: AttemptAnswer) => void }) {
  const { exercise, answer, onChange } = props;
  const numeric = answer && 'value' in answer ? answer : { value: null, working: '' };
  // The number as typed, so "2," or "-" can be written before it is a number.
  const [typed, setTyped] = useState(numeric.value === null ? '' : String(numeric.value));
  const unit = exercise.type === 'numeric' ? (exercise.solution as NumericSolution).unit : null;
  const language = exercise.type === 'code' ? (exercise.solution as TextSolution).language : null;

  if (exercise.type === 'multiple_choice') {
    const choice = answer && 'choice' in answer ? answer.choice : null;
    return (
      <div className="options" role="group" aria-label="Answers">
        {exercise.options!.map((option, i) => (
          <button key={i} type="button" className="option" aria-pressed={choice === i} onClick={() => onChange({ choice: i })}>
            <span className="option-letter">{LETTERS[i]}</span>
            <span>{option}</span>
          </button>
        ))}
      </div>
    );
  }
  if (exercise.type === 'numeric') {
    return (
      <>
        <label className="field">
          <span className="field-label">Result</span>
          <span className="result-row">
            <input
              className="input result-input"
              inputMode="decimal"
              autoComplete="off"
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                onChange({ value: parseNumber(e.target.value), working: numeric.working });
              }}
            />
            {unit && <span className="result-unit">{unit}</span>}
          </span>
        </label>
        <label className="field">
          <span className="field-label">Working</span>
          <textarea
            className="paper-input mono-input"
            rows={6}
            value={numeric.working}
            onChange={(e) => onChange({ value: numeric.value, working: e.target.value })}
          />
        </label>
      </>
    );
  }
  if (exercise.type === 'code') {
    const code = answer && 'code' in answer ? answer.code : '';
    return <CodeEditor value={code} onChange={(v) => onChange({ code: v })} label={language ? `Your code (${language})` : 'Your code'} />;
  }
  const text = answer && 'text' in answer ? answer.text : '';
  return (
    <label className="field field-grow">
      <span className="field-label">Your answer</span>
      <textarea className="paper-input" rows={10} value={text} onChange={(e) => onChange({ text: e.target.value })} />
    </label>
  );
}

export const CameraIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
);

export function PhotoPreview({ photo, onRemove }: { photo: Blob; onRemove?: () => void }) {
  const url = useMemo(() => URL.createObjectURL(photo), [photo]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <div className="photo-preview">
      <img src={url} alt="Photo of your handwritten answer" />
      {onRemove && (
        <button type="button" className="btn btn-text" onClick={onRemove}>
          Remove photo
        </button>
      )}
    </div>
  );
}

const KEYS: [string, string][] = [
  ['Tab', '    '],
  ['(', '('],
  [')', ')'],
  ['[', '['],
  [']', ']'],
  [':', ':'],
  ['=', '='],
];

/** Code with line numbers and a row of keys that are hard to reach on a phone (DESIGN.md). */
export function CodeEditor(props: { value: string; onChange: (v: string) => void; label: string }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const lines = Math.max(8, props.value.split('\n').length);

  function insert(text: string) {
    const el = area.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end } = el;
    const next = props.value.slice(0, start) + text + props.value.slice(end);
    props.onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + text.length, start + text.length);
    });
  }

  return (
    <div className="field field-grow">
      <label htmlFor={id} className="field-label">
        {props.label}
      </label>
      <div className="code-editor">
        <div className="code-lines" aria-hidden="true">
          {Array.from({ length: lines }, (_, i) => (
            <span key={i}>{i + 1}</span>
          ))}
        </div>
        <textarea
          id={id}
          ref={area}
          className="code-input"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          rows={lines}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Tab' && !e.shiftKey) {
              e.preventDefault();
              insert('    ');
            }
          }}
        />
      </div>
      <div className="key-row" role="group" aria-label="Insert characters">
        {KEYS.map(([label, text]) => (
          <button key={label} type="button" className="key" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(text)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

