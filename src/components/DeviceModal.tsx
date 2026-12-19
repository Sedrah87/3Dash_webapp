import { formatState, isActive, isMissing, tapChoices } from '../utils/devices';
import type { HAState } from '../types';
import './SidePanel/cards/IndicatorModal.css';

interface Props {
  entityId: string | null;
  label: string;
  state: HAState | undefined;
  onClose: () => void;
  onCall: (service: string) => void;
}

/** State and main actions of a device. Inside a dashboard card, Home Assistant's own dialog is used instead. */
export default function DeviceModal({ entityId, label, state, onClose, onCall }: Props) {
  if (!entityId) return null;
  const vacuum = entityId.startsWith('vacuum.');
  const choices = tapChoices(entityId);
  return (
    <div className="modal-backdrop visible" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="indicator-modal" role="dialog" aria-label={label}>
        <div className="im-header">
          <div className="im-title">
            <div>
              <div className="im-name">{label}</div>
              <div className="im-value-inline">{isMissing(state) ? 'unavailable' : formatState(state)}</div>
            </div>
          </div>
          <button className="modal-close-btn" onClick={onClose}>&#10005;</button>
        </div>
        {!isMissing(state) && (vacuum || choices.includes('toggle')) && (
          <div className="im-body" style={{ flexDirection: 'row', gap: 8 }}>
            {vacuum ? (
              <>
                <button className="btn btn-primary" onClick={() => onCall('start')}>Start</button>
                <button className="btn btn-ghost" onClick={() => onCall('pause')}>Pause</button>
                <button className="btn btn-ghost" onClick={() => onCall('return_to_base')}>Dock</button>
              </>
            ) : (
              <button className="btn btn-primary" onClick={() => onCall('tap')}>
                {/^(script|scene|button|input_button)\./.test(entityId) ? 'Run' : isActive(state) ? 'Turn off' : 'Turn on'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
