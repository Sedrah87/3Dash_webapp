import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { Lightbulb } from 'lucide-react';
import { Matrix, Vector3 } from '@babylonjs/core';
import type { SceneContext } from '../babylon/SceneManager';
import { separateParts } from '../babylon/LightMeshFactory';
import { openMoreInfo } from '../services/compactMode';
import type { HAState, LightConfig } from '../types';
import './CompactMarkers.css';

const HOLD_MS = 500;
const PENDING_MS = 5000;

interface Props {
  ctx: SceneContext | null;
  lights: LightConfig[];
  states: Record<string, HAState>;
  onToggle: (entityId: string) => Promise<unknown>;
}

interface Marker { key: string; light: LightConfig; x: number; y: number }

/** Lamp buttons at the projected lamp positions: easier to hit than small 3D bulbs. */
export default function CompactMarkers({ ctx, lights, states, onToggle }: Props) {
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [pending, setPending] = useState<Record<string, string | undefined>>({});
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);

  useEffect(() => {
    if (!ctx) return;
    const { engine, scene, camera } = ctx;
    const place = () => {
      const w = engine.getRenderWidth();
      const h = engine.getRenderHeight();
      const view = camera.getViewMatrix(true).multiply(camera.getProjectionMatrix(true));
      const viewport = camera.viewport.toGlobal(w, h);
      setMarkers(lights.flatMap((light) => {
        const spots = light.parts?.length ? separateParts(light.parts) : [];
        const points = spots.length > 1
          ? spots
          : [new Vector3(light.position.x, light.position.y, light.position.z)];
        return points.map((p, i) => {
          const s = Vector3.Project(p, Matrix.IdentityReadOnly, view, viewport);
          return { key: `${light.entityId}_${i}`, light, x: (s.x / w) * 100, y: (s.y / h) * 100 };
        });
      }));
    };
    place();
    // The camera is refitted in a resize observer registered earlier
    const observer = engine.onResizeObservable.add(() => scene.onAfterRenderObservable.addOnce(place));
    return () => { engine.onResizeObservable.remove(observer); };
  }, [ctx, lights]);

  const release = () => {
    if (hold.current) clearTimeout(hold.current);
    hold.current = null;
  };
  useEffect(() => release, []);

  const press = (entityId: string) => {
    release();
    held.current = false;
    hold.current = setTimeout(() => { held.current = true; openMoreInfo(entityId); }, HOLD_MS);
  };

  const click = (entityId: string) => {
    release();
    if (held.current) { held.current = false; return; }
    const before = states[entityId]?.state ?? '';
    const clear = () => setPending((p) => ({ ...p, [entityId]: undefined }));
    setPending((p) => ({ ...p, [entityId]: before }));
    setTimeout(clear, PENDING_MS);
    onToggle(entityId).catch(clear);
  };

  return (
    <div className="compact-markers">
      {markers.map(({ key, light, x, y }) => {
        const id = light.entityId;
        const state = states[id];
        const on = state?.state === 'on';
        const missing = !state || state.state === 'unavailable';
        const rgb = state?.attributes?.rgb_color as number[] | undefined;
        const style = {
          left: `${x}%`, top: `${y}%`, ...(on && rgb ? { '--lamp': `rgb(${rgb.join(',')})` } : {}),
        } as CSSProperties;
        const waiting = pending[id] !== undefined && pending[id] === state?.state;
        return (
          <button
            key={key}
            type="button"
            className={`compact-marker${on ? ' on' : ''}${missing ? ' missing' : ''}${waiting ? ' waiting' : ''}`}
            style={style}
            title={light.label}
            aria-label={light.label}
            aria-pressed={on}
            disabled={missing}
            onPointerDown={(e) => { if (e.button === 0) press(id); }}
            onPointerUp={release}
            onPointerLeave={release}
            onPointerCancel={release}
            onContextMenu={(e: MouseEvent) => e.preventDefault()}
            onClick={() => click(id)}
          >
            <Lightbulb size={15} />
          </button>
        );
      })}
    </div>
  );
}
