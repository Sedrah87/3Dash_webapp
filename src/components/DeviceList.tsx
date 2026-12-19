import type { DeviceConfig } from '../types';
import { deviceIcon } from '../utils/devices';
import DeviceIcon from './DeviceIcon';

interface Props {
  devices: DeviceConfig[];
  selectedIdx: number | null;
  onSelect: (idx: number) => void;
  onDelete: (idx: number) => void;
  onDuplicate: (idx: number) => void;
}

export default function DeviceList({ devices, selectedIdx, onSelect, onDelete, onDuplicate }: Props) {
  if (devices.length === 0) {
    return (
      <div className="list-empty">
        No devices configured.<br />
        Click <strong>Add Device</strong> to place a vacuum, switch, sensor or any other entity.
      </div>
    );
  }
  return (
    <>
      {devices.map((d, i) => (
        <div key={d.id} className={`light-item${selectedIdx === i ? ' selected' : ''}`} onClick={() => onSelect(i)}>
          <div className="light-item-icon"><DeviceIcon name={deviceIcon(d) ?? 'Gauge'} /></div>
          <div className="light-item-info">
            <div className="light-item-name">{d.label || d.entityId}</div>
            <div className="light-item-meta">{d.entityId}</div>
          </div>
          <button className="light-item-dup" title="Duplicate" onClick={(e) => { e.stopPropagation(); onDuplicate(i); }}>&#x29C9;</button>
          <button className="light-item-del" title="Delete" onClick={(e) => { e.stopPropagation(); onDelete(i); }}>&times;</button>
        </div>
      ))}
    </>
  );
}
