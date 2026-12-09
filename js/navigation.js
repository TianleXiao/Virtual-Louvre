import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

/**
 * Unified Cross-Device Museum Navigation Controller
 * - Desktop: WASD / Arrows + Mouse Drag Look + Optional PointerLock FPS ('F') + Click-to-Move + Click-to-Inspect
 * - Mobile / Touch: Virtual Left Joystick + Touch Drag Look + Tap Floor to Walk + Tap Artwork to Inspect
 * - Realism: Human eye height (1.68m), AABB wall/obstacle collision, subtle walking head-bob, smooth Best Viewing Angle glide
 */
export class MuseumNavigator {
  constructor(camera, domElement, scene, options = {}) {
    this.camera = camera;
    this.domElement = domElement;
    this.scene = scene;

    this.eyeHeight = options.eyeHeight ?? 1.68;
    this.walkSpeed = options.walkSpeed ?? 5.6;
    this.bounds = options.bounds || { minX: -10.5, maxX: 10.5, minZ: -33.5, maxZ: 33.5 };
    this.obstacles = []; // Array of { minX, maxX, minZ, maxZ }
    this.interactables = []; // Array of { mesh, exhibit }
    this.floorMesh = null;

    this.onSelectExhibit = options.onSelectExhibit || (() => {});
    this.onHoverExhibit = options.onHoverExhibit || (() => {});
    this.onPointerLockChange = options.onPointerLockChange || (() => {});
    this.onWalkStateChange = options.onWalkStateChange || (() => {});

    this.enabled = false;
    this.pointerControls = new PointerLockControls(camera, domElement);
    this.camera.rotation.order = 'YXZ';

    // Euler state for non-pointerlock drag look
    this.yaw = camera.rotation.y;
    this.pitch = camera.rotation.x;

    // Keyboard & joystick inputs
    this.keys = { forward: false, backward: false, left: false, right: false };
    this.joyInput = { x: 0, y: 0 };
    this.velocity = new THREE.Vector3();

    // Drag / tap detection
    this.isPointerDown = false;
    this.pointerMoved = false;
    this.pointerDownPos = { x: 0, y: 0 };
    this.lastPointerPos = { x: 0, y: 0 };
    this.activeLookPointerId = null;

    // Click-to-move target
    this.walkTarget = null;
    this.floorMarker = this._createFloorMarker();
    this.scene.add(this.floorMarker);

    // Smooth cinematic camera glide (Best Viewing Angle)
    this.glide = null;

    // Subtle human walking head-bob
    this.bobPhase = 0;
    this.enableHeadBob = true;

    // Raycaster
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 42;
    this.ndc = new THREE.Vector2();
    this.hoveredExhibit = null;

    this._bindEvents();
    this._setupTouchJoystick();
  }

  _createFloorMarker() {
    const group = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.24, 0.34, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe6c45a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);

    const dotGeo = new THREE.CircleGeometry(0.08, 20);
    const dot = new THREE.Mesh(dotGeo, ringMat.clone());
    dot.rotation.x = -Math.PI / 2;
    group.add(dot);

    group.position.y = 0.025;
    group.visible = false;
    return group;
  }

  setFloor(mesh) {
    this.floorMesh = mesh;
  }

  addObstacleBox(centerX, centerZ, halfW, halfD, margin = 0.55) {
    this.obstacles.push({
      minX: centerX - halfW - margin,
      maxX: centerX + halfW + margin,
      minZ: centerZ - halfD - margin,
      maxZ: centerZ + halfD + margin,
    });
  }

  registerInteractable(object3D, exhibit) {
    object3D.userData.exhibit = exhibit;
    this.interactables.push(object3D);
  }

  enable(showTouchControls = false) {
    this.enabled = true;
    this.syncEulerFromCamera();
    if (showTouchControls || this._isTouchDevice()) {
      const joy = document.getElementById('touch-joystick');
      if (joy) joy.classList.add('visible');
    }
  }

  _isTouchDevice() {
    return ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  }

  syncEulerFromCamera() {
    const euler = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.yaw = euler.y;
    this.pitch = euler.x;
  }

  togglePointerLock() {
    if (document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
    if (this.pointerControls.isLocked) {
      this.pointerControls.unlock();
    } else {
      this.glide = null;
      this.walkTarget = null;
      this.floorMarker.visible = false;
      this.pointerControls.lock();
    }
  }

  get isLocked() {
    return this.pointerControls.isLocked;
  }

  /**
   * Smoothly glide camera to a curated Best Viewing Angle
   */
  flyTo(targetPos, lookAtPos, duration = 1.15, onComplete = null) {
    if (this.pointerControls.isLocked) {
      this.pointerControls.unlock();
    }
    this.walkTarget = null;
    this.floorMarker.visible = false;

    const endPos = targetPos.clone();
    endPos.y = this.eyeHeight;
    this._clampPosition(endPos);

    const dummyCam = new THREE.PerspectiveCamera();
    dummyCam.position.copy(endPos);
    dummyCam.lookAt(lookAtPos);

    this.glide = {
      startPos: this.camera.position.clone(),
      endPos,
      startQuat: this.camera.quaternion.clone(),
      endQuat: dummyCam.quaternion.clone(),
      elapsed: 0,
      duration,
      onComplete,
    };
  }

  _bindEvents() {
    this.pointerControls.addEventListener('lock', () => {
      this.onPointerLockChange(true);
    });
    this.pointerControls.addEventListener('unlock', () => {
      this.syncEulerFromCamera();
      this.onPointerLockChange(false);
    });

    document.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (!this.pointerControls.isLocked && e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
      const k = (e.key || '').toLowerCase();
      if (e.code === 'KeyW' || e.code === 'ArrowUp' || k === 'w') { this.keys.forward = true; this._cancelAutoMove(); }
      else if (e.code === 'KeyA' || e.code === 'ArrowLeft' || k === 'a') { this.keys.left = true; this._cancelAutoMove(); }
      else if (e.code === 'KeyS' || e.code === 'ArrowDown' || k === 's') { this.keys.backward = true; this._cancelAutoMove(); }
      else if (e.code === 'KeyD' || e.code === 'ArrowRight' || k === 'd') { this.keys.right = true; this._cancelAutoMove(); }
      else if ((e.code === 'KeyF' || k === 'f') && !this._isTouchDevice()) { this.togglePointerLock(); }
    });

    document.addEventListener('keyup', (e) => {
      const k = (e.key || '').toLowerCase();
      if (e.code === 'KeyW' || e.code === 'ArrowUp' || k === 'w') this.keys.forward = false;
      else if (e.code === 'KeyA' || e.code === 'ArrowLeft' || k === 'a') this.keys.left = false;
      else if (e.code === 'KeyS' || e.code === 'ArrowDown' || k === 's') this.keys.backward = false;
      else if (e.code === 'KeyD' || e.code === 'ArrowRight' || k === 'd') this.keys.right = false;
    });

    window.addEventListener('blur', () => {
      this.keys.forward = this.keys.backward = this.keys.left = this.keys.right = false;
    });

    // Unified Pointer Events on Canvas (Drag to Look + Tap/Click Floor or Artwork)
    this.domElement.addEventListener('pointerdown', (e) => {
      if (!this.enabled || this.pointerControls.isLocked) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.isPointerDown = true;
      this.pointerMoved = false;
      this.activeLookPointerId = e.pointerId;
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.lastPointerPos = { x: e.clientX, y: e.clientY };
      this.domElement.classList.add('dragging');
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.enabled) return;

      if (this.isPointerDown && e.pointerId === this.activeLookPointerId && !this.pointerControls.isLocked) {
        const rawDx = e.clientX - this.lastPointerPos.x;
        const rawDy = e.clientY - this.lastPointerPos.y;
        this.lastPointerPos = { x: e.clientX, y: e.clientY };

        // Clamp per-event delta to prevent sudden angle snaps on pointer re-entry or high-DPI spikes
        const dx = Math.max(-80, Math.min(80, rawDx));
        const dy = Math.max(-80, Math.min(80, rawDy));

        if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 5) {
          this.pointerMoved = true;
          this.glide = null;
        }

        const sensitivity = e.pointerType === 'touch' ? 0.0042 : 0.0026;
        this.yaw -= dx * sensitivity;
        this.pitch = Math.max(-Math.PI * 0.36, Math.min(Math.PI * 0.36, this.pitch - dy * sensitivity));
        this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      } else if (!this.pointerControls.isLocked && e.pointerType === 'mouse') {
        this._updateHover(e.clientX, e.clientY);
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (!this.enabled) return;
      if (e.pointerId === this.activeLookPointerId) {
        const wasTap = this.isPointerDown && !this.pointerMoved;
        this.isPointerDown = false;
        this.activeLookPointerId = null;
        this.domElement.classList.remove('dragging');

        if (wasTap && !this.pointerControls.isLocked) {
          this._handleTap(e.clientX, e.clientY);
        }
      }
    });

    // Guard against Chrome/Windows PointerLock movementX/Y spike bug
    document.addEventListener('mousemove', (e) => {
      if (this.pointerControls.isLocked && (Math.abs(e.movementX) > 120 || Math.abs(e.movementY) > 120)) {
        e.stopImmediatePropagation();
      }
    }, true);

    // Click while in PointerLock FPS mode -> inspect center crosshair exhibit
    this.domElement.addEventListener('click', () => {
      if (!this.enabled || !this.pointerControls.isLocked) return;
      const hit = this._raycastInteractables(0, 0);
      if (hit) {
        this.onSelectExhibit(hit);
      }
    });
  }

  _setupTouchJoystick() {
    const base = document.getElementById('touch-joystick');
    const knob = document.getElementById('touch-knob');
    if (!base || !knob) return;

    let activeId = null;
    const maxDist = 36;

    const updateStick = (clientX, clientY) => {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxDist) {
        dx = (dx / dist) * maxDist;
        dy = (dy / dist) * maxDist;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.joyInput.x = dx / maxDist;
      this.joyInput.y = -dy / maxDist;
      this._cancelAutoMove();
    };

    base.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      activeId = e.pointerId;
      base.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });

    base.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeId) return;
      e.stopPropagation();
      updateStick(e.clientX, e.clientY);
    });

    const release = (e) => {
      if (e.pointerId !== activeId) return;
      activeId = null;
      this.joyInput.x = 0;
      this.joyInput.y = 0;
      knob.style.transform = 'translate(0px, 0px)';
    };
    base.addEventListener('pointerup', release);
    base.addEventListener('pointercancel', release);
  }

  _cancelAutoMove() {
    this.glide = null;
    if (this.walkTarget) {
      this.walkTarget = null;
      this.floorMarker.visible = false;
    }
  }

  _getNdc(clientX, clientY) {
    const rect = this.domElement.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    return this.ndc;
  }

  _findExhibitInAncestors(obj) {
    let cur = obj;
    while (cur) {
      if (cur.userData && cur.userData.exhibit) return cur.userData.exhibit;
      cur = cur.parent;
    }
    return null;
  }

  _raycastInteractables(ndcX, ndcY) {
    this.raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactables, true);
    for (const h of hits) {
      const exhibit = this._findExhibitInAncestors(h.object);
      if (exhibit) return exhibit;
    }
    return null;
  }

  _updateHover(clientX, clientY) {
    const ndc = this._getNdc(clientX, clientY);
    const hit = this._raycastInteractables(ndc.x, ndc.y);
    if (hit !== this.hoveredExhibit) {
      this.hoveredExhibit = hit;
      this.domElement.classList.toggle('hover-interact', Boolean(hit));
      this.onHoverExhibit(hit);
    }
  }

  _handleTap(clientX, clientY) {
    const ndc = this._getNdc(clientX, clientY);
    const exhibit = this._raycastInteractables(ndc.x, ndc.y);
    if (exhibit) {
      this.onSelectExhibit(exhibit);
      return;
    }

    if (this.floorMesh) {
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObject(this.floorMesh, false);
      if (hits.length > 0 && hits[0].distance < 36) {
        const pt = hits[0].point.clone();
        pt.y = this.eyeHeight;
        this._clampPosition(pt);
        this.walkTarget = pt;
        this.floorMarker.position.set(pt.x, 0.025, pt.z);
        this.floorMarker.visible = true;
      }
    }
  }

  _clampPosition(pos) {
    pos.x = Math.max(this.bounds.minX, Math.min(this.bounds.maxX, pos.x));
    pos.z = Math.max(this.bounds.minZ, Math.min(this.bounds.maxZ, pos.z));

    for (const box of this.obstacles) {
      if (pos.x > box.minX && pos.x < box.maxX && pos.z > box.minZ && pos.z < box.maxZ) {
        const dLeft = Math.abs(pos.x - box.minX);
        const dRight = Math.abs(box.maxX - pos.x);
        const dFront = Math.abs(pos.z - box.minZ);
        const dBack = Math.abs(box.maxZ - pos.z);
        const m = Math.min(dLeft, dRight, dFront, dBack);
        if (m === dLeft) pos.x = box.minX;
        else if (m === dRight) pos.x = box.maxX;
        else if (m === dFront) pos.z = box.minZ;
        else pos.z = box.maxZ;
      }
    }
  }

  update(delta, elapsed) {
    if (!this.enabled) return;
    const dt = Math.min(delta, 0.08);

    // 1. Crosshair hover detection when PointerLocked
    if (this.pointerControls.isLocked) {
      const hit = this._raycastInteractables(0, 0);
      if (hit !== this.hoveredExhibit) {
        this.hoveredExhibit = hit;
        this.onHoverExhibit(hit);
      }
    }

    // 2. Smooth cinematic fly-to glide
    if (this.glide) {
      this.glide.elapsed += dt;
      const rawT = Math.min(1, this.glide.elapsed / this.glide.duration);
      const ease = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
      this.camera.position.lerpVectors(this.glide.startPos, this.glide.endPos, ease);
      this.camera.quaternion.slerpQuaternions(this.glide.startQuat, this.glide.endQuat, ease);
      this.syncEulerFromCamera();
      this.onWalkStateChange(rawT < 0.92);

      if (rawT >= 1) {
        const done = this.glide.onComplete;
        this.glide = null;
        this.onWalkStateChange(false);
        if (done) done();
      }
      return;
    }

    // 3. Click-to-move walking
    if (this.walkTarget) {
      const dx = this.walkTarget.x - this.camera.position.x;
      const dz = this.walkTarget.z - this.camera.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.22) {
        this.walkTarget = null;
        this.floorMarker.visible = false;
        this.onWalkStateChange(false);
      } else {
        const step = Math.min(dist, this.walkSpeed * 1.15 * dt);
        this.camera.position.x += (dx / dist) * step;
        this.camera.position.z += (dz / dist) * step;
        this._clampPosition(this.camera.position);
        this._applyHeadBob(dt, true);
        this.onWalkStateChange(true);

        // Pulse floor marker
        const pulse = 1 + Math.sin(elapsed * 6) * 0.12;
        this.floorMarker.scale.set(pulse, 1, pulse);
        return;
      }
    }

    // 4. Manual WASD + Joystick movement
    const inputForward = (Number(this.keys.forward) - Number(this.keys.backward)) + this.joyInput.y;
    const inputRight = (Number(this.keys.right) - Number(this.keys.left)) + this.joyInput.x;
    const hasInput = Math.abs(inputForward) > 0.05 || Math.abs(inputRight) > 0.05;

    const damping = Math.exp(-10 * dt);
    this.velocity.multiplyScalar(damping);

    if (hasInput) {
      const forward = new THREE.Vector3();
      this.camera.getWorldDirection(forward);
      forward.y = 0;
      forward.normalize();

      const right = new THREE.Vector3().crossVectors(forward, THREE.Object3D.DEFAULT_UP).normalize();
      const moveVec = new THREE.Vector3()
        .addScaledVector(forward, inputForward)
        .addScaledVector(right, inputRight);
      if (moveVec.lengthSq() > 1) moveVec.normalize();

      this.velocity.lerp(moveVec.multiplyScalar(this.walkSpeed), 1 - Math.exp(-14 * dt));
    }

    const speedMag = Math.hypot(this.velocity.x, this.velocity.z);
    if (speedMag > 0.04) {
      this.camera.position.x += this.velocity.x * dt;
      this.camera.position.z += this.velocity.z * dt;
      this._clampPosition(this.camera.position);
      this._applyHeadBob(dt, speedMag > 0.45);
      this.onWalkStateChange(speedMag > 0.45);
    } else {
      this._applyHeadBob(dt, false);
      this.onWalkStateChange(false);
    }
  }

  _applyHeadBob(dt, moving) {
    if (!this.enableHeadBob) {
      this.camera.position.y = this.eyeHeight;
      return;
    }
    if (moving) {
      this.bobPhase += dt * 7.8;
      const offset = Math.sin(this.bobPhase) * 0.028;
      this.camera.position.y += (this.eyeHeight + offset - this.camera.position.y) * Math.min(1, dt * 12);
    } else {
      this.camera.position.y += (this.eyeHeight - this.camera.position.y) * Math.min(1, dt * 8);
    }
  }
}
