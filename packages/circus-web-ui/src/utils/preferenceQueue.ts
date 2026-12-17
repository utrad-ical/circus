import type { UserPreferences } from '@utrad-ical/circus-api-schema';

export type PreferenceKey = keyof UserPreferences;
export type PreferenceChange = <K extends PreferenceKey>(
  key: K,
  value: UserPreferences[K]
) => void;

/** Serialize writes. An older response must never replace a newer edit. */
export const createPreferenceQueue = (
  save: (
    key: PreferenceKey,
    value: UserPreferences[PreferenceKey]
  ) => Promise<boolean>,
  changed: (
    pending: UserPreferences,
    key: PreferenceKey,
    saved: boolean
  ) => void
) => {
  let pending: UserPreferences = {};
  let running: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waiting = new Set<PreferenceKey>();

  const drain = async () => {
    // Set iteration includes keys queued while awaiting an earlier save.
    for (const key of waiting) {
      waiting.delete(key);
      const ok = await save(key, pending[key]);
      if (waiting.has(key)) continue;
      pending = { ...pending };
      delete pending[key];
      changed(pending, key, ok);
    }
    running = undefined;
  };

  const flush = () => {
    clearTimeout(timer);
    if (waiting.size && !running) running = drain();
    return running;
  };

  const change: PreferenceChange = (key, value) => {
    pending = { ...pending, [key]: value };
    waiting.add(key);
    changed(pending, key, false);
    if (key === 'initailAlphaForNewLabels' && !running) {
      clearTimeout(timer);
      timer = setTimeout(flush, 300);
    } else {
      void flush();
    }
  };

  return { change, flush };
};
