import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GRAND_GALLERY_PAINTINGS } from './gallery-data.js';
import { QualityManager } from './quality-manager.js';
import { MuseumAudioEngine } from './audio-engine.js';
import { MuseumNavigator } from './navigation.js';
import { CuratorUI } from './curator-ui.js';
import {
  MuseumTextures,
  createContactShadowMesh,
  createAtmosphericDust,
  updateAtmosphericDust,
} from './textures.js';
import { t, pick } from './i18n.js';

const HALL_W = 24;
const HALL_L = 70;
const HALL_H = 10.2;

const container = document.getElementById('canvas-container');

// 1. Renderer with physically accurate tone mapping
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
container.appendChild(renderer.domElement);

// 2. Scene & IBL Environment (RoomEnvironment via PMREM for authentic frame/varnish reflections)
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0c0606);
scene.fog = new THREE.FogExp2(0x1a0505, 0.015);

const pmrem = new THREE.PMREMGenerator(renderer);
const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
scene.environment = envRT.texture;
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 140);
camera.position.set(0, 1.68, 25);

// 3. Quality, Audio, Navigation, UI
const qualityManager = new QualityManager(renderer, onQualityChanged);
scene.environmentIntensity = qualityManager.preset.iblIntensity;

const audioEngine = new MuseumAudioEngine({
  ambientUrl: 'audio/bg_music.mp3',
  footstepsUrl: 'audio/footsteps.mp3',
  reverbSeconds: 2.4,
  reverbDecay: 2.6,
  ambientVolume: 0.28,
  footstepVolume: 0.42,
});

const navigatorCtrl = new MuseumNavigator(camera, renderer.domElement, scene, {
  eyeHeight: 1.68,
  walkSpeed: 5.8,
  bounds: { minX: -HALL_W / 2 + 1.4, maxX: HALL_W / 2 - 1.4, minZ: -HALL_L / 2 + 1.8, maxZ: HALL_L / 2 - 1.8 },
  onSelectExhibit: (ex) => focusPainting(ex),
  onHoverExhibit: (ex) => ui.setHoverExhibit(ex),
  onPointerLockChange: (locked) => ui.setPointerLockState(locked),
  onWalkStateChange: (walking) => audioEngine.setWalking(walking),
});

const ui = new CuratorUI({
  galleryType: 'grand',
  exhibits: GRAND_GALLERY_PAINTINGS,
  qualityManager,
  audioEngine,
  navigator: navigatorCtrl,
  onSelectExhibit: (ex) => focusPainting(ex, false),
});

// Tracked dynamic objects for quality scaling
const accentSpotlights = [];
let mainSunLight = null;
let dustPoints = null;
const paintingMeshes = new Map();
const paintingTexturesAniso = [];

// 4. Build Museum Architecture
const contactShadowTex = MuseumTextures.createContactShadowTexture();
const canvasWeaveBump = MuseumTextures.createCanvasWeaveBump();

function buildArchitecture() {
  const aniso = Math.min(qualityManager.preset.anisotropy, renderer.capabilities.getMaxAnisotropy());
  const parquet = MuseumTextures.createParquet(aniso);
  const damask = MuseumTextures.createDamaskWall(aniso);
  paintingTexturesAniso.push(parquet.map, parquet.roughnessMap, damask.map, damask.bumpMap);

  // Versailles Parquet Floor
  const floorMat = new THREE.MeshStandardMaterial({
    map: parquet.map,
    roughnessMap: parquet.roughnessMap,
    roughness: 0.42,
    metalness: 0.05,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALL_W, HALL_L), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  navigatorCtrl.setFloor(floor);

  // Crimson Silk Damask Walls
  const skirtingH = 0.34;
  const wallH = HALL_H - skirtingH;
  const wallY = skirtingH + wallH / 2;

  const wallMat = new THREE.MeshStandardMaterial({
    map: damask.map,
    bumpMap: damask.bumpMap,
    bumpScale: 0.015,
    roughness: 0.82,
    metalness: 0.02,
    color: 0xffd8c8,
  });

  const sideGeo = new THREE.PlaneGeometry(HALL_L, wallH);
  const endGeo = new THREE.PlaneGeometry(HALL_W, wallH);

  const leftWall = new THREE.Mesh(sideGeo, wallMat);
  leftWall.position.set(-HALL_W / 2, wallY, 0);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.receiveShadow = true;
  scene.add(leftWall);

  const rightWall = new THREE.Mesh(sideGeo, wallMat);
  rightWall.position.set(HALL_W / 2, wallY, 0);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.receiveShadow = true;
  scene.add(rightWall);

  const backWall = new THREE.Mesh(endGeo, wallMat);
  backWall.position.set(0, wallY, -HALL_L / 2);
  backWall.receiveShadow = true;
  scene.add(backWall);

  const frontWall = new THREE.Mesh(endGeo, wallMat);
  frontWall.position.set(0, wallY, HALL_L / 2);
  frontWall.rotation.y = Math.PI;
  frontWall.receiveShadow = true;
  scene.add(frontWall);

  // Gilded Cornice & Marble Dado Skirting
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd1ad57,
    roughness: 0.34,
    metalness: 0.85,
  });
  const dadoMat = new THREE.MeshStandardMaterial({
    color: 0x241914,
    roughness: 0.45,
    metalness: 0.12,
  });

  const addTrim = (w, h, d, x, y, z, ry, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    scene.add(m);
  };

  // Cornices
  addTrim(HALL_L, 0.55, 0.55, -HALL_W / 2 + 0.25, HALL_H, 0, Math.PI / 2, goldTrimMat);
  addTrim(HALL_L, 0.55, 0.55, HALL_W / 2 - 0.25, HALL_H, 0, Math.PI / 2, goldTrimMat);
  addTrim(HALL_W, 0.55, 0.55, 0, HALL_H, -HALL_L / 2 + 0.25, 0, goldTrimMat);
  addTrim(HALL_W, 0.55, 0.55, 0, HALL_H, HALL_L / 2 - 0.25, 0, goldTrimMat);

  // Skirting baseboards
  addTrim(HALL_L, skirtingH, 0.14, -HALL_W / 2 + 0.07, skirtingH / 2, 0, Math.PI / 2, dadoMat);
  addTrim(HALL_L, skirtingH, 0.14, HALL_W / 2 - 0.07, skirtingH / 2, 0, Math.PI / 2, dadoMat);
  addTrim(HALL_W, skirtingH, 0.14, 0, skirtingH / 2, -HALL_L / 2 + 0.07, 0, dadoMat);
  addTrim(HALL_W, skirtingH, 0.14, 0, skirtingH / 2, HALL_L / 2 - 0.07, 0, dadoMat);

  // Coffered Arched Ceiling + Parisian Overcast Daylight Skylight
  const archR = HALL_W / 2;
  const vaultMat = new THREE.MeshStandardMaterial({
    color: 0x3b1315,
    roughness: 0.85,
    side: THREE.BackSide,
  });

  // Left & Right Vault Haunches (leaving open skylight ribbon at apex)
  const leftArch = new THREE.Mesh(
    new THREE.CylinderGeometry(archR, archR, HALL_L, 24, 1, true, 0, Math.PI * 0.34),
    vaultMat
  );
  leftArch.rotation.set(0, -Math.PI / 2, Math.PI / 2);
  leftArch.position.y = HALL_H;
  scene.add(leftArch);

  const rightArch = new THREE.Mesh(
    new THREE.CylinderGeometry(archR, archR, HALL_L, 24, 1, true, Math.PI * 0.66, Math.PI * 0.34),
    vaultMat
  );
  rightArch.rotation.set(0, -Math.PI / 2, Math.PI / 2);
  rightArch.position.y = HALL_H;
  scene.add(rightArch);

  // Tympanum end caps
  const tymGeo = new THREE.CircleGeometry(archR, 32, 0, Math.PI);
  const tymMat = new THREE.MeshStandardMaterial({ color: 0x3e1114, roughness: 0.85, side: THREE.DoubleSide });
  const tymBack = new THREE.Mesh(tymGeo, tymMat);
  tymBack.position.set(0, HALL_H, -HALL_L / 2);
  scene.add(tymBack);
  const tymFront = new THREE.Mesh(tymGeo, tymMat);
  tymFront.position.set(0, HALL_H, HALL_L / 2);
  tymFront.rotation.y = Math.PI;
  scene.add(tymFront);

  // Skylight plane (cool Parisian daylight 5500K)
  const skyTex = MuseumTextures.createSkylightTexture();
  const skylight = new THREE.Mesh(
    new THREE.PlaneGeometry(HALL_W * 0.56, HALL_L * 0.96),
    new THREE.MeshBasicMaterial({ map: skyTex, color: 0xeaf4ff, side: THREE.DoubleSide })
  );
  skylight.rotation.x = Math.PI / 2;
  skylight.position.y = HALL_H + archR * 0.86;
  scene.add(skylight);

  // Velvet museum benches down the center aisle (with baked contact shadows & collision)
  [-16, 0, 16].forEach((z) => createMuseumBench(0, z));
}

function createMuseumBench(x, z) {
  const group = new THREE.Group();
  const velvetMat = new THREE.MeshStandardMaterial({ color: 0x6e1018, roughness: 0.9, metalness: 0.02 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x1d1410, roughness: 0.42, metalness: 0.12 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xcfaa56, roughness: 0.3, metalness: 0.88 });

  const cushion = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.22, 3.8), velvetMat);
  cushion.position.y = 0.52;
  cushion.castShadow = true;
  cushion.receiveShadow = true;
  group.add(cushion);

  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.08, 3.88), brassMat);
  frame.position.y = 0.38;
  group.add(frame);

  [-1.55, 1.55].forEach((lz) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.36, 0.22), woodMat);
    leg.position.set(0, 0.18, lz);
    leg.castShadow = true;
    group.add(leg);
  });

  // Baked AO contact shadow (grounds the bench even when real-time shadows are off)
  group.add(createContactShadowMesh(2.5, 4.6, contactShadowTex, 0.65));

  group.position.set(x, 0, z);
  scene.add(group);
  navigatorCtrl.addObstacleBox(x, z, 0.95, 2.0, 0.45);
}

// 5. Museum Lighting (Cool 5500K Skylight vs Warm 3200K Artwork Spotlights)
function setupLighting() {
  const hemi = new THREE.HemisphereLight(0xdbe9ff, 0x3b2218, 0.72);
  scene.add(hemi);

  mainSunLight = new THREE.DirectionalLight(0xeef5ff, 0.95);
  mainSunLight.position.set(4, 24, 6);
  mainSunLight.castShadow = qualityManager.preset.shadows;
  mainSunLight.shadow.mapSize.set(qualityManager.preset.shadowMapSize, qualityManager.preset.shadowMapSize);
  mainSunLight.shadow.camera.left = -22;
  mainSunLight.shadow.camera.right = 22;
  mainSunLight.shadow.camera.top = 38;
  mainSunLight.shadow.camera.bottom = -38;
  mainSunLight.shadow.camera.near = 2;
  mainSunLight.shadow.camera.far = 48;
  mainSunLight.shadow.bias = -0.0004;
  scene.add(mainSunLight);

  // Subtle warm fill points along the central axis so walls glow authentically on Low tier
  [-22, 0, 22].forEach((z) => {
    const fill = new THREE.PointLight(0xffdfb0, 12, 28, 1.5);
    fill.position.set(0, 7.6, z);
    scene.add(fill);
  });
}

// 6. Masterpiece Paintings (3D Ornate Frames + Canvas Micro-Bump + Museum Glass + Wall Brass Plaque + Stanchion)
const texLoader = new THREE.TextureLoader();

function buildPaintings() {
  const frameGoldMat = new THREE.MeshStandardMaterial({ color: 0xcda752, roughness: 0.3, metalness: 0.86 });
  const frameInnerMat = new THREE.MeshStandardMaterial({ color: 0x3a2810, roughness: 0.55, metalness: 0.45 });
  const plaqueBrassMat = new THREE.MeshStandardMaterial({ color: 0xd4b05c, roughness: 0.35, metalness: 0.8 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.08,
    roughness: 0.06,
    metalness: 0.05,
    reflectivity: 0.9,
    depthWrite: false,
  });

  const initialLod = qualityManager.preset.paintingLod; // 'hd' | 'sd'
  let loadedCount = 0;
  const totalCount = GRAND_GALLERY_PAINTINGS.length;

  GRAND_GALLERY_PAINTINGS.forEach((p) => {
    const group = new THREE.Group();

    // Multi-layered Baroque/Classical frame
    const outerFrame = new THREE.Mesh(new THREE.BoxGeometry(p.width + 0.54, p.height + 0.54, 0.16), frameGoldMat);
    outerFrame.castShadow = true;
    group.add(outerFrame);

    const innerLip = new THREE.Mesh(new THREE.BoxGeometry(p.width + 0.22, p.height + 0.22, 0.22), frameInnerMat);
    group.add(innerLip);

    // Canvas mesh with oil-weave bump map
    const canvasMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.52,
      metalness: 0.03,
      bumpMap: canvasWeaveBump,
      bumpScale: 0.008,
    });
    const canvasMesh = new THREE.Mesh(new THREE.PlaneGeometry(p.width, p.height), canvasMat);
    canvasMesh.position.z = 0.125;
    group.add(canvasMesh);

    // Subtle protective anti-glare museum glass
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(p.width, p.height), glassMat);
    glass.position.z = 0.145;
    group.add(glass);

    // Wall-mounted brass curatorial plaque beside/below frame
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 0.03), plaqueBrassMat);
    plaque.position.set(p.width / 2 + 0.58, -p.height / 2 + 0.28, 0.04);
    group.add(plaque);

    // Position along gallery walls (museum eye-level hanging)
    const centerY = Math.max(2.9, Math.min(4.6, 1.55 + p.height / 2));
    let spotPos;
    let viewPos;
    let lookTarget;
    const viewDist = Math.max(4.0, Math.max(p.width, p.height) * 0.92);

    if (p.side === 'left') {
      group.position.set(-HALL_W / 2 + 0.12, centerY, p.offset);
      group.rotation.y = Math.PI / 2;
      spotPos = new THREE.Vector3(-HALL_W / 2 + 4.8, 9.2, p.offset);
      viewPos = new THREE.Vector3(-HALL_W / 2 + viewDist, 1.68, p.offset);
      lookTarget = new THREE.Vector3(-HALL_W / 2 + 0.2, centerY, p.offset);
    } else if (p.side === 'right') {
      group.position.set(HALL_W / 2 - 0.12, centerY, p.offset);
      group.rotation.y = -Math.PI / 2;
      spotPos = new THREE.Vector3(HALL_W / 2 - 4.8, 9.2, p.offset);
      viewPos = new THREE.Vector3(HALL_W / 2 - viewDist, 1.68, p.offset);
      lookTarget = new THREE.Vector3(HALL_W / 2 - 0.2, centerY, p.offset);
    } else if (p.side === 'back') {
      group.position.set(0, centerY, -HALL_L / 2 + 0.12);
      spotPos = new THREE.Vector3(0, 9.2, -HALL_L / 2 + 5.6);
      viewPos = new THREE.Vector3(0, 1.68, -HALL_L / 2 + viewDist + 0.8);
      lookTarget = new THREE.Vector3(0, centerY, -HALL_L / 2 + 0.2);

      // Protective velvet stanchion rope in front of the Mona Lisa!
      createMonaLisaBarrier(0, -HALL_L / 2 + 2.6);
    } else {
      group.position.set(0, centerY, HALL_L / 2 - 0.12);
      group.rotation.y = Math.PI;
      spotPos = new THREE.Vector3(0, 9.2, HALL_L / 2 - 6.2);
      viewPos = new THREE.Vector3(0, 1.68, HALL_L / 2 - viewDist - 0.6);
      lookTarget = new THREE.Vector3(0, centerY, HALL_L / 2 - 0.2);
    }

    p._viewPos = viewPos;
    p._lookTarget = lookTarget;
    scene.add(group);

    // Register clickable hitbox
    navigatorCtrl.registerInteractable(group, p);
    paintingMeshes.set(p.id, { mesh: canvasMesh, mat: canvasMat, currentTier: null, exhibit: p });

    // Warm 3200K museum picture accent spotlight (shadow-free for high multi-device performance)
    const spot = new THREE.SpotLight(0xffe7bd, 34, 18, Math.PI / 4.2, 0.55, 1.6);
    spot.position.copy(spotPos);
    spot.target = group;
    spot.castShadow = false;
    spot.visible = qualityManager.preset.enableAccentSpots;
    scene.add(spot);
    accentSpotlights.push(spot);

    // Load initial texture (always fast SD first, then upgrade to HD if tier allows!)
    loadPaintingTexture(p.id, 'sd', () => {
      loadedCount++;
      ui.setLoadProgress(loadedCount / totalCount, `${t('loadingAssets')} (${loadedCount}/${totalCount})`);
      if (loadedCount >= totalCount) {
        ui.markReady();
        if (initialLod === 'hd') {
          upgradeAllPaintingsToHd();
        }
      }
    });
  });
}

function createMonaLisaBarrier(x, z) {
  const group = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.28, metalness: 0.9 });
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x7c0e18, roughness: 0.85 });

  [-2.2, 0, 2.2].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.92, 12), brass);
    post.position.set(px, 0.46, 0);
    group.add(post);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.05, 16), brass);
    base.position.set(px, 0.025, 0);
    group.add(base);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 12), brass);
    finial.position.set(px, 0.95, 0);
    group.add(finial);
  });

  // Draped velvet cords
  [-1.1, 1.1].forEach((cx) => {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(cx - 1.1, 0.84, 0),
      new THREE.Vector3(cx, 0.64, 0),
      new THREE.Vector3(cx + 1.1, 0.84, 0)
    );
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.02, 8, false), ropeMat);
    group.add(tube);
  });

  group.position.set(x, 0, z);
  scene.add(group);
  navigatorCtrl.addObstacleBox(x, z, 2.3, 0.25, 0.4);
}

function loadPaintingTexture(id, tier, onDone) {
  const rec = paintingMeshes.get(id);
  if (!rec || rec.currentTier === tier) {
    if (onDone) onDone();
    return;
  }
  const url = tier === 'hd' ? rec.exhibit.hdImage : rec.exhibit.sdImage;
  texLoader.load(
    url,
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = Math.min(qualityManager.preset.anisotropy, renderer.capabilities.getMaxAnisotropy());
      const oldMap = rec.mat.map;
      rec.mat.map = tex;
      rec.mat.needsUpdate = true;
      rec.currentTier = tier;
      paintingTexturesAniso.push(tex);
      if (oldMap && oldMap !== tex) oldMap.dispose();
      if (onDone) onDone();
    },
    undefined,
    () => {
      if (onDone) onDone();
    }
  );
}

function upgradeAllPaintingsToHd() {
  GRAND_GALLERY_PAINTINGS.forEach((p, i) => {
    setTimeout(() => loadPaintingTexture(p.id, 'hd'), i * 160);
  });
}

function focusPainting(exhibit, openDrawer = true) {
  navigatorCtrl.flyTo(exhibit._viewPos, exhibit._lookTarget, 1.15);
  if (openDrawer) ui.openExhibit(exhibit);
  // Ensure focused painting upgrades immediately to HD even on low/medium
  loadPaintingTexture(exhibit.id, 'hd');
}

function onQualityChanged(preset) {
  scene.environmentIntensity = preset.iblIntensity;
  if (mainSunLight) {
    mainSunLight.castShadow = preset.shadows;
    mainSunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    if (mainSunLight.shadow.map) {
      mainSunLight.shadow.map.dispose();
      mainSunLight.shadow.map = null;
    }
  }
  accentSpotlights.forEach((s) => { s.visible = preset.enableAccentSpots; });
  if (dustPoints) dustPoints.visible = preset.enableDust;

  const aniso = Math.min(preset.anisotropy, renderer.capabilities.getMaxAnisotropy());
  paintingTexturesAniso.forEach((tex) => {
    tex.anisotropy = aniso;
    tex.needsUpdate = true;
  });

  if (preset.paintingLod === 'hd') {
    upgradeAllPaintingsToHd();
  }
  ui.applyLanguage();
}

// 7. Assemble & Animate
buildArchitecture();
setupLighting();
buildPaintings();

dustPoints = createAtmosphericDust({ width: HALL_W - 4, height: HALL_H - 1.5, length: HALL_L - 8 }, 130, 0xffe9ba);
dustPoints.visible = qualityManager.preset.enableDust;
scene.add(dustPoints);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  qualityManager.onResize();
});

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const delta = clock.getDelta();
  const elapsed = clock.elapsedTime;

  navigatorCtrl.update(delta, elapsed);
  updateAtmosphericDust(dustPoints, elapsed);
  qualityManager.tick(performance.now());
  renderer.render(scene, camera);
}

animate();
