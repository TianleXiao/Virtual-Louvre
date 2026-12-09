import * as THREE from 'three';

const STORAGE_KEY = 'virtual-louvre-quality-mode';

export const QUALITY_PRESETS = {
  high: {
    id: 'high',
    maxDpr: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    shadowType: THREE.PCFSoftShadowMap,
    anisotropy: 8,
    enableAccentSpots: true,
    enableDust: true,
    dustCount: 160,
    modelLod: 'high',
    paintingLod: 'hd',
    progressiveUpgrade: true,
    iblIntensity: 0.72,
  },
  medium: {
    id: 'medium',
    maxDpr: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    shadowType: THREE.PCFSoftShadowMap,
    anisotropy: 4,
    enableAccentSpots: true,
    enableDust: true,
    dustCount: 70,
    modelLod: 'proximity',
    paintingLod: 'hd',
    progressiveUpgrade: true,
    iblIntensity: 0.65,
  },
  low: {
    id: 'low',
    maxDpr: 1.0,
    shadows: false,
    shadowMapSize: 512,
    shadowType: THREE.BasicShadowMap,
    anisotropy: 1,
    enableAccentSpots: false,
    enableDust: false,
    dustCount: 0,
    modelLod: 'low',
    paintingLod: 'sd',
    progressiveUpgrade: false,
    iblIntensity: 0.55,
  },
};

export function detectHardwareProfile(renderer) {
  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1024);
  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || (isMobile ? 4 : 8);

  let gpuName = 'Unknown GPU';
  let isSoftwareRenderer = false;
  let isHighEndGpu = false;
  let isLowEndGpu = false;

  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      gpuName = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || gpuName;
    }
    const lower = gpuName.toLowerCase();
    if (/swiftshader|llvmpipe|software|basic render/i.test(lower)) {
      isSoftwareRenderer = true;
    } else if (/rtx|gtx|radeon rx|apple m[1-9]|apple gpu|arc|quadro/i.test(lower)) {
      isHighEndGpu = true;
    } else if (/mali-4|mali-t|adreno 3|adreno 4|adreno 5|intel hd 4|intel hd 5|powervr/i.test(lower)) {
      isLowEndGpu = true;
    }
  } catch (_) {
    // Ignore context query restriction
  }

  let recommendedTier = 'medium';
  if (isSoftwareRenderer || isLowEndGpu || memory <= 2 || (isMobile && cores <= 4)) {
    recommendedTier = 'low';
  } else if (!isMobile && (isHighEndGpu || (cores >= 8 && memory >= 8))) {
    recommendedTier = 'high';
  } else if (isMobile && memory >= 6 && cores >= 6) {
    recommendedTier = 'medium';
  }

  return {
    isMobile,
    cores,
    memory,
    gpuName,
    isSoftwareRenderer,
    recommendedTier,
  };
}

export class QualityManager {
  constructor(renderer, onChange) {
    this.renderer = renderer;
    this.onChange = onChange;
    this.profile = detectHardwareProfile(renderer);

    const saved = localStorage.getItem(STORAGE_KEY);
    this.mode = ['auto', 'high', 'medium', 'low'].includes(saved) ? saved : 'auto';
    this.activeTier = this.mode === 'auto' ? this.profile.recommendedTier : this.mode;
    this.drsScale = 1.0;

    // Rolling FPS tracking
    this.frameCount = 0;
    this.lastSampleTime = performance.now();
    this.currentFps = 60;
    this.lowFpsStreak = 0;
    this.highFpsStreak = 0;
    this.onFpsUpdate = null;
    this.onDrsToast = null;

    this.applyPreset(this.activeTier, false);
  }

  get preset() {
    return QUALITY_PRESETS[this.activeTier];
  }

  setMode(mode) {
    this.mode = mode;
    localStorage.setItem(STORAGE_KEY, mode);
    this.drsScale = 1.0;
    this.lowFpsStreak = 0;
    const nextTier = mode === 'auto' ? this.profile.recommendedTier : mode;
    this.applyPreset(nextTier, true);
  }

  applyPreset(tier, notify = true) {
    this.activeTier = tier;
    const p = QUALITY_PRESETS[tier];
    const effectiveDpr = Math.min(window.devicePixelRatio || 1, p.maxDpr) * this.drsScale;
    this.renderer.setPixelRatio(Math.max(0.65, effectiveDpr));
    this.renderer.shadowMap.enabled = p.shadows;
    this.renderer.shadowMap.type = p.shadowType;
    this.renderer.shadowMap.needsUpdate = true;

    if (notify && this.onChange) {
      this.onChange(p, this);
    }
  }

  onResize() {
    const p = this.preset;
    const effectiveDpr = Math.min(window.devicePixelRatio || 1, p.maxDpr) * this.drsScale;
    this.renderer.setPixelRatio(Math.max(0.65, effectiveDpr));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  tick(now) {
    this.frameCount++;
    const elapsed = now - this.lastSampleTime;
    if (elapsed < 1200) return;

    this.currentFps = Math.round((this.frameCount * 1000) / elapsed);
    this.frameCount = 0;
    this.lastSampleTime = now;

    if (this.onFpsUpdate) {
      this.onFpsUpdate(this.currentFps, this.activeTier, this.drsScale);
    }

    if (this.mode !== 'auto' || document.hidden) return;

    // Dynamic Resolution Scaling + Tier stepping
    if (this.currentFps < 26) {
      this.lowFpsStreak++;
      this.highFpsStreak = 0;

      if (this.lowFpsStreak >= 2) {
        this.lowFpsStreak = 0;
        if (this.drsScale > 0.75) {
          this.drsScale = Math.max(0.72, Number((this.drsScale - 0.14).toFixed(2)));
          this.onResize();
          if (this.onDrsToast) this.onDrsToast();
        } else if (this.activeTier === 'high') {
          this.drsScale = 1.0;
          this.applyPreset('medium', true);
          if (this.onDrsToast) this.onDrsToast();
        } else if (this.activeTier === 'medium') {
          this.drsScale = 1.0;
          this.applyPreset('low', true);
          if (this.onDrsToast) this.onDrsToast();
        }
      }
    } else if (this.currentFps >= 54 && this.drsScale < 1.0) {
      this.highFpsStreak++;
      this.lowFpsStreak = 0;
      if (this.highFpsStreak >= 4) {
        this.highFpsStreak = 0;
        this.drsScale = Math.min(1.0, Number((this.drsScale + 0.1).toFixed(2)));
        this.onResize();
      }
    } else {
      this.lowFpsStreak = 0;
    }
  }
}
