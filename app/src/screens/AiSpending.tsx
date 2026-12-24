import { useEffect, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AI_WARNING_SHARE, type AiPurpose } from '@kazuguru/shared';
import { FieldRow, FieldSheet, FieldUnit } from '../components/Field.tsx';
import { AlertIcon } from '../components/Icons.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { db } from '../db/db.ts';
import { useBudget } from '../db/hooks.ts';
import { parseEuros, setAiLimit } from '../db/materials.ts';

const PURPOSES: [AiPurpose, string][] = [
  ['reading', 'Reading material'],
  ['exercises', 'Creating exercises'],
  ['mock_exams', 'Creating mock exams'],
  ['grading', 'Grading answers'],
  ['answering', 'Answering questions'],
  ['summaries', 'Summaries'],
];

const euros = (value: number) => value.toFixed(2);

/** SPEC, Cost and Screens: cost this month, split by purpose, and the monthly limit (screen 04). */
export function AiSpending() {
  const budget = useBudget();
  // Files whose AI work waits for budget (the next step costs more than what is left).
  const paused = useLiveQuery(
    () => db.materials.filter((m) => m.deleted_at === null && m.status === 'waiting_for_budget').count(),
    [],
  );
  const [limit, setLimit] = useState('');
  const [message, setMessage] = useState<{ text: string; problem: boolean } | null>(null);

  useEffect(() => {
    if (budget) setLimit((current) => current || euros(budget.limit_eur));
  }, [budget]);

  if (budget === undefined) return null;

  async function save(event: FormEvent) {
    event.preventDefault();
    const value = parseEuros(limit);
    if (value === null) return setMessage({ text: 'Enter an amount in euros, for example 10 or 12.50.', problem: true });
    await setAiLimit(value);
    setLimit(euros(value));
    setMessage({ text: 'Saved. The new limit applies from now on.', problem: false });
  }

  const spent = budget?.spent_eur ?? 0;
  const max = budget?.limit_eur ?? 0;
  const share = max > 0 ? spent / max : spent > 0 ? 1 : 0;
  const warning = share >= AI_WARNING_SHARE;

  return (
    <SubScreen title="AI spending" back={{ to: '/settings', label: 'Back to settings' }}>
      <h1 className="subpage-title">AI spending</h1>
      {budget === null ? (
        <div className="empty-card">The spending appears here after the first connection to your server.</div>
      ) : (
        <>
          <section className="spending" aria-label="This month">
            <div className="spending-head">
              <span className={warning ? 'spending-total error-text' : 'spending-total'}>€{euros(spent)}</span>
              <span className="section-note">this month</span>
            </div>
            <div
              className="meter"
              role="meter"
              aria-label="Share of the monthly limit used"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(Math.min(share, 1) * 100)}
            >
              <span className={warning ? 'meter-fill meter-warning' : 'meter-fill'} style={{ width: `${Math.min(share, 1) * 100}%` }} />
              <span className="meter-mark" style={{ left: `${AI_WARNING_SHARE * 100}%` }} />
            </div>
            <p className="hint">
              Warning at €{euros(max * AI_WARNING_SHARE)}, stop at €{euros(max)}. Offline study always works.
            </p>
            {share >= 1 ? (
              <p className="error" role="status">
                <AlertIcon />
                The limit is reached. AI work waits until next month or a higher limit.
              </p>
            ) : paused ? (
              <p className="error" role="status">
                <AlertIcon />
                AI work is paused: what is left this month (€{euros(Math.max(max - spent, 0))}) is not enough for the next step. Raise the
                limit or wait until next month.
              </p>
            ) : warning ? (
              <p className="error" role="status">
                <AlertIcon />
                {Math.round(share * 100)}% of this month's limit is used.
              </p>
            ) : null}
          </section>

          <section className="section" aria-labelledby="purposes-title">
            <div className="section-head">
              <h2 id="purposes-title" className="section-title">
                What it was used for
              </h2>
              <span className="section-note">Euro</span>
            </div>
            <ul className="card plain-list">
              {PURPOSES.map(([key, label]) => (
                <li key={key} className="row">
                  <span className="row-main purpose-row">{label}</span>
                  <span className="row-margin row-margin-wide row-margin-muted">{euros(budget.spent_by_purpose[key] ?? 0)}</span>
                </li>
              ))}
            </ul>
          </section>

          <form className="sheet-form" onSubmit={save} noValidate>
            <FieldSheet>
              <FieldRow
                id="limit"
                label="Monthly limit in euros"
                mark={<FieldUnit>€</FieldUnit>}
                invalid={!!message?.problem}
                below={
                  // Always there, so that screen readers hear each new message.
                  <p id="limit-message" className={message?.problem ? 'field-row-error' : 'field-row-hint'} role="status">
                    {message?.problem && <AlertIcon size={18} />}
                    {message?.text ?? ''}
                  </p>
                }
              >
                <input
                  id="limit"
                  className="field-row-input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={limit}
                  aria-invalid={message?.problem ? true : undefined}
                  aria-describedby="limit-message"
                  onChange={(e) => {
                    setLimit(e.target.value);
                    setMessage(null);
                  }}
                />
              </FieldRow>
            </FieldSheet>
            <button type="submit" className="btn btn-secondary">
              Save
            </button>
          </form>
        </>
      )}
    </SubScreen>
  );
}
