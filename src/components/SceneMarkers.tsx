import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { Matrix, Vector3 } from '@babylonjs/core';
import type { SceneContext } from '../babylon/SceneManager';
import { isCandleShape } from '../babylon/Candle';
import { separateParts } from '../babylon/LightMeshFactory';
import { deviceIcon, deviceTap, deviceValue, isActive, isMissing, showsValue } from '../utils/devices';
import type { DeviceConfig, HAState, LightConfig } from '../types';
import DeviceIcon from './DeviceIcon';
import './SceneMarkers.css';

const HOLD_MS = 500;
const PENDING_MS = 5000;

interface Props {
  ctx: SceneContext | null;
  /** Lamps get a button in the compact view only, elsewhere the 3D bulbs do the job. */
  lights?: LightConfig[];
  devices: DeviceConfig[];
  states: Record<string, HAState>;
  /** The camera can move: place the markers on every frame. */
  follow?: boolean;
  /** Editor: every marker can be clicked, states do not matter. */
  onEdit?: (device: DeviceConfig) => void;
  onToggleLight?: (entityId: string) => Promise<unknown>;
  onRunDevice?: (device: DeviceConfig) => Promise<unknown>;
  onDetails?: (entityId: string, label: string) => void;
}

interface Marker { key: string; entityId: string; label: string; point: Vector3; icon?: string; device?: DeviceConfig }

const toVector = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);

/** Buttons for lamps and devices at their projected position in the model. */
export default function SceneMarkers({ ctx, lights, devices, states, follow, onEdit, onToggleLight, onRunDevice, onDetails }: Props) {
  const [pending, setPending] = useState<Record<string, string | undefined>>({});
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const root = useRef<HTMLDivElement>(null);

  const markers = useMemo<Marker[]>(() => [
    ...(lights ?? []).flatMap((light) => {
      const spots = light.parts?.length ? separateParts(light.parts) : [];
      const points = spots.length > 1 ? spots : [toVector(light.position)];
      return points.map((point, i) => ({ key: `${light.entityId}_${i}`, entityId: light.entityId, label: light.label, point, icon: isCandleShape(light.shape) ? 'Flame' : 'Lightbulb' }));
    }),
    ...devices.map((device) => ({ key: device.id, entityId: device.entityId, label: device.label, point: toVector(device.position), device })),
  ], [lights, devices]);

  useEffect(() => {
    if (!ctx) return;
    const { engine, scene, camera } = ctx;
    const place = () => {
      const w = engine.getRenderWidth();
      const h = engine.getRenderHeight();
      const view = camera.getViewMatrix(true).multiply(camera.getProjectionMatrix(true));
      const viewport = camera.viewport.toGlobal(w, h);
      markers.forEach(({ point }, i) => {
        const el = root.current?.children[i] as HTMLElement | undefined;
        if (!el) return;
        const s = Vector3.Project(point, Matrix.IdentityReadOnly, view, viewport);
        el.style.left = `${(s.x / w) * 100}%`;
        el.style.top = `${(s.y / h) * 100}%`;
        // Behind the camera
        el.style.visibility = s.z < 0 || s.z > 1 ? 'hidden' : 'visible';
      });
    };
    place();
    if (follow) {
      const frame = scene.onAfterRenderObservable.add(place);
      return () => { scene.onAfterRenderObservable.remove(frame); };
    }
    // The camera is refitted in a resize observer registered earlier
    const resize = engine.onResizeObservable.add(() => scene.onAfterRenderObservable.addOnce(place));
    return () => { engine.onResizeObservable.remove(resize); };
  }, [ctx, markers, follow]);

  const release = () => {
    if (hold.current) clearTimeout(hold.current);
    hold.current = null;
  };
  useEffect(() => release, []);

  const press = ({ entityId, label }: Marker) => {
    release();
    held.current = false;
    if (onEdit) return;
    hold.current = setTimeout(() => { held.current = true; onDetails?.(entityId, label); }, HOLD_MS);
  };

  const click = ({ key, entityId, label, device }: Marker) => {
    release();
    if (held.current) { held.current = false; return; }
    if (device && onEdit) { onEdit(device); return; }
    const state = states[entityId];
    if (device && (deviceTap(device) === 'details' || isMissing(state))) { onDetails?.(entityId, label); return; }
    const clear = () => setPending((p) => ({ ...p, [key]: undefined }));
    setPending((p) => ({ ...p, [key]: state?.state ?? '' }));
    setTimeout(clear, PENDING_MS);
    (device ? onRunDevice?.(device) : onToggleLight?.(entityId))?.catch(clear);
  };

  return (
    <div className="scene-markers" ref={root}>
      {markers.map((marker) => {
        const { key, entityId, label, device } = marker;
        const state = states[entityId];
        const on = device ? isActive(state) : state?.state === 'on';
        const missing = !onEdit && isMissing(state);
        const rgb = !device || entityId.startsWith('light.') ? state?.attributes?.rgb_color as number[] | undefined : undefined;
        const waiting = pending[key] !== undefined && pending[key] === state?.state;
        const icon = device ? deviceIcon(device) : marker.icon ?? 'Lightbulb';
        const value = !device ? null
          : onEdit ? (showsValue(device) || device.valueEntityId ? label : null)
          : deviceValue(device, states);
        const classes = ['scene-marker', device && 'device', value !== null && 'value', on && 'on', missing && 'missing',
          waiting && 'waiting', state?.state === 'error' && 'error'].filter(Boolean).join(' ');
        return (
          <button
            key={key}
            type="button"
            className={classes}
            style={(on && rgb ? { '--lamp': `rgb(${rgb.join(',')})` } : undefined) as CSSProperties | undefined}
            title={label}
            aria-label={value !== null ? `${label}: ${value}` : label}
            aria-pressed={on}
            disabled={missing && !device}
            onPointerDown={(e) => { if (e.button === 0) press(marker); }}
            onPointerUp={release}
            onPointerLeave={release}
            onPointerCancel={release}
            onContextMenu={(e: MouseEvent) => e.preventDefault()}
            onClick={() => click(marker)}
          >
            {icon && <DeviceIcon name={icon} size={value !== null ? 12 : 15} />}
            {value !== null && <span>{value}</span>}
          </button>
        );
      })}
    </div>
  );
}
