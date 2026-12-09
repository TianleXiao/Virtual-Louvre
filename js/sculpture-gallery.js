import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { SCULPTURE_EXHIBITS, IONIC_COLUMN_ASSET } from './gallery-data.js';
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
import { t } from './i18n.js';

const ROOM_W = 22;
const ROOM_L = 72;
const ROOM_H = 12;

const container = document.getElementById('canvas-container');

// 1. Renderer
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
container.appendChild(renderer.domElement);

// 2. Scene & IBL Environment (RoomEnvironment via PMREM for realistic marble/bronze sheen)
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe9e6df);
scene.fog = new THREE.Fog(0xe9e6df, 10, 72);

const pmrem = new THREE.PMREMGenerator(renderer);
const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
scene.environment = envRT.texture;
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 160);
camera.position.set(0, 1.68, 31);

// 3. Quality, Audio, Navigation, UI
let currentMaterialMode = 'authentic'; // 'authentic' | 'plaster'

const qualityManager = new QualityManager(renderer, onQualityChanged);
scene.environmentIntensity = qualityManager.preset.iblIntensity;

const audioEngine = new MuseumAudioEngine({
  ambientUrl: 'audio/ambient_music.mp3',
  footstepsUrl: 'audio/footsteps.mp3',
  reverbSeconds: 2.8,
  reverbDecay: 2.4,
  ambientVolume: 0.34,
  footstepVolume: 0.45,
});

const navigatorCtrl = new MuseumNavigator(camera, renderer.domElement, scene, {
  eyeHeight: 1.68,
  walkSpeed: 5.6,
  bounds: { minX: -ROOM_W / 2 + 1.3, maxX: ROOM_W / 2 - 1.3, minZ: -ROOM_L / 2 + 2.0, maxZ: ROOM_L / 2 - 2.0 },
  onSelectExhibit: (ex) => focusSculpture(ex),
  onHoverExhibit: (ex) => ui.setHoverExhibit(ex),
  onPointerLockChange: (locked) => ui.setPointerLockState(locked),
  onWalkStateChange: (walking) => audioEngine.setWalking(walking),
});

const ui = new CuratorUI({
  galleryType: 'sculpture',
  exhibits: SCULPTURE_EXHIBITS,
  qualityManager,
  audioEngine,
  navigator: navigatorCtrl,
  onSelectExhibit: (ex) => focusSculpture(ex, false),
  onMaterialModeToggle: (mode) => {
    currentMaterialMode = mode;
    applyMaterialModeToAll();
  },
});

// 4. Shared Procedural Materials
const microBumpTex = MuseumTextures.createMarbleMicroBump();
const contactShadowTex = MuseumTextures.createContactShadowTexture();

// Fine Carrara / Parian marble for untextured classical sculptures in Authentic PBR mode
const carraraMarbleMat = new THREE.MeshPhysicalMaterial({
  color: 0xeee8dc,
  roughness: 0.36,
  metalness: 0.02,
  clearcoat: 0.22,
  clearcoatRoughness: 0.32,
  bumpMap: microBumpTex,
  bumpScale: 0.008,
  side: THREE.DoubleSide,
});

// Classic Warm Light-Tan Plaster material (honors original Gypsum Sculpture Corridor aesthetic!)
const classicPlasterMat = new THREE.MeshPhysicalMaterial({
  color: 0xd9c7a6,
  roughness: 0.48,
  metalness: 0.02,
  clearcoat: 0.14,
  clearcoatRoughness: 0.35,
  bumpMap: microBumpTex,
  bumpScale: 0.01,
  side: THREE.DoubleSide,
});

// Architectural stone wall & pedestal materials
const galleryWallMat = new THREE.MeshStandardMaterial({
  color: 0xdad4c6,
  roughness: 0.82,
  metalness: 0.02,
  bumpMap: microBumpTex,
  bumpScale: 0.006,
});

const pedestalMat = new THREE.MeshStandardMaterial({
  color: 0xcdc4b2,
  roughness: 0.56,
  metalness: 0.04,
  bumpMap: microBumpTex,
  bumpScale: 0.006,
});

const pedestalTrimMat = new THREE.MeshStandardMaterial({
  color: 0x9b8e78,
  roughness: 0.45,
  metalness: 0.08,
});

const brassPlaqueMat = new THREE.MeshStandardMaterial({
  color: 0xcfaa56,
  roughness: 0.3,
  metalness: 0.85,
});

// 5. Draco + GLTF Loader (100% locally vendored WASM decoder!)
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('./vendor/draco/');
dracoLoader.preload();

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

// Tracked entities
const accentSpotlights = [];
const sculptureRecords = new Map(); // id -> { exhibit, anchor, activeModel, currentLod, upgrading, originalMats }
let mainSunLight = null;
let dustPoints = null;
let floorTextures = [];

// 6. Build Classical Vaulted Sculpture Corridor Architecture
function buildArchitecture() {
  const aniso = Math.min(qualityManager.preset.anisotropy, renderer.capabilities.getMaxAnisotropy());
  const checker = MuseumTextures.createMarbleCheckerboard(ROOM_W, ROOM_L, aniso);
  floorTextures = [checker.map, checker.roughnessMap];

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM_W, ROOM_L),
    new THREE.MeshStandardMaterial({
      map: checker.map,
      roughnessMap: checker.roughnessMap,
      roughness: 0.32,
      metalness: 0.06,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  navigatorCtrl.setFloor(floor);

  // Walls
  const sideGeo = new THREE.BoxGeometry(0.5, ROOM_H, ROOM_L);
  const endGeo = new THREE.BoxGeometry(ROOM_W, ROOM_H, 0.5);

  const wallLeft = new THREE.Mesh(sideGeo, galleryWallMat);
  wallLeft.position.set(-ROOM_W / 2 - 0.25, ROOM_H / 2, 0);
  wallLeft.receiveShadow = true;
  scene.add(wallLeft);

  const wallRight = new THREE.Mesh(sideGeo, galleryWallMat);
  wallRight.position.set(ROOM_W / 2 + 0.25, ROOM_H / 2, 0);
  wallRight.receiveShadow = true;
  scene.add(wallRight);

  const wallBack = new THREE.Mesh(endGeo, galleryWallMat);
  wallBack.position.set(0, ROOM_H / 2, -ROOM_L / 2 - 0.25);
  wallBack.receiveShadow = true;
  scene.add(wallBack);

  const wallFront = new THREE.Mesh(endGeo, galleryWallMat);
  wallFront.position.set(0, ROOM_H / 2, ROOM_L / 2 + 0.25);
  wallFront.receiveShadow = true;
  scene.add(wallFront);

  // Entablature Cornice (all 4 walls + longitudinal beams above the Ionic colonnades)
  const corniceMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.6 });
  [-1, 1].forEach((side) => {
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.65, ROOM_L), corniceMat);
    cornice.position.set(side * (ROOM_W / 2 - 0.35), ROOM_H - 0.2, 0);
    scene.add(cornice);

    const colonnadeBeam = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.72, ROOM_L), corniceMat);
    colonnadeBeam.position.set(side * 7.8, ROOM_H - 0.16, 0);
    colonnadeBeam.castShadow = true;
    colonnadeBeam.receiveShadow = true;
    scene.add(colonnadeBeam);

    // Side-aisle ceiling slab connecting the colonnade beam to the outer wall
    const aisleCeiling = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.3, ROOM_L), corniceMat);
    aisleCeiling.position.set(side * 9.4, ROOM_H + 0.05, 0);
    aisleCeiling.receiveShadow = true;
    scene.add(aisleCeiling);
  });
  [-1, 1].forEach((end) => {
    const corniceEnd = new THREE.Mesh(new THREE.BoxGeometry(ROOM_W, 0.65, 0.85), corniceMat);
    corniceEnd.position.set(0, ROOM_H - 0.2, end * (ROOM_L / 2 - 0.35));
    scene.add(corniceEnd);
  });

  // Stone Skirting Baseboard (all 4 walls)
  [-1, 1].forEach((side) => {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, ROOM_L), pedestalTrimMat);
    skirt.position.set(side * (ROOM_W / 2 - 0.05), 0.16, 0);
    skirt.receiveShadow = true;
    scene.add(skirt);
  });
  [-1, 1].forEach((end) => {
    const skirtEnd = new THREE.Mesh(new THREE.BoxGeometry(ROOM_W, 0.32, 0.14), pedestalTrimMat);
    skirtEnd.position.set(0, 0.16, end * (ROOM_L / 2 - 0.05));
    skirtEnd.receiveShadow = true;
    scene.add(skirtEnd);
  });

  // Barrel Vault with Central Daylight Skylight Ribbon
  const archR = ROOM_W / 2;

  // Transverse Arch Ribs aligned with the 7 Ionic column bays
  const ribGeo = new THREE.TorusGeometry(archR - 0.12, 0.22, 10, 36, Math.PI);
  [30, 20, 10, 0, -10, -20, -30].forEach((z) => {
    const rib = new THREE.Mesh(ribGeo, corniceMat);
    rib.position.set(0, ROOM_H, z);
    scene.add(rib);
  });
  const vaultMat = new THREE.MeshStandardMaterial({
    color: 0xe2dcd0,
    roughness: 0.78,
    side: THREE.BackSide,
  });

  const vaultLeft = new THREE.Mesh(
    new THREE.CylinderGeometry(archR, archR, ROOM_L, 28, 1, true, 0, Math.PI * 0.36),
    vaultMat
  );
  vaultLeft.rotation.set(0, -Math.PI / 2, Math.PI / 2);
  vaultLeft.position.y = ROOM_H;
  scene.add(vaultLeft);

  const vaultRight = new THREE.Mesh(
    new THREE.CylinderGeometry(archR, archR, ROOM_L, 28, 1, true, Math.PI * 0.64, Math.PI * 0.36),
    vaultMat
  );
  vaultRight.rotation.set(0, -Math.PI / 2, Math.PI / 2);
  vaultRight.position.y = ROOM_H;
  scene.add(vaultRight);

  // Tympanum end caps
  const tymGeo = new THREE.CircleGeometry(archR, 32, 0, Math.PI);
  const tymMat = new THREE.MeshStandardMaterial({ color: 0xded7c8, roughness: 0.8, side: THREE.DoubleSide });
  const tymBack = new THREE.Mesh(tymGeo, tymMat);
  tymBack.position.set(0, ROOM_H, -ROOM_L / 2);
  scene.add(tymBack);
  const tymFront = new THREE.Mesh(tymGeo, tymMat);
  tymFront.position.set(0, ROOM_H, ROOM_L / 2);
  tymFront.rotation.y = Math.PI;
  scene.add(tymFront);

  // Daylight skylight glass with iron mullions
  const skyTex = MuseumTextures.createSkylightTexture();
  const skylight = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM_W * 0.48, ROOM_L * 0.96),
    new THREE.MeshBasicMaterial({ map: skyTex, color: 0xf4f9ff, side: THREE.DoubleSide })
  );
  skylight.rotation.x = Math.PI / 2;
  skylight.position.y = ROOM_H + archR * 0.9;
  scene.add(skylight);

  // Contemplation stone bench opposite Winged Victory
  createStoneBench(-4.5, -17.0);
}

function createStoneBench(x, z) {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 3.2), pedestalMat);
  top.position.y = 0.48;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  [-1.2, 1.2].forEach((lz) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.24), pedestalTrimMat);
    leg.position.set(0, 0.21, lz);
    leg.castShadow = true;
    g.add(leg);
  });

  g.add(createContactShadowMesh(1.8, 3.8, contactShadowTex, 0.52));
  g.position.set(x, 0, z);
  scene.add(g);
  navigatorCtrl.addObstacleBox(x, z, 0.65, 1.7, 0.45);
}

// 7. Museum Daylight + Warm Raking Spotlights
function setupLighting() {
  const hemi = new THREE.HemisphereLight(0xeef5ff, 0x4f473b, 0.32);
  hemi.position.set(0, 30, 0);
  scene.add(hemi);

  mainSunLight = new THREE.DirectionalLight(0xfffaf0, 0.48);
  mainSunLight.position.set(6, 28, 10);
  mainSunLight.castShadow = qualityManager.preset.shadows;
  mainSunLight.shadow.mapSize.set(qualityManager.preset.shadowMapSize, qualityManager.preset.shadowMapSize);
  mainSunLight.shadow.camera.left = -22;
  mainSunLight.shadow.camera.right = 22;
  mainSunLight.shadow.camera.top = 40;
  mainSunLight.shadow.camera.bottom = -40;
  mainSunLight.shadow.camera.near = 2;
  mainSunLight.shadow.camera.far = 55;
  mainSunLight.shadow.bias = -0.00035;
  scene.add(mainSunLight);

  // Subtle cool architectural skylight bounce points down the corridor
  [-24, 0, 24].forEach((z) => {
    const fill = new THREE.PointLight(0xf6f1e6, 3.5, 32, 1.6);
    fill.position.set(0, 10.2, z);
    scene.add(fill);
  });
}

// 8. Automatic Bounding-Box Normalization (Zero floating / clipping / scale bugs across all 11 models!)
function normalizeModelToHeight(model, targetHeight) {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const h = Math.max(size.y, 0.0001);
  const scale = targetHeight / h;

  const wrapper = new THREE.Group();
  model.scale.setScalar(scale);
  model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  wrapper.add(model);
  return wrapper;
}

function captureAndStyleMaterials(root, hasOriginalTextures) {
  const originalMats = new Map();
  root.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = qualityManager.preset.shadows;
    child.receiveShadow = true;

    if (hasOriginalTextures && child.material) {
      // Enhance preserved PBR material for realistic museum IBL lighting
      const cloned = child.material.clone();
      cloned.side = THREE.DoubleSide;
      if (cloned.roughness !== undefined) {
        cloned.roughness = Math.max(0.28, Math.min(0.82, cloned.roughness));
      }
      cloned.envMapIntensity = 0.85;
      originalMats.set(child, cloned);
    } else {
      originalMats.set(child, carraraMarbleMat);
    }

    child.material = currentMaterialMode === 'plaster' ? classicPlasterMat : originalMats.get(child);
  });
  return originalMats;
}

function applyMaterialModeToAll() {
  for (const rec of sculptureRecords.values()) {
    if (!rec.activeModel || !rec.originalMats) continue;
    rec.activeModel.traverse((child) => {
      if (!child.isMesh) return;
      child.material =
        currentMaterialMode === 'plaster'
          ? classicPlasterMat
          : rec.originalMats.get(child) || carraraMarbleMat;
    });
  }
}

// 9. Load All 11 Sculptures (Colonnade #1 + 10 Curated Exhibits #2–#11) with Progressive LOD!
function createPedestal(cfg, exhibit) {
  const group = new THREE.Group();
  const { w, h, d } = cfg;

  // Lower plinth molding
  const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 0.14, d + 0.18), pedestalTrimMat);
  base.position.y = 0.07;
  base.receiveShadow = true;
  group.add(base);

  // Main shaft
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h - 0.22, d), pedestalMat);
  body.position.y = 0.14 + (h - 0.22) / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Top cap molding
  const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.08, d + 0.14), pedestalTrimMat);
  cap.position.y = h - 0.04;
  cap.receiveShadow = true;
  group.add(cap);

  // Brass curatorial nameplate on front face (oriented toward center aisle)
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.03), brassPlaqueMat);
  if (exhibit.placement.x > 0.5) {
    plaque.position.set(-w / 2 - 0.01, h * 0.72, 0);
    plaque.rotation.y = -Math.PI / 2;
  } else if (exhibit.placement.x < -0.5) {
    plaque.position.set(w / 2 + 0.01, h * 0.72, 0);
    plaque.rotation.y = Math.PI / 2;
  } else {
    plaque.position.set(0, h * 0.72, d / 2 + 0.01);
  }
  group.add(plaque);

  // Baked AO Contact Shadow
  group.add(createContactShadowMesh(w + 1.1, d + 1.1, contactShadowTex, 0.58));

  return group;
}

async function loadAllSculptures() {
  const totalTasks = SCULPTURE_EXHIBITS.length + 1; // 10 exhibits + 1 ionic colonnade
  let doneTasks = 0;

  const markStep = () => {
    doneTasks++;
    ui.setLoadProgress(doneTasks / totalTasks, `${t('loadingAssets')} (${doneTasks}/${totalTasks})`);
    if (doneTasks >= totalTasks) {
      ui.markReady();
      // Start progressive background upgrade to HIGH LOD on High quality preset
      if (qualityManager.preset.modelLod === 'high') {
        upgradeAllSculpturesToHigh();
      }
    }
  };

  // A. Asset #1: Ionic Column Colonnade (14 classical columns framing the corridor)
  const colUrl = qualityManager.preset.modelLod === 'low' ? IONIC_COLUMN_ASSET.lowUrl : IONIC_COLUMN_ASSET.highUrl;
  gltfLoader.load(
    colUrl,
    (gltf) => {
      const normalizedCol = normalizeModelToHeight(gltf.scene, ROOM_H - 0.4);
      normalizedCol.traverse((c) => {
        if (c.isMesh) {
          c.castShadow = qualityManager.preset.shadows;
          c.receiveShadow = true;
          c.material = galleryWallMat;
        }
      });

      const columnZ = [30, 20, 10, 0, -10, -20, -30];
      columnZ.forEach((z) => {
        [-7.8, 7.8].forEach((x) => {
          const col = normalizedCol.clone();
          col.position.set(x, 0, z);
          scene.add(col);

          const shadow = createContactShadowMesh(2.8, 2.8, contactShadowTex, 0.5);
          shadow.position.set(x, 0.008, z);
          scene.add(shadow);

          navigatorCtrl.addObstacleBox(x, z, 0.85, 0.85, 0.45);
        });
      });
      markStep();
    },
    undefined,
    (err) => {
      console.error('Failed loading ionic column:', err);
      markStep();
    }
  );

  // B. Assets #2–#11: All 10 Exhibition Sculptures (always fast LOW first for instant start!)
  SCULPTURE_EXHIBITS.forEach((ex) => {
    const { x, z, rotY, targetHeight, pedestal, wallMounted, mountY } = ex.placement;
    const exhibitRoot = new THREE.Group();
    exhibitRoot.position.set(x, 0, z);
    scene.add(exhibitRoot);

    let mountBaseY = 0;
    if (pedestal) {
      exhibitRoot.add(createPedestal(pedestal, ex));
      mountBaseY = pedestal.h;
      navigatorCtrl.addObstacleBox(x, z, pedestal.w / 2, pedestal.d / 2, 0.55);
    } else if (wallMounted) {
      mountBaseY = mountY || 1.65;
    }

    // Anchor where the normalized sculpture sits
    const anchor = new THREE.Group();
    anchor.position.set(0, mountBaseY, 0);
    anchor.rotation.y = rotY;
    exhibitRoot.add(anchor);

    // Register clickable exhibit hitbox (invisible comfortable bounding cylinder/box + mesh)
    navigatorCtrl.registerInteractable(exhibitRoot, ex);

    // Compute exact Best Viewing Angle world coordinates
    ex._viewPos = new THREE.Vector3(x + ex.viewOffset.x, 1.68, z + ex.viewOffset.z);
    ex._lookTarget = new THREE.Vector3(x, ex.viewOffset.lookY, z);

    // Dramatic warm museum raking spotlight (3200K contrast against dim ambient)
    const spot = new THREE.SpotLight(0xffe6bc, 88, 26, Math.PI / 7.2, 0.45, 1.4);
    const spotOffsetX = x > 1 ? -2.2 : x < -1 ? 2.2 : 0;
    const spotOffsetZ = x === 0 ? 2.6 : 0;
    spot.position.set(x + spotOffsetX, ROOM_H - 0.6, z + spotOffsetZ);
    const spotTarget = new THREE.Object3D();
    spotTarget.position.set(x, mountBaseY + targetHeight * 0.52, z);
    scene.add(spotTarget);
    spot.target = spotTarget;
    spot.castShadow = false;
    spot.visible = qualityManager.preset.enableAccentSpots;
    scene.add(spot);
    accentSpotlights.push(spot);

    const record = {
      exhibit: ex,
      exhibitRoot,
      anchor,
      activeModel: null,
      originalMats: null,
      currentLod: null,
      upgrading: false,
      worldPos: new THREE.Vector3(x, mountBaseY + targetHeight * 0.5, z),
    };
    sculptureRecords.set(ex.id, record);

    // Load ultra-fast LOW LOD first (all 10 combined = 3.6 MB!)
    loadSculptureLod(record, 'low', markStep);
  });
}

function loadSculptureLod(record, lod, onDone) {
  if (record.currentLod === lod || record.upgrading) {
    if (onDone) onDone();
    return;
  }
  record.upgrading = true;
  const ex = record.exhibit;
  const url = lod === 'high' ? ex.highUrl : ex.lowUrl;

  gltfLoader.load(
    url,
    (gltf) => {
      const normalized = normalizeModelToHeight(gltf.scene, ex.placement.targetHeight);
      const originalMats = captureAndStyleMaterials(normalized, ex.hasOriginalTextures);

      // Swap cleanly without visual blink
      if (record.activeModel) {
        record.anchor.remove(record.activeModel);
        disposeHierarchy(record.activeModel);
      }
      record.anchor.add(normalized);
      record.activeModel = normalized;
      record.originalMats = originalMats;
      record.currentLod = lod;
      record.upgrading = false;

      if (onDone) onDone();
    },
    undefined,
    (err) => {
      console.error(`Failed loading ${ex.slug} (${lod}):`, err);
      record.upgrading = false;
      if (onDone) onDone();
    }
  );
}

function disposeHierarchy(obj) {
  obj.traverse((child) => {
    if (child.isMesh) {
      if (child.geometry) child.geometry.dispose();
    }
  });
}

function upgradeAllSculpturesToHigh() {
  let idx = 0;
  for (const rec of sculptureRecords.values()) {
    if (rec.currentLod !== 'high') {
      setTimeout(() => loadSculptureLod(rec, 'high'), idx * 240);
      idx++;
    }
  }
}

// Proximity-based LOD streaming for Medium quality tier (upgrades nearby sculptures within 16m!)
let lastProximityCheck = 0;
function checkProximityLod(now) {
  if (qualityManager.preset.modelLod !== 'proximity') return;
  if (now - lastProximityCheck < 900) return;
  lastProximityCheck = now;

  for (const rec of sculptureRecords.values()) {
    if (rec.currentLod === 'high' || rec.upgrading) continue;
    const dist = camera.position.distanceTo(rec.worldPos);
    if (dist < 16.5) {
      loadSculptureLod(rec, 'high');
      break; // Stream one at a time to avoid frame hitching
    }
  }
}

function focusSculpture(exhibit, openDrawer = true) {
  navigatorCtrl.flyTo(exhibit._viewPos, exhibit._lookTarget, 1.15);
  if (openDrawer) ui.openExhibit(exhibit);
  // Immediately stream High-res mesh when the visitor inspects this sculpture!
  const rec = sculptureRecords.get(exhibit.id);
  if (rec && rec.currentLod !== 'high' && qualityManager.activeTier !== 'low') {
    loadSculptureLod(rec, 'high');
  }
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
  floorTextures.forEach((tex) => {
    tex.anisotropy = aniso;
    tex.needsUpdate = true;
  });

  // Update shadow casting on meshes
  for (const rec of sculptureRecords.values()) {
    if (rec.activeModel) {
      rec.activeModel.traverse((c) => {
        if (c.isMesh) c.castShadow = preset.shadows;
      });
    }
  }

  if (preset.modelLod === 'high') {
    upgradeAllSculpturesToHigh();
  }
  ui.applyLanguage();
}

// 10. Assemble & Animate
buildArchitecture();
setupLighting();
loadAllSculptures();

dustPoints = createAtmosphericDust({ width: ROOM_W - 4, height: ROOM_H - 1, length: ROOM_L - 8 }, 140, 0xfff8e7);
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
  const now = performance.now();

  navigatorCtrl.update(delta, elapsed);
  updateAtmosphericDust(dustPoints, elapsed);
  checkProximityLod(now);
  qualityManager.tick(now);
  renderer.render(scene, camera);
}

animate();
