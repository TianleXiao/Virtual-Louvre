import * as THREE from 'three';

/**
 * Procedural Museum PBR Texture Suite
 * Produces physically plausible color, roughness, and micro-bump textures without large network payloads.
 */
export const MuseumTextures = {
  /**
   * Versailles-inspired herringbone parquet floor (color + roughness + bump)
   */
  createParquet(anisotropy = 4) {
    const size = 1024;
    const colorCanvas = document.createElement('canvas');
    const roughCanvas = document.createElement('canvas');
    colorCanvas.width = roughCanvas.width = size;
    colorCanvas.height = roughCanvas.height = size;
    const cctx = colorCanvas.getContext('2d');
    const rctx = roughCanvas.getContext('2d');

    cctx.fillStyle = '#4a3122';
    cctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#5c5c5c';
    rctx.fillRect(0, 0, size, size);

    const tile = 128;
    for (let y = 0; y < size; y += tile) {
      for (let x = 0; x < size; x += tile) {
        const alt = ((x / tile) + (y / tile)) % 2 === 0;
        const lum = 22 + ((x * 7 + y * 13) % 9);
        cctx.save();
        cctx.translate(x, y);
        cctx.fillStyle = `hsl(26, 36%, ${lum}%)`;
        cctx.fillRect(2, 2, tile - 4, tile - 4);

        // Diagonal plank seams inside Versailles panel
        cctx.strokeStyle = 'rgba(26, 15, 8, 0.55)';
        cctx.lineWidth = 2;
        cctx.strokeRect(2, 2, tile - 4, tile - 4);
        cctx.beginPath();
        if (alt) {
          cctx.moveTo(2, 2); cctx.lineTo(tile - 2, tile - 2);
          cctx.moveTo(tile / 2, 2); cctx.lineTo(tile - 2, tile / 2);
          cctx.moveTo(2, tile / 2); cctx.lineTo(tile / 2, tile - 2);
        } else {
          cctx.moveTo(tile - 2, 2); cctx.lineTo(2, tile - 2);
          cctx.moveTo(tile / 2, 2); cctx.lineTo(2, tile / 2);
          cctx.moveTo(tile - 2, tile / 2); cctx.lineTo(tile / 2, tile - 2);
        }
        cctx.stroke();

        // Subtle wood fiber
        cctx.strokeStyle = 'rgba(255, 224, 185, 0.05)';
        cctx.lineWidth = 1;
        for (let i = 0; i < 12; i++) {
          const offset = (i + 0.5) * (tile / 12);
          cctx.beginPath();
          if (alt) {
            cctx.moveTo(2, offset); cctx.lineTo(tile - 2, offset);
          } else {
            cctx.moveTo(offset, 2); cctx.lineTo(offset, tile - 2);
          }
          cctx.stroke();
        }
        cctx.restore();

        // Roughness variation per panel (waxed sheen)
        const rVal = 72 + ((x * 5 + y * 11) % 34);
        rctx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        rctx.fillRect(3, 3, tile - 6, tile - 6);
        rctx.strokeStyle = '#d4d4d4';
        rctx.lineWidth = 2;
        rctx.strokeRect(2, 2, tile - 4, tile - 4);
      }
    }

    const map = new THREE.CanvasTexture(colorCanvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(6, 16);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = anisotropy;

    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.repeat.set(6, 16);
    roughnessMap.anisotropy = anisotropy;

    return { map, roughnessMap };
  },

  /**
   * Salle Rouge Venetian crimson silk damask wall + subtle weave bump
   */
  createDamaskWall(anisotropy = 4) {
    const size = 512;
    const canvas = document.createElement('canvas');
    const bumpCanvas = document.createElement('canvas');
    canvas.width = bumpCanvas.width = size;
    canvas.height = bumpCanvas.height = size;
    const ctx = canvas.getContext('2d');
    const bctx = bumpCanvas.getContext('2d');

    ctx.fillStyle = '#4e0a0e';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#606060';
    bctx.fillRect(0, 0, size, size);

    const step = 64;
    for (let y = 0; y <= size; y += step) {
      for (let x = 0; x <= size; x += step) {
        // Ornate damask medallion
        ctx.fillStyle = '#631117';
        ctx.beginPath();
        ctx.moveTo(x + step / 2, y + 4);
        ctx.quadraticCurveTo(x + step - 4, y + step / 2, x + step / 2, y + step - 4);
        ctx.quadraticCurveTo(x + 4, y + step / 2, x + step / 2, y + 4);
        ctx.fill();

        ctx.strokeStyle = 'rgba(212, 175, 55, 0.08)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        bctx.fillStyle = '#9a9a9a';
        bctx.beginPath();
        bctx.moveTo(x + step / 2, y + 4);
        bctx.quadraticCurveTo(x + step - 4, y + step / 2, x + step / 2, y + step - 4);
        bctx.quadraticCurveTo(x + 4, y + step / 2, x + step / 2, y + 4);
        bctx.fill();
      }
    }

    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(10, 3);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = anisotropy;

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(10, 3);
    bumpMap.anisotropy = anisotropy;

    return { map, bumpMap };
  },

  /**
   * Veined limestone / marble checkerboard floor for Sculpture Corridor
   */
  createMarbleCheckerboard(roomWidth, roomLength, anisotropy = 4) {
    const size = 512;
    const canvas = document.createElement('canvas');
    const roughCanvas = document.createElement('canvas');
    canvas.width = roughCanvas.width = size;
    canvas.height = roughCanvas.height = size;
    const ctx = canvas.getContext('2d');
    const rctx = roughCanvas.getContext('2d');

    const half = size / 2;
    const tiles = [
      { x: 0, y: 0, base: '#dfd5c3', vein: 'rgba(130,118,98,0.16)', rough: 58 },
      { x: half, y: 0, base: '#a5937b', vein: 'rgba(72,62,48,0.18)', rough: 78 },
      { x: 0, y: half, base: '#a5937b', vein: 'rgba(72,62,48,0.18)', rough: 78 },
      { x: half, y: half, base: '#dfd5c3', vein: 'rgba(130,118,98,0.16)', rough: 58 },
    ];

    tiles.forEach((t, idx) => {
      ctx.fillStyle = t.base;
      ctx.fillRect(t.x, t.y, half, half);

      // Subtle marble veins
      ctx.strokeStyle = t.vein;
      ctx.lineWidth = 2;
      for (let v = 0; v < 5; v++) {
        ctx.beginPath();
        const sy = t.y + ((v * 53 + idx * 31) % half);
        ctx.moveTo(t.x, sy);
        ctx.bezierCurveTo(
          t.x + half * 0.35, sy + ((v % 2 ? 1 : -1) * 26),
          t.x + half * 0.7, sy - ((v % 2 ? 1 : -1) * 22),
          t.x + half, t.y + ((sy + 48) % half)
        );
        ctx.stroke();
      }

      // Grout seam
      ctx.strokeStyle = 'rgba(65, 56, 44, 0.32)';
      ctx.lineWidth = 3;
      ctx.strokeRect(t.x + 1, t.y + 1, half - 2, half - 2);

      rctx.fillStyle = `rgb(${t.rough},${t.rough},${t.rough})`;
      rctx.fillRect(t.x + 2, t.y + 2, half - 4, half - 4);
      rctx.strokeStyle = '#cfcfcf';
      rctx.lineWidth = 3;
      rctx.strokeRect(t.x + 1, t.y + 1, half - 2, half - 2);
    });

    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(roomWidth * 0.45, roomLength * 0.45);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = anisotropy;

    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.repeat.set(roomWidth * 0.45, roomLength * 0.45);
    roughnessMap.anisotropy = anisotropy;

    return { map, roughnessMap };
  },

  /**
   * Fine stone/marble micro-grain bump texture (eliminates plastic look on untextured classical casts)
   */
  createMarbleMicroBump() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const px = (i / 4) % size;
      const py = Math.floor((i / 4) / size);
      const grain = 122 + Math.sin(px * 0.14 + Math.cos(py * 0.08) * 3) * 14 + (Math.random() - 0.5) * 18;
      const v = Math.max(0, Math.min(255, grain));
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    return tex;
  },

  /**
   * Subtle oil-canvas weave bump texture for realistic brushwork & cloth surface
   */
  createCanvasWeaveBump() {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(0, y, size, 1);
    }
    for (let x = 0; x < size; x += 2) {
      ctx.fillStyle = x % 4 === 0 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.10)';
      ctx.fillRect(x, 0, 1, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(16, 16);
    return tex;
  },

  /**
   * Soft Parisian overcast daylight skylight gradient + iron mullion grid
   */
  createSkylightTexture() {
    const w = 512;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#c8dff0');
    grad.addColorStop(0.5, '#eaf2f8');
    grad.addColorStop(1, '#bdd6eb');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle soft clouds
    for (let i = 0; i < 18; i++) {
      const cx = (i * 97) % w;
      const cy = (i * 61) % h;
      const r = 60 + (i % 4) * 28;
      const rg = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      rg.addColorStop(0, 'rgba(255,255,255,0.45)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }

    // Fine architectural iron mullion frames
    ctx.strokeStyle = 'rgba(42, 46, 54, 0.72)';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.lineWidth = 4;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo((w / 4) * i, 0);
      ctx.lineTo((w / 4) * i, h);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 10);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  },

  /**
   * Zero-cost baked radial ambient-occlusion contact shadow decal
   * Keeps pedestals, columns, and benches visually grounded even on Low quality (real-time shadows OFF)!
   */
  createContactShadowTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const rg = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
    rg.addColorStop(0, 'rgba(10, 8, 6, 0.56)');
    rg.addColorStop(0.55, 'rgba(10, 8, 6, 0.24)');
    rg.addColorStop(1, 'rgba(10, 8, 6, 0.0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(canvas);
  },

  /**
   * Subtle golden dust particle sprite for atmospheric realism
   */
  createDustSprite() {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const rg = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
    rg.addColorStop(0, 'rgba(255, 244, 214, 0.9)');
    rg.addColorStop(0.4, 'rgba(255, 236, 190, 0.35)');
    rg.addColorStop(1, 'rgba(255, 236, 190, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(canvas);
  },
};

export function createContactShadowMesh(width, depth, texture, opacity = 0.72) {
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.008;
  return mesh;
}

export function createAtmosphericDust(bounds, count = 120, color = 0xfff2d6) {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * bounds.width;
    positions[i * 3 + 1] = 0.8 + Math.random() * bounds.height;
    positions[i * 3 + 2] = (Math.random() - 0.5) * bounds.length;
    phases[i] = Math.random() * Math.PI * 2;
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    map: MuseumTextures.createDustSprite(),
    size: 0.11,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.userData.phases = phases;
  points.userData.baseY = Float32Array.from({ length: count }, (_, i) => positions[i * 3 + 1]);
  return points;
}

export function updateAtmosphericDust(points, elapsed) {
  if (!points || !points.visible) return;
  const pos = points.geometry.attributes.position;
  const phases = points.userData.phases;
  const baseY = points.userData.baseY;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, baseY[i] + Math.sin(elapsed * 0.45 + phases[i]) * 0.18);
  }
  pos.needsUpdate = true;
}
