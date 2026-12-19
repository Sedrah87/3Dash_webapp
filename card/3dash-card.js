/**
 * 3Dash Shared card: shows the app inside a dashboard.
 *
 * type: custom:threedash-card
 * slug: abcd1234_3dash_shared   # optional, found through the sidebar entry
 * height: 600px                 # optional, default: full height
 * view: compact                 # optional, plan from above for a small card
 * textures: false               # optional, compact view in sketch style
 * aspect_ratio: 1.05            # optional, compact view without height, default 1
 * navigation_path: /my/view     # optional, compact view: button that opens this page
 * background: grass             # optional, compact view: transparent (default), grass, card, or any CSS background
 */
const COOKIE_PATH = '/api/hassio_ingress/';
const CHECK_MS = 60000;

/** A seamless lawn, drawn once instead of shipping a picture. */
let grassTile;
function grass() {
  if (grassTile) return grassTile;
  const size = 320;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  g.fillStyle = '#5c8440';
  g.fillRect(0, 0, size, size);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.lineCap = 'round';
  for (let i = 0; i < 9000; i++) {
    const x = rnd() * size, y = rnd() * size, dx = (rnd() - 0.5) * 5, dy = -3 - rnd() * 5;
    g.strokeStyle = `hsla(${88 + rnd() * 26}, ${32 + rnd() * 20}%, ${24 + rnd() * 26}%, 0.55)`;
    g.lineWidth = 0.6 + rnd() * 0.8;
    // Blades over an edge continue on the opposite side
    for (const ox of [0, size, -size]) for (const oy of [0, size, -size]) {
      if (x + ox < -8 || x + ox > size + 8 || y + oy < -10 || y + oy > size + 10) continue;
      g.beginPath();
      g.moveTo(x + ox, y + oy);
      g.lineTo(x + ox + dx, y + oy + dy);
      g.stroke();
    }
  }
  return (grassTile = `url(${canvas.toDataURL('image/png')})`);
}

class ThreeDashCard extends HTMLElement {
  setConfig(config) {
    const reload = this._frame && ['view', 'textures', 'slug', 'navigation_path'].some((k) => this._config[k] !== config[k]);
    this._config = config;
    if (reload) {
      this.disconnectedCallback();
      this.connectedCallback();
    } else if (this._frame) {
      this._setSize(this._frame);
      this._setBackground();
    }
  }

  set hass(hass) {
    this._hass = hass;
    const night = hass.states?.['sun.sun']?.state === 'below_horizon';
    if (night !== this._night) {
      this._night = night;
      this._setBackground();
    }
    this._start();
  }

  connectedCallback() {
    this._onMessage ??= (e) => this._message(e);
    window.addEventListener('message', this._onMessage);
    this._start();
  }

  disconnectedCallback() {
    window.removeEventListener('message', this._onMessage);
    clearInterval(this._timer);
    clearTimeout(this._retry);
    this._started = false;
    this._frame = undefined;
    this._card = undefined;
  }

  getCardSize() { return 12; }
  getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 6 }; }
  static getStubConfig() { return {}; }

  get _compact() { return this._config?.view === 'compact'; }

  _setSize(frame) {
    const { height, aspect_ratio: ratio } = this._config;
    frame.style.height = height ?? (this._compact ? 'auto' : 'calc(100vh - var(--header-height, 56px))');
    frame.style.aspectRatio = this._compact && !height ? String(ratio ?? 1) : '';
  }

  /** What shows around the plan in the compact view. */
  _setBackground() {
    const card = this._card;
    if (!card) return;
    const background = this._config.background ?? 'transparent';
    const bare = background === 'transparent';
    card.style.background = background === 'card' ? '' : background === 'grass'
      ? `${this._night ? 'linear-gradient(rgba(4,12,28,.55),rgba(4,12,28,.55)),' : ''}${grass()}`
      : background;
    card.style.border = card.style.boxShadow = card.style.backdropFilter = bare ? 'none' : '';
  }

  /** The app asks for Home Assistant's dialog of a lamp or device. */
  _message(e) {
    if (!this._frame || e.source !== this._frame.contentWindow || e.origin !== location.origin) return;
    if (e.data?.type !== '3dash-more-info' || typeof e.data.entityId !== 'string') return;
    this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: e.data.entityId }, bubbles: true, composed: true }));
  }

  _openButton(path) {
    const button = document.createElement('ha-icon-button');
    button.label = '3D';
    button.title = '3D';
    button.style.cssText = 'position:absolute;top:4px;right:4px;color:var(--secondary-text-color)';
    const icon = document.createElement('ha-icon');
    icon.setAttribute('icon', 'mdi:arrow-expand');
    icon.style.display = 'flex';
    button.append(icon);
    button.addEventListener('click', () => {
      history.pushState(null, '', path);
      window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
    });
    return button;
  }

  _slug() {
    if (this._config.slug) return this._config.slug;
    const panels = Object.values(this._hass.panels ?? {});
    const hit = panels.flatMap((p) => [p.config?.ingress, p.config?.addon, p.url_path])
      .find((v) => typeof v === 'string' && v.endsWith('_3dash_shared'));
    if (!hit) throw new Error('App not found. Enable "Show in sidebar" for 3Dash Shared or set "slug" in this card.');
    return hit;
  }

  _api(endpoint, method = 'get', data = undefined) {
    return this._hass.callWS({ type: 'supervisor/api', endpoint, method, ...(data ? { data } : {}) });
  }

  async _newSession() {
    const { session } = await this._api('/ingress/session', 'post');
    this._session = session;
    document.cookie = `ingress_session=${session};path=${COOKIE_PATH};SameSite=Strict${location.protocol === 'https:' ? ';Secure' : ''}`;
  }

  async _start() {
    if (this._started || !this._hass || !this._config || !this.isConnected) return;
    this._started = true;
    try {
      const info = await this._api(`/addons/${this._slug()}/info`);
      if (!info.ingress_url) throw new Error('3Dash Shared has no ingress address. Is it installed?');
      if (info.state !== 'started') throw new Error('3Dash Shared is not running.');
      await this._newSession();
      if (!this.isConnected) return;
      const frame = document.createElement('iframe');
      const query = this._compact ? `?view=compact&textures=${this._config.textures === false ? 0 : 1}` : '?card=1';
      frame.src = info.ingress_url + query;
      frame.title = '3Dash';
      frame.allow = 'fullscreen';
      // Has to match the app's own scheme: otherwise browsers put an opaque white page behind it in dark mode
      frame.style.cssText = 'display:block;width:100%;border:0;color-scheme:light;background:transparent';
      this._setSize(frame);
      this._frame = frame;
      if (this._compact) {
        const card = document.createElement('ha-card');
        card.style.cssText = 'display:block;position:relative;overflow:hidden';
        card.append(frame);
        const path = this._config.navigation_path;
        if (typeof path === 'string' && path.startsWith('/')) card.append(this._openButton(path));
        this._card = card;
        this._setBackground();
        this.replaceChildren(card);
      } else this.replaceChildren(frame);
      clearInterval(this._timer);
      this._timer = setInterval(() => this._keepAlive(), CHECK_MS);
    } catch (e) {
      const box = document.createElement('ha-alert');
      box.setAttribute('alert-type', 'error');
      box.textContent = `3Dash: ${e?.message ?? e}`;
      this.replaceChildren(box);
      this._retry = setTimeout(() => { this._started = false; this._start(); }, 15000);
    }
  }

  async _keepAlive() {
    try {
      await this._api('/ingress/validate_session', 'post', { session: this._session });
    } catch {
      try { await this._newSession(); } catch { /* Home Assistant offline: next round */ }
    }
  }
}

if (!customElements.get('threedash-card')) customElements.define('threedash-card', ThreeDashCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: 'threedash-card', name: '3Dash Shared', description: 'Your home in 3D' });
