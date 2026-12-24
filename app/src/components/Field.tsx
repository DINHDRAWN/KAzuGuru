import type { MouseEvent, ReactNode } from 'react';
import { AlertIcon, LockIcon } from './Icons.tsx';

/** Fields that belong together: rows on one exam sheet (DESIGN.md, Patterns; screens 45 and 48). */
export function FieldSheet(props: { children: ReactNode; className?: string }) {
  return <div className={props.className ? `field-sheet ${props.className}` : 'field-sheet'}>{props.children}</div>;
}

/**
 * One field as a row on the sheet: the label on top, the value below and, right of the red margin
 * line, one mark: the icon of the field, the chevron of a list, the eye of a password or a unit.
 * The whole row is the touch target. `children` is the native control, with the row's `id`.
 *
 * A date or a list lies over the whole row (class `field-row-cover`), so one tap opens its picker;
 * `value` then shows what it holds. A row without a control only shows `value`, such as a chosen
 * file; `locked` marks one that cannot be changed: the value in muted and a lock in the margin.
 */
export function FieldRow(props: {
  id: string;
  label: ReactNode;
  mark?: ReactNode;
  value?: ReactNode;
  invalid?: boolean;
  locked?: boolean;
  /** An error or a hint under the value (FieldError, FieldHint); outside the label, so it is not part of the field's name. */
  below?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const { id, locked } = props;
  const control = props.children !== undefined && !locked;

  // A tap on the margin, the padding or the line below selects the field, as a tap on its label does.
  function select(event: MouseEvent<HTMLDivElement>) {
    if ((event.target as Element).closest('button, a, input, select, textarea, label')) return;
    document.getElementById(id)?.focus();
  }

  const classes = [
    'field-row',
    !control && 'field-row-static',
    props.invalid && 'field-row-invalid',
    locked && 'field-row-locked',
    props.className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={classes} onClick={control ? select : undefined}>
      <div className="field-row-main">
        {control ? (
          <label htmlFor={id} className="field-row-label">
            {props.label}
          </label>
        ) : (
          <span className="field-row-label">{props.label}</span>
        )}
        {props.value !== undefined && (
          // Under a control that covers the row, the control itself tells screen readers its value.
          <span className="field-row-value" aria-hidden={control ? true : undefined}>
            {props.value}
          </span>
        )}
        {control && props.children}
        {props.below}
      </div>
      <span className="field-row-mark">{locked ? <LockIcon /> : props.mark}</span>
    </div>
  );
}

/** The error of a field, under its value; the control points to it with aria-describedby. */
export function FieldError(props: { id: string; alert?: boolean; children: ReactNode }) {
  return (
    <div id={props.id} className="field-row-error" role={props.alert ? 'alert' : undefined}>
      <AlertIcon size={18} />
      {props.children}
    </div>
  );
}

/** A hint under a field, only where its label cannot say it (DESIGN.md, Patterns). */
export function FieldHint(props: { id: string; children: ReactNode }) {
  return (
    <div id={props.id} className="field-row-hint">
      {props.children}
    </div>
  );
}

/** A number's unit in the margin, such as "tokens" or "€". */
export function FieldUnit({ children }: { children: ReactNode }) {
  return <span className="field-row-unit">{children}</span>;
}
