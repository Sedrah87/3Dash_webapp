/**
 * 3Dash Shared card: shows the app inside a dashboard.
 *
 * type: custom:threedash-card
 * slug: abcd1234_3dash_shared   # optional, found through the sidebar entry
 * height: 600px                 # optional, default: full height
 */
const COOKIE_PATH = '/api/hassio_ingress/';
const CHECK_MS = 60000;

class ThreeDashCard extends HTMLElement {
  setConfig(config) {
    this._config = config;
    if (this._frame) this._frame.style.height = this._height();
  }

  set hass(hass) {
    this._hass = hass;
    this._start();
  }

  connectedCallback() { this._start(); }

  disconnectedCallback() {
    clearInterval(this._timer);
    clearTimeout(this._retry);
    this._started = false;
    this._frame = undefined;
  }

  getCardSize() { return 12; }
  getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 6 }; }
  static getStubConfig() { return {}; }

  _height() { return this._config?.height ?? 'calc(100vh - var(--header-height, 56px))'; }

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
      frame.src = info.ingress_url;
      frame.title = '3Dash';
      frame.allow = 'fullscreen';
      frame.style.cssText = `display:block;width:100%;border:0;height:${this._height()}`;
      this._frame = frame;
      this.replaceChildren(frame);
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
