import { DEFAULT_SAVE } from './config.js';

const KEY = 'longshot_protocol_save_v1';

function deepMerge(base, incoming) {
  if (!incoming || typeof incoming !== 'object') return base;
  const out = Array.isArray(base) ? base.slice() : { ...base };
  for (const k of Object.keys(incoming)) {
    if (incoming[k] && typeof incoming[k] === 'object' && !Array.isArray(incoming[k]) && base[k] && typeof base[k] === 'object') {
      out[k] = deepMerge(base[k], incoming[k]);
    } else out[k] = incoming[k];
  }
  return out;
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    return deepMerge(structuredClone(DEFAULT_SAVE), JSON.parse(raw));
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

export function writeSave(save) {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {}
}

export function resetSave() {
  try { localStorage.removeItem(KEY); } catch {}
  return structuredClone(DEFAULT_SAVE);
}
