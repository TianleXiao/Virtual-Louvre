# Virtual Louvre — Adaptive WebGL Museum Experience

A lightweight, hardware-adaptive, high-fidelity virtual museum built with **Three.js (0.170)** and **Draco + Meshopt LOD** streaming. Designed to deliver near-realistic gallery immersion across desktop GPUs, integrated laptops, and mobile phones—with zero external CDN dependencies and full Cloudflare Pages compatibility (all assets well under 25 MiB).

## Galleries

- **Lobby ([index.html](index.html))**: Bilingual (中文 / EN) museum entrance with automatic device hardware calibration and quality preset selection.
- **Grande Galerie ([grand-gallery.html](grand-gallery.html))**: Venetian crimson damask walls, Versailles herringbone parquet, Parisian skylights, and 10 locally hosted HD/SD WebP masterpieces with 3D gilded frames, museum glass, brass plaques, and a **5× Deep Zoom brushwork inspector**.
- **Galerie des Plâtres ([sculpture-gallery.html](sculpture-gallery.html))**: Vaulted classical sculpture hall featuring **all 11 restored 3D assets** (14 Ionic columns + 10 exhibition sculptures including *Venus de Milo*, *Winged Victory of Samothrace*, *David*, *Laocoön*, *Discobolus*, *The Thinker*, *The Kiss*, *Parthenon Frieze*, *Athena Pergamon Altar*, and *Classical Marble Bust*), progressive Low→High Draco LOD streaming, and one-click **Authentic PBR / Classic Plaster** material switching.

## Key Capabilities

- **Multi-Device Adaptive Quality & DRS**: Automatic hardware profiling (`High` / `Medium` / `Low`) + live rolling FPS Dynamic Resolution Scaling + baked AO contact shadow decals so Low-tier devices remain grounded and smooth even with real-time shadows disabled.
- **Asset Optimization Pipeline**: Compressed 368+ MB of raw glTF/PNG files into **13.28 MB** (High LOD, max single file 2.57 MB) + **3.71 MB** (Low LOD instant-start) using Draco geometry compression, Meshoptimizer simplification, and WebP textures.
- **Universal Cross-Device Navigation**: WASD / Arrow keys, mouse drag-to-look, optional PointerLock FPS mode (`F`), click-on-floor smooth walking, click-on-artwork Best Viewing Angle glide, mobile virtual joystick, AABB wall/pedestal collision, and subtle walking head-bob.
- **Museum Authenticity & Acoustics**: PMREM `RoomEnvironment` IBL reflections, `ACESFilmicToneMapping`, cool 5500K skylight vs. warm 3200K spotlight contrast, procedural Web Audio hall reverb (`ConvolverNode`), bilingual curatorial plaques, Guided Auto-Tour, and Web Speech API Audio Guide.

## Running Locally

```bash
python -m http.server 8080
# Open http://localhost:8080/index.html
```

## License

MIT
