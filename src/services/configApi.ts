// Modified for 3Dash Shared, see CHANGES.md
import JSZip from 'jszip';
import type { AppConfig, DisplayConfig, LightConfig, LightGroup, DeviceConfig, ShadowWallConfig, SidePanelConfig, TubeConfig } from '../types';
import { saveModel as dbSaveModel, getModel as dbGetModel, deleteModel as dbDeleteModel } from './storageApi';
import { getSettings, setAllSettings, type AppSettings } from './settingsStore';
import {
  SERVER_MODE, deleteServerConfig, getServerConfig, patchServerConfig, replaceServerConfig,
} from './serverApi';
import { isSimulationActive } from '../contexts/SimulationModeContext';

const CONFIG_KEY = 'config';

const DEFAULT_CONFIG: AppConfig = {
  location: { latitude: 43.6077, longitude: 3.8766 },
  lights: [],
  onboarding: { completed: false },
};

/** Returns true if a config has been saved to localStorage. */
export function hasConfig(): boolean {
  if (SERVER_MODE) return getServerConfig() !== null;
  return localStorage.getItem(CONFIG_KEY) !== null;
}

/**
 * In-memory config override used by simulation mode.
 */
let simulationConfigOverride: AppConfig | null = null;

/** Set (or clear) the in-memory simulation config. */
export function setSimulationConfigOverride(c: AppConfig | null): void {
  simulationConfigOverride = c ? structuredClone(c) : null;
}

/** Read config from localStorage (or from the simulation override). */
export function getConfig(): AppConfig {
  if (simulationConfigOverride) return structuredClone(simulationConfigOverride);

  if (SERVER_MODE) return getServerConfig() ?? { ...DEFAULT_CONFIG };

  const raw = localStorage.getItem(CONFIG_KEY);
  if (!raw) return { ...DEFAULT_CONFIG };
  try {
    return JSON.parse(raw) as AppConfig;
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

/** Merge partial updates into the stored config and persist. In server mode the promise settles once saved. */
export function updateConfig(data: {
  lights?: LightConfig[];
  lightGroups?: LightGroup[];
  displays?: DisplayConfig[];
  shadowWalls?: ShadowWallConfig[];
  devices?: DeviceConfig[];
  location?: { latitude: number; longitude: number; northOffset?: number };
  sidePanel?: SidePanelConfig;
  tubes?: TubeConfig[];
  onboarding?: { completed: boolean };
}): void | Promise<void> {
  if (isSimulationActive()) {
    // Update in-memory override so the UI reacts, but never persist
    if (simulationConfigOverride) {
      Object.assign(simulationConfigOverride, data);
    }
    return;
  }
  const current = getConfig();
  if (SERVER_MODE) return patchServerConfig(current, data);
  const merged = { ...current, ...data };
  localStorage.setItem(CONFIG_KEY, JSON.stringify(merged));
}

/** Store a GLB model file (IndexedDB, or the server in server mode). */
export async function uploadModel(file: File): Promise<void> {
  await dbSaveModel(file);
}

/** Swap the model and keep everything else. A broken file never replaces the current model. */
export async function replaceModel(file: File): Promise<void> {
  const head = file.size >= 12 ? new DataView(await file.slice(0, 12).arrayBuffer()) : null;
  if (head?.getUint32(0, true) !== 0x46546c67 || head.getUint32(8, true) !== file.size) {
    throw new Error('Not a complete .glb file');
  }
  await dbSaveModel(file);
}

/** Get the GLB model blob. */
export async function getModelBlob(): Promise<Blob | null> {
  return dbGetModel();
}

/** Remove config and model (in server mode for every device). */
export async function resetConfig(): Promise<void> {
  if (SERVER_MODE) await deleteServerConfig();
  else localStorage.removeItem(CONFIG_KEY);
  await dbDeleteModel();
}

/** Export config + settings + model as a downloadable ZIP. */
export async function exportBackup(): Promise<void> {
  const zip = new JSZip();

  // Config
  const config = getConfig();
  zip.file('config.json', JSON.stringify(config, null, 2));

  // Settings (includes HA settings, theme, camera controls, etc.)
  const settings = getSettings();
  if (SERVER_MODE) settings.connection.haSettings = { url: '', port: 8123, token: '' };
  zip.file('settings.json', JSON.stringify(settings, null, 2));

  // Model from IndexedDB
  const modelBlob = await dbGetModel();
  if (modelBlob) {
    zip.file('apartment.glb', modelBlob);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `appart3d-backup-${new Date().toISOString().slice(0, 10)}.zip`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Import a ZIP backup. Preserves existing HA token. Returns whether a model was included. */
export async function importBackup(file: File): Promise<{ ok: boolean; hasModel: boolean; hasSettings: boolean }> {
  const zip = await JSZip.loadAsync(file);

  // Config
  const configFile = zip.file('config.json');
  if (!configFile) throw new Error('No config.json found in backup');
  const configJson = await configFile.async('string');
  const importedConfig = JSON.parse(configJson) as AppConfig;

  if (SERVER_MODE) {
    // Model first: a config without its model would send every device to onboarding
    const model = zip.file('apartment.glb');
    if (model) await dbSaveModel(await model.async('blob'));
    await replaceServerConfig(importedConfig);
  } else {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(importedConfig));
  }

  // Settings (if present in backup)
  let hasSettings = false;
  const settingsFile = zip.file('settings.json');
  if (settingsFile) {
    hasSettings = true;
    const settingsJson = await settingsFile.async('string');
    const importedSettings = JSON.parse(settingsJson) as AppSettings;
    // Preserve existing HA token (the export strips it for security)
    const currentSettings = getSettings();
    if (!importedSettings.connection?.haSettings?.token && currentSettings.connection.haSettings.token) {
      importedSettings.connection = {
        ...importedSettings.connection,
        haSettings: {
          ...importedSettings.connection.haSettings,
          token: currentSettings.connection.haSettings.token,
        },
      };
    }
    // The server holds the connection; never keep a token from the backup
    if (SERVER_MODE) importedSettings.connection = { mode: 'live', haSettings: { url: '', port: 8123, token: '' } };
    setAllSettings(importedSettings);
  }

  // Model
  const modelFile = zip.file('apartment.glb');
  let hasModel = false;
  if (modelFile) {
    if (!SERVER_MODE) await dbSaveModel(await modelFile.async('blob'));
    hasModel = true;
  }

  return { ok: true, hasModel, hasSettings };
}
