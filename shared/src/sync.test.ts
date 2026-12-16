import { describe, expect, it } from 'vitest';
import { WRITABLE_FIELDS } from './schemas.ts';
import { mergeFields, mergeRecords, stamp } from './sync.ts';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

describe('stamps', () => {
  it('order by time, then by device id', () => {
    expect(stamp('2026-12-16T10:00:00.000Z', A) < stamp('2026-12-16T10:00:00.001Z', A)).toBe(true);
    expect(stamp('2026-12-16T10:00:00.000Z', A) < stamp('2026-12-16T10:00:00.000Z', B)).toBe(true);
  });
});

describe('sync rule 5: the newest change wins, field by field', () => {
  const base = {
    id: 'c1',
    name: 'Networks',
    archived: false,
    field_times: { name: stamp('2026-12-16T10:00:00.000Z', A), archived: stamp('2026-12-16T10:00:00.000Z', A) },
  };

  it('takes a newer change of a field', () => {
    const { record, changed } = mergeFields(base, { name: 'Netze' }, stamp('2026-12-16T11:00:00.000Z', B));
    expect(changed).toBe(true);
    expect(record.name).toBe('Netze');
    expect(record.field_times.name).toBe(stamp('2026-12-16T11:00:00.000Z', B));
    expect(record.archived).toBe(false);
  });

  it('ignores an older change of a field, even if it arrives later', () => {
    const newer = mergeFields(base, { name: 'Newest' }, stamp('2026-12-16T12:00:00.000Z', B)).record;
    const { record, changed } = mergeFields(newer, { name: 'Offline edit' }, stamp('2026-12-16T11:00:00.000Z', A));
    expect(changed).toBe(false);
    expect(record.name).toBe('Newest');
  });

  it('keeps different fields changed on two devices', () => {
    const one = mergeFields(base, { name: 'Netze' }, stamp('2026-12-16T11:00:00.000Z', A)).record;
    const two = mergeFields(one, { archived: true }, stamp('2026-12-16T10:30:00.000Z', B)).record;
    expect(two).toMatchObject({ name: 'Netze', archived: true });
  });

  it('has no effect when the same change arrives twice (rule 6)', () => {
    const change = stamp('2026-12-16T11:00:00.000Z', B);
    const once = mergeFields(base, { name: 'Netze' }, change).record;
    const twice = mergeFields(once, { name: 'Netze' }, change);
    expect(twice.changed).toBe(false);
    expect(twice.record).toEqual(once);
  });

  it('merges whole records the same way on a device', () => {
    const local = mergeFields(base, { archived: true }, stamp('2026-12-16T12:00:00.000Z', A)).record;
    const server = mergeFields(base, { name: 'Netze', archived: false }, stamp('2026-12-16T11:00:00.000Z', B)).record;
    const { record } = mergeRecords(local, server);
    expect(record).toMatchObject({ name: 'Netze', archived: true });
  });
});

describe('what a device may change', () => {
  it('accepts the fields of a course', () => {
    const ok = WRITABLE_FIELDS.courses.safeParse({ name: 'Ethics', exam_date: '2027-02-02', archived: false, language: 'de' });
    expect(ok.success).toBe(true);
  });

  it('refuses fields set only by the server, and invalid values', () => {
    expect(WRITABLE_FIELDS.courses.safeParse({ user_id: A }).success).toBe(false);
    expect(WRITABLE_FIELDS.courses.safeParse({ name: '' }).success).toBe(false);
    expect(WRITABLE_FIELDS.courses.safeParse({ exam_date: '2027-02-30' }).success).toBe(false);
    expect(WRITABLE_FIELDS.topics.safeParse({ position: 'first' }).success).toBe(false);
  });

  it('accepts only known activity events, so nothing private reaches the log (L5)', () => {
    expect(WRITABLE_FIELDS.activity.safeParse({ event: 'course deleted', detail: 'Ethics' }).success).toBe(true);
    expect(WRITABLE_FIELDS.activity.safeParse({ event: 'question asked', detail: 'What is…' }).success).toBe(false);
  });
});
