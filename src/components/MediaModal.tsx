import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, ListMusic, Music, Pause, Play, Repeat, Repeat1, Search, Shuffle, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import type { HALike } from '../services/haWebSocket';
import { SERVER_MODE } from '../services/serverApi';
import { isMissing } from '../utils/devices';
import type { HAState } from '../types';
import './SidePanel/cards/IndicatorModal.css';
import './MediaModal.css';

interface Props {
  entityId: string;
  label: string;
  state: HAState | undefined;
  ha: HALike | null;
  onClose: () => void;
}

/** What a player can do, from Home Assistant's MediaPlayerEntityFeature. */
const CAN = {
  pause: 1, seek: 2, volume: 4, mute: 8, previous: 16, next: 32, turnOn: 128, turnOff: 256,
  stop: 4096, play: 16384, shuffle: 32768, browse: 131072, repeat: 262144, search: 4194304,
};

interface MediaItem {
  title: string;
  media_class: string;
  media_content_type: string;
  media_content_id: string;
  can_play: boolean;
  can_expand: boolean;
  thumbnail?: string | null;
  children?: MediaItem[];
}

/** A page of the music list: the start page, an opened entry, or the results of a search. */
type Page = { title: string; item?: MediaItem; query?: string };

const START: Page = { title: 'Music' };
const MAX_ROWS = 300;
/** A slider keeps the chosen value this long, until the player has reported it. */
const HOLD_MS = 2000;

/** Pictures come from Home Assistant, which has the same origin in the app, or from a music service. */
function pictureUrl(...candidates: unknown[]): string | null {
  for (const url of candidates) {
    if (typeof url !== 'string') continue;
    if (/^https?:\/\//.test(url) || (SERVER_MODE && /^\/(?!\/)/.test(url))) return url;
  }
  return null;
}

function Picture({ url, className, size }: { url: string | null; className: string; size: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <div className={className}>
      {url && failed !== url ? <img src={url} alt="" loading="lazy" onError={() => setFailed(url)} /> : <Music size={size} aria-hidden />}
    </div>
  );
}

const time = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const mmss = `${String(Math.floor(t / 60) % 60).padStart(h ? 2 : 1, '0')}:${String(t % 60).padStart(2, '0')}`;
  return h ? `${h}:${mmss}` : mmss;
};

function Slider({ label, value, max, step, text, onCommit }: {
  label: string; value: number; max: number; step: number; text: (v: number) => string; onCommit: (v: number) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clear, []);
  const shown = Math.min(draft ?? value, max);
  return (
    <input
      type="range"
      className="modal-slider media-slider"
      aria-label={label}
      aria-valuetext={text(shown)}
      min={0}
      max={max}
      step={step}
      value={shown}
      style={{ '--fill': `${max ? (shown / max) * 100 : 0}%` } as CSSProperties}
      onChange={(e) => {
        const v = Number(e.target.value);
        setDraft(v);
        clear();
        timers.current = [setTimeout(() => onCommit(v), 200), setTimeout(() => setDraft(null), 200 + HOLD_MS)];
      }}
    />
  );
}

/** Choose music: what the player offers, e.g. the library of Music Assistant. */
function MusicList({ entityId, ha, canSearch, onPlay, onBack }: {
  entityId: string; ha: HALike | null; canSearch: boolean; onPlay: (item: MediaItem) => void; onBack: () => void;
}) {
  const [pages, setPages] = useState<Page[]>([START]);
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const page = pages[pages.length - 1];

  useEffect(() => {
    let current = true;
    setItems(null);
    setFailed(false);
    const request = page.query
      ? ha?.request({ type: 'media_player/search_media', entity_id: entityId, search_query: page.query })
      : ha?.request({
        type: 'media_player/browse_media', entity_id: entityId,
        ...(page.item ? { media_content_type: page.item.media_content_type, media_content_id: page.item.media_content_id } : {}),
      });
    if (!request) { setFailed(true); return; }
    request.then((r) => {
      if (!current) return;
      const found = (page.query ? (r as { result?: MediaItem[] }).result : (r as MediaItem).children) ?? [];
      // Home Assistant adds its cameras and pictures to every player
      setItems(found.filter((i) => !i.media_content_id.startsWith('media-source://') || i.media_content_id.startsWith('media-source://radio_browser')));
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [entityId, ha, page]);

  const open = (item: MediaItem) => setPages([...pages, { title: item.title, item }]);
  const back = () => (pages.length > 1 ? setPages(pages.slice(0, -1)) : onBack());

  return (
    <div className="media-list">
      <div className="media-list-head">
        <button className="media-btn" aria-label="Back" onClick={back}><ChevronLeft size={18} /></button>
        <span>{page.title}</span>
      </div>
      {canSearch && (
        <form
          className="media-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            const q = query.trim();
            if (q) setPages([START, { title: `“${q}”`, query: q }]);
          }}
        >
          <input type="search" aria-label="Search music" placeholder="Search music" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button className="media-btn" aria-label="Search"><Search size={16} /></button>
        </form>
      )}
      <div className="media-rows">
        {failed && <div className="media-note" role="alert">Could not load the list.</div>}
        {!failed && !items && <div className="media-note" role="status">Loading…</div>}
        {items?.length === 0 && <div className="media-note">Nothing found.</div>}
        {items?.slice(0, MAX_ROWS).map((item, i) => (
          <div className="media-row" key={`${item.media_content_id}_${i}`}>
            <button className="media-row-main" onClick={() => (item.can_expand ? open(item) : onPlay(item))} disabled={!item.can_expand && !item.can_play}>
              {(page.item || page.query) && <Picture url={pictureUrl(item.thumbnail)} className="media-thumb" size={14} />}
              <span className="media-row-title">{item.title}</span>
              {page.query && <span className="media-kind">{item.media_class === 'music' ? 'radio' : item.media_class}</span>}
              {item.can_expand && !item.can_play && <ChevronRight size={14} aria-hidden />}
            </button>
            {item.can_expand && item.can_play && (
              <button className="media-btn" aria-label={`Play ${item.title}`} onClick={() => onPlay(item)}><Play size={16} /></button>
            )}
          </div>
        ))}
        {items && items.length > MAX_ROWS && <div className="media-note">Only the first {MAX_ROWS} are shown.</div>}
      </div>
    </div>
  );
}

/** Controls of a media player: title, playback, volume, and choosing music. */
export default function MediaModal({ entityId, label, state, ha, onClose }: Props) {
  const [listOpen, setListOpen] = useState(false);
  const [error, setError] = useState(false);
  const [, tick] = useState(0);
  const playing = state?.state === 'playing';

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [playing]);

  const a = (state?.attributes ?? {}) as Record<string, unknown>;
  const text = (key: string) => (typeof a[key] === 'string' ? a[key] as string : '');
  const num = (key: string) => (typeof a[key] === 'number' ? a[key] as number : null);
  const can = (feature: number) => ((num('supported_features') ?? 0) & feature) !== 0;

  const call = (service: string, data?: Record<string, unknown>) => {
    setError(false);
    if (!ha) { setError(true); return; }
    ha.callService('media_player', service, entityId, data).catch(() => setError(true));
  };

  const missing = isMissing(state);
  const off = state?.state === 'off' || state?.state === 'standby';
  const title = text('media_title');
  const duration = num('media_duration');
  const since = playing ? (Date.now() - Date.parse(text('media_position_updated_at'))) / 1000 : 0;
  const position = Math.min((num('media_position') ?? 0) + (Number.isFinite(since) ? Math.max(0, since) : 0), duration ?? Infinity);
  const volume = num('volume_level');
  const muted = a.is_volume_muted === true;
  const repeat = text('repeat') || 'off';

  return (
    <div className="modal-backdrop visible" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="indicator-modal media-modal" role="dialog" aria-label={label}>
        <div className="im-header">
          <div>
            <div className="im-name">{label}</div>
            <div className="im-value-inline">{missing ? 'unavailable' : state!.state}</div>
          </div>
          <button className="modal-close-btn" aria-label="Close" onClick={onClose}>&#10005;</button>
        </div>
        {!missing && listOpen && (
          <MusicList
            entityId={entityId}
            ha={ha}
            canSearch={can(CAN.search)}
            onBack={() => setListOpen(false)}
            onPlay={(item) => {
              call('play_media', { media_content_id: item.media_content_id, media_content_type: item.media_content_type });
              setListOpen(false);
            }}
          />
        )}
        {!missing && !listOpen && (
          <div className="im-body">
            {!off && (
              <div className="media-now">
                <Picture url={pictureUrl(a.entity_picture_local, a.entity_picture)} className="media-cover" size={28} />
                <div className="media-text">
                  <div className="media-title">{title || 'Nothing playing'}</div>
                  <div className="media-artist">{text('media_artist')}</div>
                  {text('media_album_name') !== title && <div className="media-artist">{text('media_album_name')}</div>}
                </div>
              </div>
            )}
            {!off && duration ? (
              <div className="media-line">
                <span>{time(position)}</span>
                {can(CAN.seek)
                  ? <Slider label="Position" value={position} max={duration} step={1} text={time} onCommit={(v) => call('media_seek', { seek_position: v })} />
                  : <progress value={position} max={duration} />}
                <span>{time(duration)}</span>
              </div>
            ) : null}
            {!off && (
              <div className="media-buttons">
                {can(CAN.shuffle) && (
                  <button className="media-btn" aria-label="Shuffle" aria-pressed={a.shuffle === true} onClick={() => call('shuffle_set', { shuffle: a.shuffle !== true })}><Shuffle size={16} /></button>
                )}
                {can(CAN.previous) && <button className="media-btn" aria-label="Previous" onClick={() => call('media_previous_track')}><SkipBack size={20} /></button>}
                {can(CAN.play | CAN.pause) && (
                  <button className="media-btn media-play" aria-label={playing ? 'Pause' : 'Play'} onClick={() => call(!playing ? 'media_play' : can(CAN.pause) ? 'media_pause' : 'media_stop')}>
                    {playing ? <Pause size={22} /> : <Play size={22} />}
                  </button>
                )}
                {can(CAN.next) && <button className="media-btn" aria-label="Next" onClick={() => call('media_next_track')}><SkipForward size={20} /></button>}
                {can(CAN.repeat) && (
                  <button
                    className="media-btn"
                    aria-label={`Repeat: ${repeat}`}
                    aria-pressed={repeat !== 'off'}
                    onClick={() => call('repeat_set', { repeat: repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off' })}
                  >
                    {repeat === 'one' ? <Repeat1 size={16} /> : <Repeat size={16} />}
                  </button>
                )}
              </div>
            )}
            {!off && can(CAN.volume) && volume !== null && (
              <div className="media-line">
                <button className="media-btn" aria-label="Mute" aria-pressed={muted} disabled={!can(CAN.mute)} onClick={() => call('volume_mute', { is_volume_muted: !muted })}>
                  {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                </button>
                <Slider label="Volume" value={Math.round(volume * 100)} max={100} step={1} text={(v) => `${v} %`} onCommit={(v) => call('volume_set', { volume_level: v / 100 })} />
                <span>{Math.round(volume * 100)} %</span>
              </div>
            )}
            {can(CAN.browse) && (
              <button className="btn btn-ghost media-choose" onClick={() => setListOpen(true)}><ListMusic size={16} aria-hidden /> Choose music</button>
            )}
            {off && can(CAN.turnOn) && <button className="btn btn-primary" onClick={() => call('turn_on')}>Turn on</button>}
            {!off && can(CAN.turnOff) && <button className="btn btn-ghost" onClick={() => call('turn_off')}>Turn off</button>}
            {error && <div className="media-note" role="alert">The player did not accept that.</div>}
          </div>
        )}
      </div>
    </div>
  );
}
