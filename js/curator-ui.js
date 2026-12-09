import { getLang, setLang, t, pick } from './i18n.js';

/**
 * Unified Museum HUD, Progressive Loader, Curatorial Plaque, Guided Tour & Deep Zoom Inspector
 */
export class CuratorUI {
  constructor(options) {
    this.galleryType = options.galleryType; // 'grand' | 'sculpture'
    this.exhibits = options.exhibits || [];
    this.qualityManager = options.qualityManager;
    this.audioEngine = options.audioEngine;
    this.navigator = options.navigator;
    this.onEnter = options.onEnter || (() => {});
    this.onMaterialModeToggle = options.onMaterialModeToggle || null;
    this.onSelectExhibit = options.onSelectExhibit || (() => {});

    this.lang = getLang();
    this.activeExhibitIndex = -1;
    this.autoTourTimer = null;
    this.materialMode = 'authentic'; // 'authentic' | 'plaster'

    // Deep zoom transform state
    this.zoomScale = 1;
    this.zoomX = 0;
    this.zoomY = 0;

    this._renderShell();
    this._bindUI();
    this.applyLanguage();
  }

  _renderShell() {
    const isGrand = this.galleryType === 'grand';
    const otherHref = isGrand ? 'sculpture-gallery.html' : 'grand-gallery.html';
    const otherKey = isGrand ? 'switchSculpture' : 'switchGrand';

    document.body.insertAdjacentHTML('beforeend', `
      <!-- Entry Overlay & Progressive Loader -->
      <div id="entry-overlay" class="${isGrand ? 'theme-grand' : 'theme-sculpture'}">
        <div class="entry-eyebrow" data-i18n="brand"></div>
        <h1 class="entry-title" data-i18n="${isGrand ? 'grandTitle' : 'sculptureTitle'}"></h1>
        <p class="entry-subtitle" data-i18n="${isGrand ? 'grandSub' : 'sculptureSub'}"></p>
        <div class="entry-divider"></div>

        <div class="device-tier-pill" id="device-tier-pill"></div>

        <div class="loader-wrap">
          <div class="loader-bar-track"><div class="loader-bar-fill" id="loader-fill"></div></div>
          <div class="loader-meta">
            <span id="loader-status" data-i18n="loadingAssets"></span>
            <span id="loader-pct">0%</span>
          </div>
        </div>

        <div class="entry-actions">
          <button id="enter-btn" class="btn-primary" disabled data-i18n="enterExhibition"></button>
          <a href="index.html" class="btn-ghost" data-i18n="backToLobby"></a>
        </div>

        <div class="entry-hints">
          <span><strong data-i18n="hintMove"></strong> · <span data-i18n="hintMoveDesc"></span></span>
          <span><strong data-i18n="hintLook"></strong> · <span data-i18n="hintLookDesc"></span></span>
          <span><strong data-i18n="hintClick"></strong> · <span data-i18n="hintClickDesc"></span></span>
        </div>
      </div>

      <!-- Top HUD -->
      <div id="hud-top">
        <div class="hud-group">
          <a href="index.html" class="hud-pill">🏛 <span data-i18n="backToLobby"></span></a>
          <a href="${otherHref}" class="hud-pill">⇄ <span data-i18n="${otherKey}"></span></a>
          ${!isGrand ? `<button id="btn-material" class="hud-pill">✦ <span id="material-label"></span></button>` : ''}
        </div>
        <div class="hud-group">
          <button id="btn-fps-lock" class="hud-pill hide-mobile">⊕ <span id="fps-lock-label"></span></button>
          <button id="btn-sound" class="hud-pill">🔊 <span id="sound-label"></span></button>
          <label class="hud-pill">
            <span data-i18n="qualityLabel"></span>:
            <select id="quality-select" aria-label="Quality">
              <option value="auto" data-i18n="qualityAuto"></option>
              <option value="high" data-i18n="qualityHigh"></option>
              <option value="medium" data-i18n="qualityMedium"></option>
              <option value="low" data-i18n="qualityLow"></option>
            </select>
            <span id="fps-readout" class="fps-badge">60 FPS</span>
          </label>
          <button id="btn-lang" class="hud-pill">中 / EN</button>
        </div>
      </div>

      <!-- Crosshair for PointerLock FPS Mode -->
      <div id="crosshair"></div>

      <!-- Bottom Guided Tour Dock -->
      <div id="hud-bottom">
        <div id="hover-label"></div>
        <div class="tour-dock">
          <button id="btn-catalog" class="dock-btn">☰ <span data-i18n="catalog"></span></button>
          <div class="dock-sep"></div>
          <button id="btn-prev" class="dock-btn">‹ <span data-i18n="prevWork"></span></button>
          <button id="btn-autotour" class="dock-btn">▶ <span id="autotour-label"></span></button>
          <button id="btn-next" class="dock-btn"><span data-i18n="nextWork"></span> ›</button>
        </div>
      </div>

      <!-- Curatorial Plaque Drawer -->
      <aside id="plaque-panel" aria-live="polite">
        <div class="plaque-header">
          <div>
            <div class="plaque-wing" id="plaque-wing"></div>
            <h2 class="plaque-title" id="plaque-title"></h2>
          </div>
          <button class="plaque-close" id="plaque-close" aria-label="Close">✕</button>
        </div>
        <dl class="plaque-meta">
          <dt data-i18n="artist"></dt><dd id="plaque-artist"></dd>
          <dt data-i18n="date"></dt><dd id="plaque-date"></dd>
          <dt data-i18n="material"></dt><dd id="plaque-material"></dd>
          <dt data-i18n="dimensions"></dt><dd id="plaque-dimensions"></dd>
          <dt data-i18n="location"></dt><dd id="plaque-location"></dd>
        </dl>
        <p class="plaque-desc" id="plaque-desc"></p>
        <div class="plaque-actions">
          <button id="btn-guide" class="plaque-btn">🎧 <span id="guide-label"></span></button>
          <button id="btn-deepzoom" class="plaque-btn secondary" style="display:none;">🔍 <span data-i18n="deepZoom"></span></button>
        </div>
      </aside>

      <!-- Exhibit Directory Modal -->
      <div id="catalog-modal">
        <div class="catalog-card">
          <div class="plaque-header">
            <h2 class="plaque-title" data-i18n="catalog"></h2>
            <button class="plaque-close" id="catalog-close">✕</button>
          </div>
          <div class="catalog-list" id="catalog-list"></div>
        </div>
      </div>

      <!-- Deep Zoom Painting Inspector -->
      <div id="deepzoom-modal">
        <div class="deepzoom-bar">
          <div class="deepzoom-title" id="deepzoom-title"></div>
          <div class="deepzoom-controls">
            <button class="hud-pill" id="dz-out">−</button>
            <button class="hud-pill" id="dz-reset" data-i18n="resetZoom"></button>
            <button class="hud-pill" id="dz-in">＋</button>
            <button class="hud-pill" id="dz-close">✕ <span data-i18n="close"></span></button>
          </div>
        </div>
        <div class="deepzoom-stage" id="deepzoom-stage">
          <img id="deepzoom-img" alt="" draggable="false" />
          <div class="deepzoom-hint" data-i18n="deepZoomHint"></div>
        </div>
      </div>

      <!-- Mobile Virtual Joystick -->
      <div id="touch-joystick"><div id="touch-knob"></div></div>

      <!-- Toast -->
      <div id="toast"></div>
    `);
  }

  _bindUI() {
    const enterBtn = document.getElementById('enter-btn');
    const overlay = document.getElementById('entry-overlay');

    enterBtn.addEventListener('click', async () => {
      overlay.classList.add('hidden');
      await this.audioEngine.init();
      this.navigator.enable(this.qualityManager.profile.isMobile);
      this.onEnter();
    });

    // Quality dropdown
    const qSelect = document.getElementById('quality-select');
    qSelect.value = this.qualityManager.mode;
    qSelect.addEventListener('change', () => {
      this.qualityManager.setMode(qSelect.value);
    });

    this.qualityManager.onFpsUpdate = (fps, tier) => {
      const el = document.getElementById('fps-readout');
      if (!el) return;
      el.textContent = `${fps} FPS · ${tier.toUpperCase()}`;
      el.className = 'fps-badge' + (fps < 28 ? ' low' : fps < 45 ? ' warn' : '');
    };
    this.qualityManager.onDrsToast = () => {
      this.showToast(t('drsDowngraded', this.lang));
    };

    // FPS PointerLock toggle
    const fpsBtn = document.getElementById('btn-fps-lock');
    fpsBtn.addEventListener('click', () => this.navigator.togglePointerLock());

    // Sound mute toggle
    const soundBtn = document.getElementById('btn-sound');
    soundBtn.addEventListener('click', async () => {
      await this.audioEngine.init();
      const muted = this.audioEngine.toggleMute();
      soundBtn.classList.toggle('active', !muted);
      this._refreshLabels();
    });

    // Material mode toggle (Sculpture Corridor)
    const matBtn = document.getElementById('btn-material');
    if (matBtn && this.onMaterialModeToggle) {
      matBtn.addEventListener('click', () => {
        this.materialMode = this.materialMode === 'authentic' ? 'plaster' : 'authentic';
        matBtn.classList.toggle('active', this.materialMode === 'plaster');
        this.onMaterialModeToggle(this.materialMode);
        this._refreshLabels();
      });
    }

    // Language switch
    document.getElementById('btn-lang').addEventListener('click', () => {
      this.lang = this.lang === 'zh' ? 'en' : 'zh';
      setLang(this.lang);
      this.audioEngine.stopGuide();
      this.applyLanguage();
      if (this.activeExhibitIndex >= 0) {
        this.renderPlaque(this.exhibits[this.activeExhibitIndex]);
      }
    });

    // Plaque close & audio guide & deep zoom
    document.getElementById('plaque-close').addEventListener('click', () => this.closePlaque());
    document.getElementById('btn-guide').addEventListener('click', () => {
      if (this.audioEngine.isSpeaking) {
        this.audioEngine.stopGuide();
      } else if (this.activeExhibitIndex >= 0) {
        const ex = this.exhibits[this.activeExhibitIndex];
        const ok = this.audioEngine.speakGuide(pick(ex.audioScript || ex.description, this.lang), this.lang);
        if (!ok) this.showToast(t('speechUnsupported', this.lang));
      }
    });

    this.audioEngine.onSpeechStateChange = () => this._refreshLabels();

    document.getElementById('btn-deepzoom').addEventListener('click', () => {
      if (this.activeExhibitIndex >= 0) {
        const ex = this.exhibits[this.activeExhibitIndex];
        if (ex.hdImage) this.openDeepZoom(ex);
      }
    });

    // Guided Tour controls
    document.getElementById('btn-prev').addEventListener('click', () => {
      this.stopAutoTour();
      this.goToExhibitIndex((this.activeExhibitIndex <= 0 ? this.exhibits.length : this.activeExhibitIndex) - 1);
    });
    document.getElementById('btn-next').addEventListener('click', () => {
      this.stopAutoTour();
      this.goToExhibitIndex((this.activeExhibitIndex + 1) % this.exhibits.length);
    });
    document.getElementById('btn-autotour').addEventListener('click', () => {
      if (this.autoTourTimer) this.stopAutoTour();
      else this.startAutoTour();
    });

    // Catalog Modal
    const catModal = document.getElementById('catalog-modal');
    document.getElementById('btn-catalog').addEventListener('click', () => {
      this._renderCatalog();
      catModal.classList.add('open');
    });
    document.getElementById('catalog-close').addEventListener('click', () => catModal.classList.remove('open'));
    catModal.addEventListener('click', (e) => {
      if (e.target === catModal) catModal.classList.remove('open');
    });

    // Deep Zoom Inspector controls
    this._bindDeepZoom();
  }

  _bindDeepZoom() {
    const modal = document.getElementById('deepzoom-modal');
    const stage = document.getElementById('deepzoom-stage');
    const img = document.getElementById('deepzoom-img');

    const applyTransform = () => {
      img.style.transform = `translate(${this.zoomX}px, ${this.zoomY}px) scale(${this.zoomScale})`;
    };

    const setScale = (next) => {
      this.zoomScale = Math.max(1, Math.min(5, next));
      if (this.zoomScale === 1) {
        this.zoomX = 0;
        this.zoomY = 0;
      }
      applyTransform();
    };

    document.getElementById('dz-in').addEventListener('click', () => setScale(this.zoomScale * 1.35));
    document.getElementById('dz-out').addEventListener('click', () => setScale(this.zoomScale / 1.35));
    document.getElementById('dz-reset').addEventListener('click', () => setScale(1));
    document.getElementById('dz-close').addEventListener('click', () => modal.classList.remove('open'));

    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      setScale(this.zoomScale * factor);
    }, { passive: false });

    let dragging = false;
    let lx = 0;
    let ly = 0;
    stage.addEventListener('pointerdown', (e) => {
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
      stage.classList.add('panning');
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      this.zoomX += e.clientX - lx;
      this.zoomY += e.clientY - ly;
      lx = e.clientX;
      ly = e.clientY;
      applyTransform();
    });
    window.addEventListener('pointerup', () => {
      dragging = false;
      stage.classList.remove('panning');
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        modal.classList.remove('open');
        document.getElementById('catalog-modal').classList.remove('open');
      }
    });
  }

  openDeepZoom(exhibit) {
    const modal = document.getElementById('deepzoom-modal');
    const img = document.getElementById('deepzoom-img');
    document.getElementById('deepzoom-title').textContent = pick(exhibit.title, this.lang);
    this.zoomScale = 1;
    this.zoomX = 0;
    this.zoomY = 0;
    img.style.transform = 'translate(0px, 0px) scale(1)';
    img.src = exhibit.hdImage;
    modal.classList.add('open');
  }

  applyLanguage() {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n, this.lang);
    });
    const tierName = t('quality' + this.qualityManager.activeTier[0].toUpperCase() + this.qualityManager.activeTier.slice(1), this.lang);
    const pill = document.getElementById('device-tier-pill');
    if (pill) {
      const devIcon = this.qualityManager.profile.isMobile ? '📱' : '🖥';
      pill.textContent = `${devIcon} ${t('tierDetected', this.lang)}${tierName}`;
    }
    this._refreshLabels();
  }

  _refreshLabels() {
    const soundLabel = document.getElementById('sound-label');
    if (soundLabel) soundLabel.textContent = t(this.audioEngine.muted ? 'soundOff' : 'soundOn', this.lang);

    const fpsLabel = document.getElementById('fps-lock-label');
    if (fpsLabel) fpsLabel.textContent = t(this.navigator.isLocked ? 'exitFps' : 'fpsMode', this.lang);

    const tourLabel = document.getElementById('autotour-label');
    if (tourLabel) tourLabel.textContent = t(this.autoTourTimer ? 'stopTour' : 'autoTour', this.lang);

    const guideLabel = document.getElementById('guide-label');
    if (guideLabel) guideLabel.textContent = t(this.audioEngine.isSpeaking ? 'stopGuide' : 'audioGuide', this.lang);

    const matLabel = document.getElementById('material-label');
    if (matLabel) {
      matLabel.textContent = t(this.materialMode === 'authentic' ? 'materialAuthentic' : 'materialPlaster', this.lang);
    }
  }

  setPointerLockState(locked) {
    document.getElementById('crosshair').classList.toggle('active', locked);
    document.getElementById('btn-fps-lock').classList.toggle('active', locked);
    this._refreshLabels();
  }

  setHoverExhibit(exhibit) {
    const label = document.getElementById('hover-label');
    const crosshair = document.getElementById('crosshair');
    if (exhibit) {
      label.textContent = `${pick(exhibit.title, this.lang)} · ${pick(exhibit.artist, this.lang)}`;
      label.classList.add('visible');
      crosshair.classList.add('targeting');
    } else {
      label.classList.remove('visible');
      crosshair.classList.remove('targeting');
    }
  }

  setLoadProgress(ratio, statusText = null) {
    const pct = Math.min(100, Math.round(ratio * 100));
    const fill = document.getElementById('loader-fill');
    const pctEl = document.getElementById('loader-pct');
    const stEl = document.getElementById('loader-status');
    if (fill) fill.style.width = `${pct}%`;
    if (pctEl) pctEl.textContent = `${pct}%`;
    if (stEl && statusText) stEl.textContent = statusText;
  }

  markReady() {
    this.setLoadProgress(1, t('readyToExplore', this.lang));
    const btn = document.getElementById('enter-btn');
    if (btn) btn.disabled = false;
  }

  goToExhibitIndex(idx) {
    if (idx < 0 || idx >= this.exhibits.length) return;
    this.activeExhibitIndex = idx;
    const ex = this.exhibits[idx];
    this.onSelectExhibit(ex);
    this.renderPlaque(ex);
  }

  openExhibit(exhibit) {
    const idx = this.exhibits.findIndex((e) => e.id === exhibit.id);
    if (idx >= 0) this.activeExhibitIndex = idx;
    this.renderPlaque(exhibit);
  }

  renderPlaque(exhibit) {
    document.getElementById('plaque-wing').textContent = pick(exhibit.wing, this.lang);
    document.getElementById('plaque-title').textContent = pick(exhibit.title, this.lang);
    document.getElementById('plaque-artist').textContent = pick(exhibit.artist, this.lang);
    document.getElementById('plaque-date').textContent = pick(exhibit.date, this.lang);
    document.getElementById('plaque-material').textContent = pick(exhibit.medium, this.lang);
    document.getElementById('plaque-dimensions').textContent = pick(exhibit.dimensions, this.lang);
    document.getElementById('plaque-location').textContent = pick(exhibit.location, this.lang);
    document.getElementById('plaque-desc').textContent = pick(exhibit.description, this.lang);

    const dzBtn = document.getElementById('btn-deepzoom');
    dzBtn.style.display = exhibit.hdImage ? 'inline-flex' : 'none';

    document.getElementById('plaque-panel').classList.add('open');
    this._refreshLabels();
  }

  closePlaque() {
    document.getElementById('plaque-panel').classList.remove('open');
    this.audioEngine.stopGuide();
    this.stopAutoTour();
  }

  startAutoTour() {
    this.stopAutoTour();
    const startIdx = this.activeExhibitIndex < 0 ? 0 : (this.activeExhibitIndex + 1) % this.exhibits.length;
    this.goToExhibitIndex(startIdx);
    document.getElementById('btn-autotour').classList.add('active');
    this._refreshLabels();

    const step = () => {
      const next = this.activeExhibitIndex + 1;
      if (next >= this.exhibits.length) {
        this.stopAutoTour();
        this.showToast(t('tourEnded', this.lang));
        return;
      }
      this.goToExhibitIndex(next);
      this.autoTourTimer = setTimeout(step, 8500);
    };
    this.autoTourTimer = setTimeout(step, 8500);
  }

  stopAutoTour() {
    if (this.autoTourTimer) {
      clearTimeout(this.autoTourTimer);
      this.autoTourTimer = null;
    }
    const btn = document.getElementById('btn-autotour');
    if (btn) btn.classList.remove('active');
    this._refreshLabels();
  }

  _renderCatalog() {
    const list = document.getElementById('catalog-list');
    list.innerHTML = '';
    this.exhibits.forEach((ex, idx) => {
      const btn = document.createElement('button');
      btn.className = 'catalog-item';
      btn.innerHTML = `
        <div class="catalog-item-num">No. ${String(idx + 1).padStart(2, '0')}</div>
        <div class="catalog-item-title">${pick(ex.title, this.lang)}</div>
        <div class="catalog-item-sub">${pick(ex.artist, this.lang)} · ${pick(ex.date, this.lang)}</div>
      `;
      btn.addEventListener('click', () => {
        document.getElementById('catalog-modal').classList.remove('open');
        this.stopAutoTour();
        this.goToExhibitIndex(idx);
      });
      list.appendChild(btn);
    });
  }

  showToast(message, duration = 3200) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('visible');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove('visible'), duration);
  }
}
