import { DEVICE_EVENTS, newId, type ActivityEntry, type DeviceEvent } from '@kazuguru/shared';
import { changeTime, db, deviceId, recordChange, stamps, STAMPED_FIELDS } from './db.ts';

/** L6: entries are kept for 90 days, on the server and on every device. */
export const KEEP_DAYS = 90;

/**
 * Adds an event of this device to the activity log. It waits on the device until it is sent (L3).
 * Only the events in DEVICE_EVENTS exist, so nothing private is ever logged (L5).
 * Call inside a transaction that includes `activity` and `outbox`, or on its own.
 */
export async function logDeviceEvent(event: DeviceEvent, detail: string | null = null): Promise<void> {
  const { now, stamp } = changeTime();
  const rule = DEVICE_EVENTS[event];
  const entry: ActivityEntry = {
    id: newId(),
    user_id: null,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    field_times: stamps(STAMPED_FIELDS.activity, stamp),
    event,
    is_problem: rule.problem,
    device_id: deviceId(),
    device_name: null,
    detail: rule.detail ? detail : null,
    happened_at: now,
  };
  await db.transaction('rw', db.activity, db.outbox, async () => {
    await db.activity.add(entry);
    await recordChange(
      'activity',
      entry.id,
      'create',
      { created_at: now, event, is_problem: entry.is_problem, detail: entry.detail, happened_at: now },
      now,
    );
  });
}

/** The log as shown under Settings, oldest first (L7). */
export async function listActivity(now = Date.now()): Promise<ActivityEntry[]> {
  const since = new Date(now - KEEP_DAYS * 86_400_000).toISOString();
  return db.activity.where('happened_at').aboveOrEqual(since).sortBy('happened_at');
}

/** Removes entries older than 90 days from this device. */
export async function purgeOldActivity(now = Date.now()): Promise<void> {
  const before = new Date(now - KEEP_DAYS * 86_400_000).toISOString();
  await db.activity.where('happened_at').below(before).delete();
}
