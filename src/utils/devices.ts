import type { HALike } from '../services/haWebSocket';
import type { DeviceConfig, DeviceTap, HAState } from '../types';

const domainOf = (entityId: string) => entityId.split('.')[0];

const ICONS: Record<string, string> = {
  vacuum: 'RobotVacuum', switch: 'Plug', light: 'Lightbulb', fan: 'Fan', climate: 'Thermometer',
  media_player: 'Tv', cover: 'Blinds', lock: 'Lock', camera: 'Camera', script: 'Play', scene: 'Sparkles',
  lawn_mower: 'Bot', automation: 'Bot', person: 'User', device_tracker: 'MapPin',
};

/** Domains a tap can switch, and the service it calls. */
const SWITCH_SERVICE: Record<string, string> = {
  switch: 'toggle', light: 'toggle', fan: 'toggle', input_boolean: 'toggle', humidifier: 'toggle',
  media_player: 'toggle', cover: 'toggle', automation: 'toggle', climate: 'toggle',
  script: 'turn_on', scene: 'turn_on', button: 'press', input_button: 'press',
};
/** These react to a tap right away; the others only when chosen in the editor. */
const SWITCH_BY_DEFAULT = new Set(['switch', 'light', 'fan', 'input_boolean', 'humidifier', 'script', 'scene', 'button', 'input_button']);

const ACTIVE = new Set(['on', 'cleaning', 'returning', 'mowing', 'playing', 'open', 'opening', 'unlocked', 'heat', 'cool', 'heat_cool', 'dry', 'fan_only']);

/** What a tap may do for this entity; the first entry is the default. */
export function tapChoices(entityId: string): DeviceTap[] {
  const domain = domainOf(entityId);
  if (domain === 'vacuum') return ['details', 'vacuum', 'room'];
  if (!SWITCH_SERVICE[domain]) return ['details'];
  return SWITCH_BY_DEFAULT.has(domain) ? ['toggle', 'details'] : ['details', 'toggle'];
}

export function deviceTap(device: DeviceConfig): DeviceTap {
  const choices = tapChoices(device.entityId);
  return device.tap && choices.includes(device.tap) ? device.tap : choices[0];
}

export const showsValue = (device: Pick<DeviceConfig, 'entityId' | 'showValue'>) =>
  device.showValue ?? ['sensor', 'number', 'input_number'].includes(domainOf(device.entityId));

const OUTDOOR_CAR = /^(auto|car)\b/i;

/** Icon name, or undefined for a plain value. */
export function deviceIcon(device: Pick<DeviceConfig, 'entityId' | 'icon' | 'showValue' | 'opening' | 'part'>): string | undefined {
  return device.icon ?? (device.opening ? 'DoorOpen' : undefined) ?? (device.part && OUTDOOR_CAR.test(device.part.name) ? 'Car' : undefined) ?? ICONS[domainOf(device.entityId)] ?? (showsValue(device) ? undefined : 'CircleDot');
}

const NO_VALUE = new Set(['unknown', 'unavailable', 'none', '']);

/** True if the entity is known and its state is a real value. */
export function hasValue(state: HAState | undefined): boolean {
  return !!state && !NO_VALUE.has(String(state.state ?? '').trim().toLowerCase());
}

/** The value shown next to the icon, or null for the icon alone. */
export function deviceValue(device: DeviceConfig, states: Record<string, HAState>): string | null {
  const extra = device.valueEntityId ? states[device.valueEntityId] : undefined;
  if (extra && hasValue(extra)) return formatState(extra);
  return showsValue(device) ? formatState(states[device.entityId]) : null;
}

export const isMissing = (state: HAState | undefined) => !state || state.state === 'unavailable';
export const isActive = (state: HAState | undefined) => !!state && ACTIVE.has(state.state);

export function formatState(state: HAState | undefined): string {
  if (!state || state.state === 'unavailable' || state.state === 'unknown') return '–';
  const unit = state.attributes?.unit_of_measurement as string | undefined;
  const n = state.state.trim() === '' ? NaN : Number(state.state);
  if (!Number.isFinite(n)) return state.state.replace(/_/g, ' ');
  // 95 min reads better as 1:35 h
  if (unit === 'min' && n >= 60) return `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, '0')} h`;
  const text = n.toLocaleString(undefined, { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 1 });
  return unit ? `${text} ${unit}` : text;
}

/** Run the action behind a tap. `details` is up to the caller. */
export async function runDevice(ha: HALike | null, device: DeviceConfig, state: HAState | undefined): Promise<void> {
  if (!ha) return;
  const id = device.entityId;
  const domain = domainOf(id);
  switch (deviceTap(device)) {
    case 'toggle': return ha.callService(domain, SWITCH_SERVICE[domain], id);
    case 'vacuum': return ha.callService('vacuum', state?.state === 'cleaning' ? 'return_to_base' : 'start', id);
    case 'room':
      if (device.area) return ha.callService('vacuum', 'clean_area', id, { cleaning_area_id: [device.area] });
  }
}
