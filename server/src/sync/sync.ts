import {
  CHANGEABLE_LATER,
  DEVICE_EVENTS,
  mergeFields,
  PULL_LIMIT,
  REQUIRED_ON_CREATE,
  stamp,
  type DeviceEvent,
  type FieldTimes,
  type PullResponse,
  type PulledRecord,
  type PushResponse,
  type SyncedTable,
} from '@kazuguru/shared';
import { WRITABLE_FIELDS, type PushRequest } from '@kazuguru/shared/schemas';
import type { Db, Tx } from '../db/db.ts';

export interface Session {
  userId: string;
  login: string;
  deviceId: string;
  deviceName: string;
}

/** A device clock may run ahead; such times count as "now", so they cannot win every later change. */
const MAX_AHEAD_MS = 60_000;

function clampTime(changedAt: string, now: number): string {
  return Date.parse(changedAt) > now + MAX_AHEAD_MS ? new Date(now).toISOString() : changedAt;
}

const COLUMNS: Record<SyncedTable, string[]> = {
  courses: ['id', 'user_id', 'name', 'language', 'exam_date', 'icon', 'color', 'archived', 'created_at', 'updated_at', 'deleted_at', 'field_times', 'seq'],
  topics: ['id', 'user_id', 'course_id', 'name', 'position', 'created_at', 'updated_at', 'deleted_at', 'field_times', 'seq'],
  activity: [
    'id', 'user_id', 'event', 'is_problem', 'device_id', 'device_name', 'detail', 'happened_at',
    'created_at', 'updated_at', 'deleted_at', 'field_times', 'seq',
  ],
  materials: [
    'id', 'user_id', 'course_id', 'name', 'kind', 'topic_ids', 'size', 'mime', 'status', 'step', 'progress_done',
    'progress_total', 'page_count', 'error', 'estimate_eur', 'approved_at', 'retry_at',
    'created_at', 'updated_at', 'deleted_at', 'field_times', 'seq',
  ],
  pages: [
    'id', 'user_id', 'material_id', 'course_id', 'page_number', 'text', 'has_image', 'read_by_ai', 'topic_ids',
    'created_at', 'updated_at', 'deleted_at', 'field_times', 'seq',
  ],
  ai_budgets: [
    'id', 'user_id', 'month', 'limit_eur', 'spent_eur', 'spent_by_purpose', 'created_at', 'updated_at', 'deleted_at',
    'field_times', 'seq',
  ],
  messages: [
    'id', 'user_id', 'course_id', 'conversation_id', 'role', 'text', 'material_ids', 'page_id', 'reply_to', 'outcome',
    'sources', 'saved', 'created_at', 'updated_at', 'deleted_at', 'field_times', 'seq',
  ],
  exercise_sets: [
    'id', 'user_id', 'course_id', 'kind', 'title', 'duration_minutes', 'total_points', 'topic_ids', 'material_ids', 'types', 'difficulty', 'count', 'from_message_id', 'from_summary_id', 'stop_at',
    'retry_at', 'status', 'files_read', 'written', 'checked', 'ready', 'error', 'created_at', 'updated_at', 'deleted_at',
    'field_times', 'seq',
  ],
  exercises: [
    'id', 'user_id', 'course_id', 'set_id', 'topic_id', 'type', 'difficulty', 'prompt', 'options', 'solution', 'rubric', 'points',
    'source_page_ids', 'status', 'created_at', 'updated_at', 'deleted_at', 'field_times', 'seq',
  ],
  attempts: [
    'id', 'user_id', 'exercise_id', 'course_id', 'exam_run_id', 'answer', 'has_photo', 'self_score', 'ai_score', 'override_score',
    'feedback', 'grading_status', 'max_points', 'created_at', 'updated_at', 'deleted_at', 'field_times', 'seq',
  ],
  exams: [
    'id', 'user_id', 'course_id', 'set_id', 'title', 'duration_minutes', 'total_points', 'exercise_ids', 'created_at', 'updated_at',
    'deleted_at', 'field_times', 'seq',
  ],
  exam_runs: [
    'id', 'user_id', 'exam_id', 'course_id', 'started_at', 'draft_answers', 'handed_in_at', 'created_at', 'updated_at', 'deleted_at',
    'field_times', 'seq',
  ],
  // plan, page_ids and next_index stay on the server.
  summaries: [
    'id', 'user_id', 'course_id', 'conversation_id', 'reply_to', 'title', 'material_ids', 'status', 'pages_total', 'pages_read',
    'reading_from', 'reading_to', 'missing_pages', 'sections', 'sources', 'saved', 'error', 'stop_at', 'retry_at',
    'created_at', 'updated_at', 'deleted_at', 'field_times', 'seq',
  ],
};

/** jsonb columns a device writes as lists; the database driver would send a list as an array type. */
const JSON_LISTS: Partial<Record<SyncedTable, string[]>> = { exercises: ['rubric', 'options'] };

/** A change that was stored, for what has to follow it (for example processing a new file). */
export interface AppliedChange {
  table: SyncedTable;
  id: string;
  op: 'create' | 'update';
  /** The fields that took the new value, with that value. */
  values: Record<string, unknown>;
}

type Row = Record<string, unknown> & { id: string; user_id: string | null; field_times: FieldTimes; updated_at: string };

/**
 * Stores the changes of one device (sync rules 4–6). Each change is confirmed once stored, or once
 * it is clear that it can never be stored; either way it may then leave the device's outbox.
 */
export async function applyPush(
  tx: Tx,
  session: Session,
  request: PushRequest,
): Promise<PushResponse & { applied: AppliedChange[] }> {
  const applied: AppliedChange[] = [];
  const confirmed: string[] = [];
  const rejected: PushResponse['rejected'] = [];
  const now = Date.now();

  for (const entry of request.entries) {
    const parsed = WRITABLE_FIELDS[entry.table].safeParse(entry.fields);
    if (!parsed.success) {
      rejected.push({ change_id: entry.change_id, reason: 'invalid fields' });
      continue;
    }
    const fields: Record<string, unknown> = { ...parsed.data };
    const changedAt = clampTime(entry.changed_at, now);
    const changeStamp = stamp(changedAt, session.deviceId);
    const table = entry.table;

    const existing = await tx.query<Row>(`select ${COLUMNS[table].join(', ')} from ${table} where id = $1 for update`, [
      entry.record_id,
    ]);
    const row = existing.rows[0];

    if (!row) {
      if (entry.op !== 'create') {
        // An update of a record the server never received; nothing can be done with it.
        confirmed.push(entry.change_id);
        continue;
      }
      const missing = REQUIRED_ON_CREATE[table].filter((f) => !(f in fields));
      if (missing.length > 0) {
        rejected.push({ change_id: entry.change_id, reason: `missing ${missing.join(', ')}` });
        continue;
      }
      const values: Record<string, unknown> = { ...fields, deleted_at: fields.deleted_at ?? null };
      if (table === 'activity') {
        const rule = DEVICE_EVENTS[fields.event as DeviceEvent];
        values.is_problem = rule.problem;
        if (!rule.detail) values.detail = null;
        values.device_id = session.deviceId;
        values.device_name = session.deviceName;
      }
      const fieldTimes = Object.fromEntries(Object.keys(fields).map((f) => [f, changeStamp]));
      const columns = ['id', 'user_id', 'updated_at', 'field_times', ...Object.keys(values)];
      const json = JSON_LISTS[table] ?? [];
      const params = [
        entry.record_id,
        session.userId,
        changedAt,
        fieldTimes,
        ...Object.entries(values).map(([k, v]) => (json.includes(k) && v !== null ? JSON.stringify(v) : v)),
      ];
      await tx.query(
        `insert into ${table} (${columns.join(', ')}) values (${columns.map((_, i) => `$${i + 1}`).join(', ')})`,
        params,
      );
      applied.push({ table, id: entry.record_id, op: 'create', values });
      confirmed.push(entry.change_id);
      continue;
    }

    if (row.user_id !== session.userId) {
      rejected.push({ change_id: entry.change_id, reason: 'not found' });
      continue;
    }
    if (table === 'activity') {
      // Log entries are only ever added.
      confirmed.push(entry.change_id);
      continue;
    }
    if (table === 'ai_budgets') {
      // A new monthly limit is an instruction to the server, which keeps the limit (SPEC, Cost).
      // It is always applied; the server then writes the record itself (see materials/hooks.ts).
      applied.push({ table, id: row.id, op: 'update', values: fields });
      confirmed.push(entry.change_id);
      continue;
    }
    const changeable = CHANGEABLE_LATER[table];
    if (changeable) {
      for (const field of Object.keys(fields)) if (!changeable.includes(field)) delete fields[field];
    }
    const merged = mergeFields(row, fields, changeStamp);
    if (merged.changed) {
      const changedFields = Object.keys(fields).filter((f) => merged.record.field_times[f] === changeStamp);
      const sets = changedFields.map((f, i) => `${f} = $${i + 2}`);
      const updatedAt = changedAt > row.updated_at ? changedAt : row.updated_at;
      await tx.query(
        `update ${table} set ${[...sets, `field_times = $${changedFields.length + 2}`, `updated_at = $${changedFields.length + 3}`, `seq = nextval('change_seq')`].join(', ')} where id = $1`,
        [row.id, ...changedFields.map((f) => merged.record[f]), merged.record.field_times, updatedAt],
      );
      applied.push({
        table,
        id: row.id,
        op: 'update',
        values: Object.fromEntries(changedFields.map((f) => [f, merged.record[f]])),
      });
    }
    confirmed.push(entry.change_id);
  }
  return { confirmed, rejected, applied };
}

/** Everything of this account that changed after `after`, oldest change first (sync rule 3). */
export async function pullChanges(db: Db, userId: string, after: number, limit = PULL_LIMIT): Promise<PullResponse> {
  const queries = (Object.keys(COLUMNS) as SyncedTable[]).map(async (table) => {
    const owner = table === 'activity' ? '(user_id = $1 or user_id is null)' : 'user_id = $1';
    const r = await db.query<Row & { seq: number }>(
      `select ${COLUMNS[table].join(', ')} from ${table} where ${owner} and seq > $2 order by seq limit $3`,
      [userId, after, limit + 1],
    );
    return r.rows.map((row) => ({ table, row }));
  });
  const all = (await Promise.all(queries)).flat().sort((a, b) => a.row.seq - b.row.seq);
  const page = all.slice(0, limit);
  const records: PulledRecord[] = page.map(({ table, row }) => {
    const { seq: _seq, ...record } = row;
    return { table, record };
  });
  const last = page.at(-1);
  return { records, cursor: String(last ? last.row.seq : after), more: all.length > limit };
}
