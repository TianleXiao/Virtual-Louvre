import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup,
  draco,
  prune,
  simplify,
  textureCompress,
  weld,
} from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_DIR = path.resolve(__dirname, '..');
const SRC_ROOT = path.join(REPO_DIR, 'sculpture');
const OUT_DIR = path.join(REPO_DIR, 'assets', 'sculptures');
fs.mkdirSync(OUT_DIR, { recursive: true });

await MeshoptSimplifier.ready;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
  });

const SCULPTURES = [
  { id: 1, slug: 'ionic-column', file: 'scene.gltf', highRatio: 0.75, lowRatio: 0.25, highTex: 1024, lowTex: 512 },
  { id: 2, slug: 'venus-de-milo', file: 'venus.gltf', highRatio: 0.65, lowRatio: 0.16, highTex: 1024, lowTex: 512 },
  { id: 3, slug: 'nike-of-samothrace', file: 'nike_of_samothrace.gltf', highRatio: 0.45, lowRatio: 0.12, highTex: 1024, lowTex: 512 },
  { id: 4, slug: 'parthenon-frieze', file: 'parthenon_frieze.gltf', highRatio: 0.42, lowRatio: 0.12, highTex: 1024, lowTex: 512 },
  { id: 5, slug: 'david', file: 'David.gltf', highRatio: 0.55, lowRatio: 0.15, highTex: 1024, lowTex: 512 },
  { id: 6, slug: 'laocoon', file: 'scene.gltf', highRatio: 0.85, lowRatio: 0.28, highTex: 1536, lowTex: 512 },
  { id: 7, slug: 'athena-pergamon', file: 'scene.gltf', highRatio: 0.35, lowRatio: 0.10, highTex: 1024, lowTex: 512 },
  { id: 8, slug: 'discobolus', file: 'scene.gltf', highRatio: 0.70, lowRatio: 0.20, highTex: 1024, lowTex: 512 },
  { id: 9, slug: 'the-thinker', file: 'scene.gltf', highRatio: 0.85, lowRatio: 0.28, highTex: 1536, lowTex: 512 },
  { id: 10, slug: 'the-kiss', file: 'scene.gltf', highRatio: 0.60, lowRatio: 0.16, highTex: 1024, lowTex: 512 },
  { id: 11, slug: 'classical-bust', file: 'scene.gltf', highRatio: 0.25, lowRatio: 0.08, highTex: 1024, lowTex: 512 },
];

function countTriangles(doc) {
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      if (idx) tris += idx.getCount() / 3;
      else if (prim.getAttribute('POSITION')) tris += prim.getAttribute('POSITION').getCount() / 3;
    }
  }
  return Math.round(tris);
}

const manifest = [];

for (const item of SCULPTURES) {
  const inputPath = path.join(SRC_ROOT, String(item.id), item.file);
  if (!fs.existsSync(inputPath)) {
    console.warn(`Skip missing source: ${inputPath}`);
    continue;
  }

  const highDoc = await io.read(inputPath);
  const rawTris = countTriangles(highDoc);
  const hasTextures = highDoc.getRoot().listTextures().length > 0;
  const hasColorTex = highDoc.getRoot().listMaterials().some((m) => Boolean(m.getBaseColorTexture()));

  await highDoc.transform(
    dedup(),
    weld({ tolerance: 0.0001 }),
    ...(item.highRatio < 0.99 && rawTris > 60000
      ? [simplify({ simplifier: MeshoptSimplifier, ratio: item.highRatio, error: 0.002 })]
      : []),
    ...(hasTextures
      ? [textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [item.highTex, item.highTex], quality: 84 })]
      : []),
    prune(),
    draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 })
  );

  const highTris = countTriangles(highDoc);
  const highOut = path.join(OUT_DIR, `${item.slug}-high.glb`);
  await io.write(highOut, highDoc);
  const highSize = fs.statSync(highOut).size;

  const lowDoc = await io.read(inputPath);
  await lowDoc.transform(
    dedup(),
    weld({ tolerance: 0.0005 }),
    ...(rawTris > 12000
      ? [simplify({ simplifier: MeshoptSimplifier, ratio: item.lowRatio, error: 0.01 })]
      : []),
    ...(hasTextures
      ? [textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [item.lowTex, item.lowTex], quality: 75 })]
      : []),
    prune(),
    draco({ method: 'edgebreaker', quantizePosition: 12, quantizeNormal: 8, quantizeTexcoord: 10 })
  );

  const lowTris = countTriangles(lowDoc);
  const lowOut = path.join(OUT_DIR, `${item.slug}-low.glb`);
  await io.write(lowOut, lowDoc);
  const lowSize = fs.statSync(lowOut).size;

  manifest.push({
    id: item.id,
    slug: item.slug,
    rawTris,
    highTris,
    lowTris,
    highBytes: highSize,
    lowBytes: lowSize,
    hasTextures,
    hasColorTex,
    highUrl: `assets/sculptures/${item.slug}-high.glb`,
    lowUrl: `assets/sculptures/${item.slug}-low.glb`,
  });
}

fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('Optimization complete.');
