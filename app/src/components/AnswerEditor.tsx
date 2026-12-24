import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { parseNumber, type AttemptAnswer, type Exercise, type NumericSolution, type TextSolution } from '@kazuguru/shared';
import { FieldRow, FieldSheet, FieldUnit } from './Field.tsx';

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
        <ResultField
          value={typed}
          unit={unit}
          onChange={(value) => {
            setTyped(value);
            onChange({ value: parseNumber(value), working: numeric.working });
          }}
        />
        <LongAnswer label="Working" mono value={numeric.working} onChange={(working) => onChange({ value: numeric.value, working })} />
      </>
    );
  }
  if (exercise.type === 'code') {
    const code = answer && 'code' in answer ? answer.code : '';
    return <CodeEditor value={code} onChange={(v) => onChange({ code: v })} label={language ? `Your code (${language})` : 'Your code'} />;
  }
  const text = answer && 'text' in answer ? answer.text : '';
  return <LongAnswer label="Your answer" points={exercise.points} value={text} onChange={(v) => onChange({ text: v })} />;
}

/** A number answer: a row on a sheet, with its unit in the margin (DESIGN.md, Patterns; screen 48). */
export function ResultField(props: { value: string; unit: string | null; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <FieldSheet>
      <FieldRow id={id} label="Result" mark={props.unit ? <FieldUnit>{props.unit}</FieldUnit> : undefined}>
        <input
          id={id}
          className="field-row-input result-input"
          inputMode="decimal"
          autoComplete="off"
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
      </FieldRow>
    </FieldSheet>
  );
}

/**
 * A long answer: one sheet of lined paper, with the points the question is worth at the top of the
 * margin (screen 48). Working for a number is shorter, in the mono font, and has no points.
 */
export function LongAnswer(props: { label: string; value: string; onChange: (value: string) => void; points?: number; mono?: boolean }) {
  const id = useId();
  return (
    <div className={props.mono ? 'field' : 'field field-grow'}>
      <label htmlFor={id} className="field-label">
        {props.label}
      </label>
      <div className={props.mono ? 'answer-sheet answer-sheet-short' : 'answer-sheet'}>
        <textarea
          id={id}
          className={props.mono ? 'answer-paper mono-input' : 'answer-paper'}
          rows={props.mono ? 6 : 10}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
        {/* The points are also said at the top of the question, so screen readers skip this copy. */}
        <span className="answer-margin" aria-hidden="true">
          {props.points !== undefined && (Number.isInteger(props.points) ? props.points : props.points.toFixed(1))}
        </span>
      </div>
    </div>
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

