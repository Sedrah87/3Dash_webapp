/**
 * Shared storage on the add-on server (`--mode addon` builds only).
 *
 * The app reads its config synchronously, so the server copy is loaded once
 * before the first render and kept in memory; changes are written through.
 */
import type { AppConfig } from '../types';

export const SERVER_MODE = import.meta.env.MODE === 'addon';

/** Under ingress the app shares its origin with Home Assistant: keep keys apart. */
export const storageKey = (key: string): string => (SERVER_MODE ? `3dash_shared.${key}` : key);

const POLL_MS = 30_000;

let config: AppConfig | null = null;
let revision = '';
let dirty: Partial<AppConfig> = {};
let writing: Promise<void> | null = null;
let busy = 0;

const apiUrl = (route: string): string => new URL(`api/${route}`, document.baseURI).href;

export function serverWsUrl(): string {
  return apiUrl('ws').replace(/^http/, 'ws');
}

async function api(route: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(apiUrl(route), init);
  if (!res.ok) throw new Error(`Server error ${res.status}`);
  return res;
}

/** Remember our own write, unless another device changed something in between. */
async function write(route: string, init: RequestInit): Promise<void> {
  busy++;
  try {
    const r = await (await api(route, init)).json() as { previous: string; revision: string };
    if (r.previous === revision) revision = r.revision;
  } finally {
    busy--;
  }
}

const json = (method: string, body: unknown): RequestInit => ({
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

export async function loadServerConfig(): Promise<void> {
  const r = await (await api('config')).json() as { config: AppConfig | null; revision: string };
  config = r.config;
  revision = r.revision;
}

export const getServerConfig = (): AppConfig | null => (config ? structuredClone(config) : null);

async function flush(): Promise<void> {
  while (Object.keys(dirty).length > 0) {
    const part = dirty;
    dirty = {};
    try {
      await write('config', json('PATCH', part));
    } catch (e) {
      dirty = { ...part, ...dirty }; // sent again with the next change
      throw e;
    }
  }
}

/** Only the changed sections are sent, so devices editing different parts don't collide. */
export function patchServerConfig(base: AppConfig, data: Partial<AppConfig>): Promise<void> {
  // First write ever: include the defaults, so the stored config is complete
  const part = config ? data : { ...base, ...data };
  config = structuredClone({ ...base, ...data });
  dirty = { ...dirty, ...structuredClone(part) };
  writing ??= flush().finally(() => { writing = null; });
  writing.then(() => showSaveError(false), () => showSaveError(true));
  return writing;
}

export async function replaceServerConfig(next: AppConfig): Promise<void> {
  await write('config', json('PUT', next));
  config = structuredClone(next);
  dirty = {};
}

export async function deleteServerConfig(): Promise<void> {
  await write('config', { method: 'DELETE' });
  config = null;
  dirty = {};
}

// POST, because Home Assistant's ingress limits every other method to 16 MB
export const saveServerModel = (blob: Blob): Promise<void> => write('model', { method: 'POST', body: blob });
export const deleteServerModel = (): Promise<void> => write('model', { method: 'DELETE' });

export async function getServerModel(): Promise<Blob | null> {
  const res = await fetch(apiUrl('model'));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Server error ${res.status}`);
  return res.blob();
}

function showSaveError(show: boolean): void {
  const id = 'server-save-error';
  document.getElementById(id)?.remove();
  if (!show) return;
  const el = document.createElement('div');
  el.id = id;
  el.setAttribute('role', 'alert');
  el.textContent = 'Not saved: the 3Dash server cannot be reached. The change is sent again with your next one.';
  el.style.cssText = 'position:fixed;z-index:99999;left:50%;bottom:24px;transform:translateX(-50%);max-width:90vw;'
    + 'padding:10px 16px;border-radius:8px;background:#b3261e;color:#fff;font:13px sans-serif';
  document.body.appendChild(el);
}

/** Reload the dashboard when another device has changed the config or model. */
export function watchServerChanges(): void {
  const check = async () => {
    const onDashboard = ['', '#', '#/'].includes(window.location.hash);
    if (document.visibilityState !== 'visible' || !onDashboard || busy || writing) return;
    try {
      const known = revision;
      const r = await (await api('revision')).json() as { revision: string };
      if (r.revision !== known && known === revision && !busy && !writing) window.location.reload();
    } catch { /* offline: try again next time */ }
  };
  setInterval(check, POLL_MS);
  document.addEventListener('visibilitychange', check);
}
