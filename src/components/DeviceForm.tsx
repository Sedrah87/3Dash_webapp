import { useState, useEffect } from 'react';
import type { DeviceConfig, DeviceTap, LightPosition, OpeningConfig, PartConfig } from '../types';
import { generateUUID } from '../utils/uuid';
import { deviceIcon, showsValue, tapChoices } from '../utils/devices';
import { FormPanel, AccordionSection } from './FormPanel';
import EntityPicker, { type HAEntityOption } from './EntityPicker';
import DeviceIcon, { DEVICE_ICONS } from './DeviceIcon';
import './DeviceForm.css';

const TAP_LABELS: Record<DeviceTap, string> = {
  details: 'Open details',
  toggle: 'Switch / run',
  vacuum: 'Start or send home',
  room: 'Clean one room',
};

interface Props {
  open: boolean;
  editDevice: DeviceConfig | null;
  position: LightPosition;
  onPositionChange: (pos: LightPosition) => void;
  onSave: (cfg: DeviceConfig) => void;
  onClose: () => void;
  onEnterPlacingMode: () => void;
  onExitPlacingMode: () => void;
  placingMode: boolean;
  haEntities: HAEntityOption[];
  /** Home Assistant areas, in the shape the picker expects. */
  areas: HAEntityOption[];
  /** Door leaves and window sashes in the model, the closest to the position first. */
  leaves: { name: string; distance: number }[];
  /** Show the chosen leaf open or closed in the model. */
  /** Parts of the model, the closest to the position first. */
  parts: { name: string; distance: number }[];
  onOpeningPreview: (opening: OpeningConfig | undefined, open: boolean) => void;
}

export default function DeviceForm({
  open, editDevice, position, onPositionChange, onSave, onClose, onEnterPlacingMode, onExitPlacingMode, placingMode, haEntities, areas, leaves, parts, onOpeningPreview,
}: Props) {
  const [entityId, setEntityId] = useState('');
  const [label, setLabel] = useState('');
  const [icon, setIcon] = useState<string | undefined>();
  const [showValue, setShowValue] = useState<boolean | undefined>();
  const [valueEntityId, setValueEntityId] = useState('');
  const [tap, setTap] = useState<DeviceTap | undefined>();
  const [area, setArea] = useState('');
  const [opening, setOpening] = useState<OpeningConfig | undefined>();
  const [part, setPart] = useState<PartConfig | undefined>();
  const [previewOpen, setPreviewOpen] = useState(true);

  useEffect(() => {
    if (!open) return;
    setEntityId(editDevice?.entityId ?? '');
    setLabel(editDevice?.label ?? '');
    setIcon(editDevice?.icon);
    setShowValue(editDevice?.showValue);
    setValueEntityId(editDevice?.valueEntityId ?? '');
    setTap(editDevice?.tap);
    setArea(editDevice?.area ?? '');
    setOpening(editDevice?.opening);
    setPart(editDevice?.part);
    setPreviewOpen(true);
  }, [open, editDevice]);

  useEffect(() => {
    if (open) onOpeningPreview(opening, previewOpen);
  }, [open, opening, previewOpen, onOpeningPreview]);

  const changeOpening = (change: Partial<OpeningConfig>) => setOpening((o) => (o ? { ...o, ...change } : o));

  const id = entityId.trim();
  const choices = tapChoices(id);
  const currentTap = tap && choices.includes(tap) ? tap : choices[0];
  const automatic = deviceIcon({ entityId: id, showValue, opening, part });

  const handleSave = () => {
    if (!/^[a-z0-9_]+\.[a-z0-9_]+$/.test(id)) { alert('Choose an entity first.'); return; }
    if (currentTap === 'room' && !area.trim()) { alert('Choose the room to clean.'); return; }
    onSave({
      id: editDevice?.id ?? generateUUID(),
      entityId: id,
      label: label.trim() || id,
      position,
      ...(icon ? { icon } : {}),
      ...(showValue !== undefined ? { showValue } : {}),
      ...(valueEntityId.trim() ? { valueEntityId: valueEntityId.trim() } : {}),
      ...(currentTap !== choices[0] ? { tap: currentTap } : {}),
      ...(currentTap === 'room' ? { area: area.trim() } : {}),
      ...(opening ? { opening } : {}),
      ...(part ? { part } : {}),
    });
  };

  const footer = (
    <>
      <button className="btn btn-primary" onClick={placingMode ? onExitPlacingMode : onEnterPlacingMode}>
        {placingMode ? '\u2715 Cancel Placement' : '\u{1F4CD} Click Model to Place'}
      </button>
      <button className="btn btn-success" onClick={handleSave}>&#10003; Save Device</button>
      <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
    </>
  );

  return (
    <FormPanel open={open} title={editDevice ? 'Edit Device' : 'Add Device'} onClose={onClose} footer={footer}>
      <AccordionSection title="Entity" defaultOpen>
        <div className="field-group">
          <label className="field-label">Entity ID</label>
          <EntityPicker
            value={entityId}
            onChange={setEntityId}
            onSelect={(e) => { if (!label.trim() && e.friendly_name) setLabel(e.friendly_name); }}
            placeholder="vacuum.robot"
            entities={haEntities}
            className="field-input"
          />
        </div>
        <div className="field-group">
          <label className="field-label">Label</label>
          <input type="text" className="field-input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Robot kitchen" />
        </div>
      </AccordionSection>

      <AccordionSection title="Tap" defaultOpen>
        <div className="field-group">
          <select className="field-input" aria-label="Tap" value={currentTap} onChange={(e) => setTap(e.target.value as DeviceTap)}>
            {choices.map((c) => <option key={c} value={c}>{TAP_LABELS[c]}</option>)}
          </select>
        </div>
        {currentTap === 'room' && (
          <div className="field-group">
            <label className="field-label">Room (Home Assistant area)</label>
            <EntityPicker value={area} onChange={setArea} placeholder="kitchen" entities={areas} className="field-input" />
          </div>
        )}
        <div className="device-hint">Holding the button always opens the details.</div>
      </AccordionSection>

      <AccordionSection title="Look" defaultOpen>
        <label className="device-check">
          <input type="checkbox" checked={showsValue({ entityId: id, showValue })} onChange={(e) => setShowValue(e.target.checked)} />
          Show state as text
        </label>
        <div className="field-group">
          <label className="field-label">Value from another entity</label>
          <EntityPicker value={valueEntityId} onChange={setValueEntityId} placeholder="sensor.dishwasher_time_remaining" entities={haEntities} className="field-input" />
        </div>
        <div className="device-hint">Shown next to the icon only while it has a value, e.g. the time remaining.</div>
        <div className="device-icons">
          <button type="button" className={icon ? '' : 'active'} title="Automatic" onClick={() => setIcon(undefined)}>
            {automatic && !icon ? <DeviceIcon name={automatic} size={16} /> : 'Auto'}
          </button>
          {DEVICE_ICONS.map((name) => (
            <button key={name} type="button" className={icon === name ? 'active' : ''} title={name} onClick={() => setIcon(name)}>
              <DeviceIcon name={name} size={16} />
            </button>
          ))}
        </div>
      </AccordionSection>

      <AccordionSection title="Door / window" defaultOpen>
        <div className="field-group">
          <label className="field-label">Opens and closes in the model</label>
          <select
            className="field-input"
            aria-label="Door or window"
            value={opening?.leaf ?? ''}
            onChange={(e) => {
              const leaf = e.target.value;
              setOpening((o) => (leaf ? { ...o, leaf } : undefined));
            }}
          >
            <option value="">Nothing</option>
            {opening && !leaves.some((l) => l.name === opening.leaf) && <option value={opening.leaf}>{opening.leaf} (not in the model)</option>}
            {leaves.map((l) => <option key={l.name} value={l.name}>{l.name} ({l.distance.toFixed(1)} m)</option>)}
          </select>
        </div>
        {opening ? (
          <>
            <div className="field-group">
              <label className="field-label">Angle ({opening.angle ?? 90}&deg;)</label>
              <input type="range" className="pos-slider" aria-label="Angle" min={5} max={180} step={1} value={opening.angle ?? 90} onChange={(e) => changeOpening({ angle: Number(e.target.value) })} />
            </div>
            {([
              ['reverse', 'Turn the other way'],
              ['swapHinge', 'Hinges on the other side'],
              ['modelOpen', 'The model shows it open'],
              ['hideButton', 'No button, only the movement'],
            ] as const).map(([key, text]) => (
              <label key={key} className="device-check">
                <input type="checkbox" checked={!!opening[key]} onChange={(e) => changeOpening({ [key]: e.target.checked || undefined })} />
                {text}
              </label>
            ))}
            <button type="button" className="btn btn-ghost" onClick={() => setPreviewOpen((o) => !o)}>
              {previewOpen ? 'Preview: open' : 'Preview: closed'}
            </button>
          </>
        ) : (
          <div className="device-hint">For contact sensors: place the device on the door or window, then choose the closest part. Parts are found by their name: Door Slab, Sash, T&uuml;rblatt or Fensterfl&uuml;gel.</div>
        )}
      </AccordionSection>

      <AccordionSection title="Shows and hides" defaultOpen={false}>
        <div className="field-group">
          <select
            className="field-input"
            aria-label="Part of the model"
            value={part?.name ?? ''}
            onChange={(e) => {
              const name = e.target.value;
              setPart((p) => (name ? { ...p, name } : undefined));
            }}
          >
            <option value="">Nothing</option>
            {part && !parts.some((p) => p.name === part.name) && <option value={part.name}>{part.name}</option>}
            {parts.map((p) => <option key={p.name} value={p.name}>{p.name} ({p.distance.toFixed(1)} m)</option>)}
          </select>
        </div>
        {part ? (
          <>
            <div className="field-group">
              <label className="field-label">Shown while the state is</label>
              <input type="text" className="field-input" value={part.states ?? ''} onChange={(e) => setPart({ ...part, states: e.target.value || undefined })} placeholder="home, on" />
            </div>
            {([['inverted', 'Hidden in these states instead'], ['hideButton', 'No button, only the part']] as const).map(([key, text]) => (
              <label key={key} className="device-check">
                <input type="checkbox" checked={!!part[key]} onChange={(e) => setPart({ ...part, [key]: e.target.checked || undefined })} />
                {text}
              </label>
            ))}
          </>
        ) : (
          <div className="device-hint">For example the car in front of the house, shown while its tracker is home. Place the device on the part, then choose it.</div>
        )}
      </AccordionSection>

      <AccordionSection title="Position" defaultOpen>
        <div className={`placement-hint${open ? ' visible' : ''}`}>
          Click anywhere on the model to place,<br />then fine-tune below.
        </div>
        {([
          { label: 'X', color: '#f87171', axis: 'x' as const, range: [-30, 30] },
          { label: 'Z', color: '#4ade80', axis: 'y' as const, range: [-2, 10] },
          { label: 'Y', color: '#38bdf8', axis: 'z' as const, range: [-30, 30] },
        ]).map(({ label: lbl, color, axis, range }) => {
          const set = (v: string) => onPositionChange({ ...position, [axis]: parseFloat((parseFloat(v) || 0).toFixed(3)) });
          return (
            <div key={axis} className="pos-grid">
              <span className="pos-axis" style={{ color }}>{lbl}</span>
              <input type="range" className="pos-slider" min={range[0]} max={range[1]} step={0.05} value={position[axis]} onChange={(e) => set(e.target.value)} />
              <input type="number" className="pos-num" step={0.05} value={position[axis]} onChange={(e) => set(e.target.value)} />
            </div>
          );
        })}
      </AccordionSection>
    </FormPanel>
  );
}
