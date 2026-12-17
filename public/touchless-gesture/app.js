import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

// MediaPipe 21-landmark anatomical bone pairs
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const LOCAL_MODEL_URL = '../mediapipe/hand_landmarker.task';
const REMOTE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// One-Euro adaptive low-pass filter to remove landmark micro-jitter while preserving fast responsiveness
class OneEuroFilter {
  constructor(minCutoff = 1.4, beta = 0.05, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }

  alpha(cutoff, dt) {
    const r = 2 * Math.PI * cutoff * dt;
    return r / (r + 1);
  }

  filter(x, tMs) {
    if (this.tPrev === null || this.xPrev === null) {
      this.xPrev = x;
      this.dxPrev = 0;
      this.tPrev = tMs;
      return x;
    }
    const dt = Math.max(0.004, Math.min(0.1, (tMs - this.tPrev) / 1000));
    this.tPrev = tMs;

    const dx = (x - this.xPrev) / dt;
    const aD = this.alpha(this.dCutoff, dt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    this.dxPrev = dxHat;

    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = this.alpha(cutoff, dt);
    const xHat = a * x + (1 - a) * this.xPrev;
    this.xPrev = xHat;
    return xHat;
  }

  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }
}

function detectSoftwareWebGL() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
    grad.addColorStop(0.55, 'rgba(2, 12, 8, 0.25)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBrushedMetalMap() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const lum = 112 + Math.floor(Math.random() * 34);
      ctx.fillStyle = `rgb(${lum},${lum},${lum})`;
      ctx.fillRect(0, y, 256, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Composite 3-10 part procedural 3D models (never a single primitive)
function buildArtifactGroup(preset, isSoftwareGl) {
  const group = new THREE.Group();
  const roughnessMap = createBrushedMetalMap();

  const obsidianMetal = new THREE.MeshStandardMaterial({
    color: 0x0d2119,
    metalness: 0.92,
    roughness: 0.24,
    roughnessMap,
  });

  const emeraldAlloy = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    metalness: 0.86,
    roughness: 0.2,
    emissive: 0x052e1f,
    emissiveIntensity: 0.45,
  });

  const platinumTrim = new THREE.MeshStandardMaterial({
    color: 0xd1fae5,
    metalness: 0.95,
    roughness: 0.14,
  });

  const crystalCoreMat = new THREE.MeshPhysicalMaterial({
    color: 0x34d399,
    metalness: 0.08,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    transmission: isSoftwareGl ? 0 : 0.72,
    transparent: isSoftwareGl,
    opacity: isSoftwareGl ? 0.78 : 1,
    ior: 1.58,
    thickness: 1.2,
    emissive: 0x064e3b,
    emissiveIntensity: 0.35,
  });

  const wireMat = new THREE.MeshBasicMaterial({
    color: 0x6ee7b7,
    wireframe: true,
    transparent: true,
    opacity: 0.42,
  });

  if (preset === 'prism') {
    // Faceted emerald crystal core + stepped metallic collar + orbital bezel + 4 beacons
    const prism = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), crystalCoreMat);
    prism.scale.set(0.95, 1.32, 0.95);
    prism.castShadow = !isSoftwareGl;
    group.add(prism);

    const innerSpark = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), emeraldAlloy);
    group.add(innerSpark);

    const wireCage = new THREE.Mesh(new THREE.OctahedronGeometry(1.12, 1), wireMat);
    wireCage.scale.set(0.96, 1.34, 0.96);
    group.add(wireCage);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.055, 20, 64), obsidianMetal);
    collar.rotation.x = Math.PI / 2;
    group.add(collar);

    const tiltRing = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.032, 16, 64), emeraldAlloy);
    tiltRing.rotation.set(Math.PI / 3, 0.4, 0);
    group.add(tiltRing);

    const nodeGeo = new THREE.OctahedronGeometry(0.11, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const node = new THREE.Mesh(nodeGeo, platinumTrim);
      node.position.set(Math.cos(a) * 1.12, 0, Math.sin(a) * 1.12);
      group.add(node);
    }
  } else if (preset === 'toroid') {
    // Sculptural torus-knot core + dual stabilizing rings + axial spindle + equatorial studs
    const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.76, 0.22, 140, 24, 2, 3), emeraldAlloy);
    knot.castShadow = !isSoftwareGl;
    group.add(knot);

    const outerCage = new THREE.Mesh(new THREE.TorusKnotGeometry(0.79, 0.24, 96, 16, 2, 3), wireMat);
    group.add(outerCage);

    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.36, 28, 28), crystalCoreMat);
    group.add(hub);

    const stabilizer = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.048, 18, 72), obsidianMetal);
    stabilizer.rotation.x = Math.PI / 2.2;
    group.add(stabilizer);

    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.35, 16), platinumTrim);
    group.add(spindle);

    const capGeo = new THREE.ConeGeometry(0.12, 0.26, 6);
    const capTop = new THREE.Mesh(capGeo, emeraldAlloy);
    capTop.position.y = 1.24;
    const capBot = new THREE.Mesh(capGeo, emeraldAlloy);
    capBot.position.y = -1.24;
    capBot.rotation.x = Math.PI;
    group.add(capTop, capBot);
  } else {
    // Default 'gyro': Multi-gimbal Quantum Gyroscope (9 distinct parts)
    const outerGimbal = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.075, 24, 80), obsidianMetal);
    outerGimbal.castShadow = !isSoftwareGl;
    group.add(outerGimbal);

    const midGimbal = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.06, 20, 72), emeraldAlloy);
    midGimbal.rotation.y = Math.PI / 3;
    midGimbal.castShadow = !isSoftwareGl;
    group.add(midGimbal);

    const innerGimbal = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.045, 18, 64), platinumTrim);
    innerGimbal.rotation.x = Math.PI / 2.4;
    group.add(innerGimbal);

    const crystalCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.46, 0), crystalCoreMat);
    crystalCore.castShadow = !isSoftwareGl;
    group.add(crystalCore);

    const coreLattice = new THREE.Mesh(new THREE.IcosahedronGeometry(0.56, 1), wireMat);
    group.add(coreLattice);

    // 4 machined gimbal pins + 4 emerald sensor beacons on outer ring
    const pinGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.28, 14);
    const beaconGeo = new THREE.OctahedronGeometry(0.11, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const pin = new THREE.Mesh(pinGeo, platinumTrim);
      pin.position.set(Math.cos(a) * 1.24, Math.sin(a) * 1.24, 0);
      pin.rotation.z = a + Math.PI / 2;
      group.add(pin);

      const beacon = new THREE.Mesh(beaconGeo, emeraldAlloy);
      beacon.position.set(Math.cos(a + Math.PI / 4) * 1.38, Math.sin(a + Math.PI / 4) * 1.38, 0);
      group.add(beacon);
    }
  }

  group.userData.roughnessMap = roughnessMap;
  return group;
}

function disposeObjectGroup(group) {
  if (!group) return;
  const disposedGeos = new Set();
  const disposedMats = new Set();
  group.traverse((child) => {
    if (child.isMesh || child.isPoints || child.isLine) {
      if (child.geometry && !disposedGeos.has(child.geometry)) {
        disposedGeos.add(child.geometry);
        child.geometry.dispose();
      }
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m && !disposedMats.has(m)) {
          disposedMats.add(m);
          m.dispose();
        }
      }
    }
  });
  if (group.userData.roughnessMap) {
    group.userData.roughnessMap.dispose();
  }
}

function classifyHand(landmarks) {
  const wrist = landmarks[0];
  const thumbTip = landmarks[4];
  const indexMcp = landmarks[5];
  const indexPip = landmarks[6];
  const indexTip = landmarks[8];
  const middleMcp = landmarks[9];
  const middlePip = landmarks[10];
  const middleTip = landmarks[12];
  const ringPip = landmarks[14];
  const ringTip = landmarks[16];
  const pinkyMcp = landmarks[17];
  const pinkyPip = landmarks[18];
  const pinkyTip = landmarks[20];

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const palmScale = Math.max(0.055, dist(wrist, middleMcp));
  const pinchRatio = dist(thumbTip, indexTip) / palmScale;

  const isExt = (tip, pip) => dist(wrist, tip) > dist(wrist, pip) * 1.12;
  const indexExt = isExt(indexTip, indexPip);
  const middleExt = isExt(middleTip, middlePip);
  const ringExt = isExt(ringTip, ringPip);
  const pinkyExt = isExt(pinkyTip, pinkyPip);
  const thumbExt = dist(wrist, thumbTip) > palmScale * 1.04;

  const extCount = [indexExt, middleExt, ringExt, pinkyExt].filter(Boolean).length;
  const fingerSpread = dist(indexTip, pinkyTip) / palmScale;

  const isClosedFist =
    extCount === 0 &&
    dist(middleTip, middleMcp) < palmScale * 0.62 &&
    dist(indexTip, indexMcp) < palmScale * 0.68;

  // Open palm = all 5 fingers clearly extended & fanned wide
  const isOpenPalm = extCount === 4 && thumbExt && fingerSpread > 1.05 && pinchRatio > 0.6;

  // Pinch thumb & index close together (not a fist) -> Zoom In
  const isPinching = !isClosedFist && pinchRatio < 0.45;

  // Spread thumb & index wide -> Zoom Out
  const isSpreading =
    !isClosedFist &&
    thumbExt &&
    indexExt &&
    ((pinchRatio > 0.96 && extCount <= 3) || pinchRatio > 1.26);

  // Wrist roll angle from index MCP to pinky MCP
  const rollAngle = Math.atan2(pinkyMcp.y - indexMcp.y, pinkyMcp.x - indexMcp.x);

  return {
    centerX: middleMcp.x,
    centerY: middleMcp.y,
    pinchRatio,
    rollAngle,
    isClosedFist,
    isOpenPalm,
    isPinching,
    isSpreading,
  };
}

function drawHandLandmarks(ctx, width, height, hands) {
  ctx.clearRect(0, 0, width, height);
  if (!hands || hands.length === 0) return;

  hands.forEach((landmarks, idx) => {
    const lineColor = idx === 0 ? 'rgba(52, 211, 153, 0.85)' : 'rgba(56, 189, 248, 0.85)';
    const dotColor = idx === 0 ? '#ECFDF5' : '#BAE6FD';
    const jointFill = idx === 0 ? '#10B981' : '#0284C7';

    ctx.lineWidth = 2;
    ctx.strokeStyle = lineColor;
    for (const [a, b] of HAND_CONNECTIONS) {
      const pA = landmarks[a];
      const pB = landmarks[b];
      ctx.beginPath();
      ctx.moveTo((1 - pA.x) * width, pA.y * height);
      ctx.lineTo((1 - pB.x) * width, pB.y * height);
      ctx.stroke();
    }

    for (let i = 0; i < landmarks.length; i++) {
      const pt = landmarks[i];
      const x = (1 - pt.x) * width;
      const y = pt.y * height;
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      ctx.beginPath();
      ctx.arc(x, y, isTip ? 4.2 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = isTip ? dotColor : jointFill;
      ctx.fill();
    }
  });
}

// DOM References
const studioRoot = document.getElementById('studio-root');
const sceneContainer = document.getElementById('scene-container');
const statusReadout = document.getElementById('status-readout');
const handsBadge = document.getElementById('hands-badge');
const errorBanner = document.getElementById('error-banner');
const errorText = document.getElementById('error-text');
const btnDismissError = document.getElementById('btn-dismiss-error');
const btnStart = document.getElementById('btn-start');
const btnStop = document.getElementById('btn-stop');
const btnPause = document.getElementById('btn-pause');
const btnReset = document.getElementById('btn-reset');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnToggleDock = document.getElementById('btn-toggle-dock');
const controlDock = document.getElementById('control-dock');
const sensitivitySlider = document.getElementById('sensitivity-slider');
const sensitivityValue = document.getElementById('sensitivity-value');
const cameraPanel = document.getElementById('camera-panel');
const cameraCaption = document.getElementById('camera-caption');
const videoEl = document.getElementById('webcam-video');
const landmarkCanvas = document.getElementById('landmark-canvas');
const presetButtons = Array.from(document.querySelectorAll('.seg-btn'));

// Application State
const DEFAULT_TARGET = {
  posX: 0,
  posY: 0,
  rotX: 0.18,
  rotY: 0.35,
  rotZ: 0,
  zoom: 1.0,
};

const targetState = { ...DEFAULT_TARGET };
const currentState = { ...DEFAULT_TARGET };

let sensitivity = 1.0;
let isPaused = false;
let isTracking = false;
let isStarting = false;
let mediaStream = null;
let handLandmarker = null;
let trackingRafId = 0;

// Anti-jitter filters
const filterX = new OneEuroFilter(1.6, 0.08);
const filterY = new OneEuroFilter(1.6, 0.08);
const filterRollDelta = new OneEuroFilter(1.6, 0.06);
const filterSpan = new OneEuroFilter(1.4, 0.05);

let baseRollAngle = null;
let baseRotZ = 0;
let prevTwoHandSpan = null;
let prevHandSample = null;
let steadyPalmSince = null;

function setStatus(text) {
  if (statusReadout) statusReadout.textContent = text;
}

function showError(msg) {
  if (errorText) errorText.textContent = msg;
  if (errorBanner) errorBanner.hidden = false;
}

function hideError() {
  if (errorBanner) errorBanner.hidden = true;
}

function setPausedState(nextPaused) {
  isPaused = nextPaused;
  if (btnPause) {
    btnPause.textContent = isPaused ? 'Resume' : 'Pause';
  }
}

function resetObjectTransform(reasonLabel = 'Reset Position & Rotation') {
  Object.assign(targetState, DEFAULT_TARGET);
  baseRollAngle = null;
  baseRotZ = 0;
  prevTwoHandSpan = null;
  filterRollDelta.reset();
  setPausedState(false);
  setStatus(reasonLabel);
}

// Initialize Three.js Studio Scene
const isSoftwareGl = detectSoftwareWebGL();
const renderer = new THREE.WebGLRenderer({
  antialias: !isSoftwareGl,
  powerPreference: 'high-performance',
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = !isSoftwareGl;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setSize(sceneContainer.clientWidth || window.innerWidth, sceneContainer.clientHeight || window.innerHeight);
sceneContainer.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07130f);
scene.fog = new THREE.FogExp2(0x07130f, 0.075);

const pmrem = new THREE.PMREMGenerator(renderer);
const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envTexture;
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(
  45,
  (sceneContainer.clientWidth || window.innerWidth) / (sceneContainer.clientHeight || window.innerHeight),
  0.1,
  100
);
camera.position.set(0, 0.2, 4.6);

// Three-point studio lighting
const hemiLight = new THREE.HemisphereLight(0xa7f3d0, 0x04120d, 0.85);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfdf8ef, 1.45);
keyLight.position.set(3.5, 5, 4.5);
if (!isSoftwareGl) {
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
}
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x10b981, 1.15);
rimLight.position.set(-4, -2, -3);
scene.add(rimLight);

// Grounding contact shadow plane beneath 3D artifact
const shadowTex = createContactShadowTexture();
const shadowGeo = new THREE.PlaneGeometry(3.4, 3.4);
const shadowMat = new THREE.MeshBasicMaterial({
  map: shadowTex,
  transparent: true,
  depthWrite: false,
  opacity: 0.72,
});
const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
shadowPlane.rotation.x = -Math.PI / 2;
shadowPlane.position.y = -1.78;
scene.add(shadowPlane);

// Ambient spatial particles
const particleCount = 130;
const pPositions = new Float32Array(particleCount * 3);
for (let i = 0; i < particleCount; i++) {
  pPositions[i * 3] = (Math.random() - 0.5) * 10;
  pPositions[i * 3 + 1] = (Math.random() - 0.5) * 7;
  pPositions[i * 3 + 2] = -1.2 - Math.random() * 5;
}
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
const pMat = new THREE.PointsMaterial({
  color: 0x34d399,
  size: 0.032,
  transparent: true,
  opacity: 0.55,
});
const particleField = new THREE.Points(pGeo, pMat);
scene.add(particleField);

// Active 3D Object Stage
const objectAnchor = new THREE.Group();
scene.add(objectAnchor);
let activeArtifact = buildArtifactGroup('gyro', isSoftwareGl);
objectAnchor.add(activeArtifact);

function switchPreset(preset) {
  objectAnchor.remove(activeArtifact);
  disposeObjectGroup(activeArtifact);
  activeArtifact = buildArtifactGroup(preset, isSoftwareGl);
  objectAnchor.add(activeArtifact);
  presetButtons.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.preset === preset);
  });
}

// WebGL Context Loss Safeguard
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  setStatus('WebGL graphics context paused by browser');
});
renderer.domElement.addEventListener('webglcontextrestored', () => {
  setStatus(isTracking ? 'Camera Active · Tracking' : 'Graphics restored');
});

if (!isSoftwareGl) {
  renderer.compile(scene, camera);
}

// Render loop with frame-rate independent exponential damping & software-WebGL pacing
let renderId = 0;
let renderDisposed = false;
const clock = new THREE.Clock();

function afterDraw(cb) {
  const gl = renderer.getContext();
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    if (renderDisposed) return;
    const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (state === gl.UNSIGNALED) {
      renderId = window.setTimeout(poll, 5);
    } else {
      if (sync) gl.deleteSync(sync);
      renderId = window.setTimeout(cb, 80);
    }
  };
  renderId = window.setTimeout(poll, 5);
}

function animateScene() {
  if (renderDisposed) return;
  const dt = Math.min(clock.getDelta(), 0.1);
  const elapsed = clock.getElapsedTime();

  const lambda = 7.5;
  currentState.posX = THREE.MathUtils.damp(currentState.posX, targetState.posX, lambda, dt);
  currentState.posY = THREE.MathUtils.damp(currentState.posY, targetState.posY, lambda, dt);
  currentState.rotX = THREE.MathUtils.damp(currentState.rotX, targetState.rotX, lambda, dt);
  currentState.rotY = THREE.MathUtils.damp(currentState.rotY, targetState.rotY, lambda, dt);
  currentState.rotZ = THREE.MathUtils.damp(currentState.rotZ, targetState.rotZ, lambda, dt);
  currentState.zoom = THREE.MathUtils.damp(currentState.zoom, targetState.zoom, lambda, dt);

  objectAnchor.position.set(currentState.posX, currentState.posY, 0);
  objectAnchor.rotation.set(currentState.rotX, currentState.rotY, currentState.rotZ);
  camera.position.z = 4.6 / currentState.zoom;

  particleField.rotation.y = elapsed * 0.025;
  renderer.render(scene, camera);

  if (isSoftwareGl) {
    afterDraw(animateScene);
  } else {
    renderId = requestAnimationFrame(animateScene);
  }
}

animateScene();

// Resize handling
function handleResize() {
  if (renderDisposed) return;
  const w = sceneContainer.clientWidth || window.innerWidth;
  const h = sceneContainer.clientHeight || window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
window.addEventListener('resize', handleResize);

// Touch & Mouse Pointer Fallback Controls
const activePointers = new Map();
let prevPinchDist = null;
let prevPinchAngle = null;
let lastTapAt = 0;

sceneContainer.addEventListener('pointerdown', (e) => {
  sceneContainer.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const now = Date.now();
  if (activePointers.size === 1 && now - lastTapAt < 280) {
    resetObjectTransform('Double-tap · Reset');
  }
  lastTapAt = now;
});

sceneContainer.addEventListener('pointermove', (e) => {
  if (!activePointers.has(e.pointerId) || isPaused) return;
  const prev = activePointers.get(e.pointerId);
  const dx = e.clientX - prev.x;
  const dy = e.clientY - prev.y;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 1) {
    if (e.shiftKey) {
      targetState.rotZ = THREE.MathUtils.clamp(
        targetState.rotZ - dx * 0.006 * sensitivity,
        -Math.PI,
        Math.PI
      );
      setStatus('Pointer · Rolling Object');
    } else {
      targetState.rotY += dx * 0.008 * sensitivity;
      targetState.rotX = THREE.MathUtils.clamp(
        targetState.rotX + dy * 0.007 * sensitivity,
        -Math.PI * 0.85,
        Math.PI * 0.85
      );
      if (!isTracking) setStatus('Touch / Mouse Control Active');
    }
  } else if (activePointers.size === 2) {
    const pts = Array.from(activePointers.values());
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
    if (prevPinchDist !== null) {
      targetState.zoom = THREE.MathUtils.clamp(
        targetState.zoom + (dist - prevPinchDist) * 0.005 * sensitivity,
        0.55,
        2.6
      );
    }
    if (prevPinchAngle !== null) {
      let dAngle = angle - prevPinchAngle;
      if (dAngle > Math.PI) dAngle -= Math.PI * 2;
      if (dAngle < -Math.PI) dAngle += Math.PI * 2;
      targetState.rotZ = THREE.MathUtils.clamp(targetState.rotZ - dAngle, -Math.PI, Math.PI);
    }
    prevPinchDist = dist;
    prevPinchAngle = angle;
  }
});

function clearPointer(e) {
  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) {
    prevPinchDist = null;
    prevPinchAngle = null;
  }
}
sceneContainer.addEventListener('pointerup', clearPointer);
sceneContainer.addEventListener('pointercancel', clearPointer);

sceneContainer.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (isPaused) return;
    targetState.zoom = THREE.MathUtils.clamp(
      targetState.zoom - e.deltaY * 0.0012 * sensitivity,
      0.55,
      2.6
    );
  },
  { passive: false }
);

// Stop Camera & Cleanup MediaPipe Tracking
function stopTracking() {
  if (trackingRafId) {
    cancelAnimationFrame(trackingRafId);
    trackingRafId = 0;
  }
  if (mediaStream) {
    for (const track of mediaStream.getTracks()) {
      track.stop();
    }
    mediaStream = null;
  }
  if (videoEl) {
    videoEl.srcObject = null;
  }
  if (handLandmarker) {
    try {
      handLandmarker.close();
    } catch {
      // Ignore cleanup error
    }
    handLandmarker = null;
  }
  const ctx = landmarkCanvas?.getContext('2d');
  if (ctx && landmarkCanvas) {
    ctx.clearRect(0, 0, landmarkCanvas.width, landmarkCanvas.height);
  }

  isTracking = false;
  isStarting = false;
  filterX.reset();
  filterY.reset();
  filterRollDelta.reset();
  filterSpan.reset();
  baseRollAngle = null;
  prevTwoHandSpan = null;
  prevHandSample = null;
  steadyPalmSince = null;

  if (btnStart) btnStart.disabled = false;
  if (btnStop) btnStop.disabled = true;
  if (cameraPanel) cameraPanel.classList.add('is-hidden');
  if (handsBadge) handsBadge.textContent = '0 Hands';
  if (cameraCaption) cameraCaption.textContent = 'Hands: 0 · Stopped';
  setStatus('Tracking Stopped · Touch / Mouse Active');
}

// Start Camera & MediaPipe Hand Landmarker ONLY after user interaction
async function startTracking() {
  if (isTracking || isStarting) return;
  isStarting = true;
  hideError();
  if (btnStart) btnStart.disabled = true;
  setStatus('Requesting camera permission…');

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera API is unavailable in this browser or context.');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    mediaStream = stream;
    videoEl.muted = true;
    videoEl.playsInline = true;
    videoEl.setAttribute('playsinline', '');
    videoEl.srcObject = stream;
    await videoEl.play();

    setStatus('Loading MediaPipe Hand Landmarker…');
    const vision = await FilesetResolver.forVisionTasks('../mediapipe/wasm');

    const initLandmarker = (modelAssetPath, delegate) =>
      HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath, delegate },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.4,
        minHandPresenceConfidence: 0.4,
        minTrackingConfidence: 0.4,
      });

    // Prefer WASM SIMD CPU delegate first to avoid WebGL2 context conflicts with Three.js in iframes/Safari
    try {
      handLandmarker = await initLandmarker(LOCAL_MODEL_URL, 'CPU');
    } catch {
      try {
        handLandmarker = await initLandmarker(REMOTE_MODEL_URL, 'CPU');
      } catch {
        handLandmarker = await initLandmarker(LOCAL_MODEL_URL, 'GPU');
      }
    }

    isTracking = true;
    isStarting = false;
    if (btnStop) btnStop.disabled = false;
    if (cameraPanel) cameraPanel.classList.remove('is-hidden');
    setStatus('Camera Active · Show 1 or 2 Hands');

    let lastVideoTime = -1;
    let lastInferenceTs = 0;
    let detectErrorCount = 0;

    const processFrame = () => {
      if (!isTracking || !handLandmarker || !mediaStream) return;

      if (
        videoEl.readyState >= 2 &&
        videoEl.videoWidth > 0 &&
        videoEl.videoHeight > 0 &&
        videoEl.currentTime !== lastVideoTime
      ) {
        lastVideoTime = videoEl.currentTime;
        const nowTs = Math.max(lastInferenceTs + 1, performance.now());
        lastInferenceTs = nowTs;

        let result;
        try {
          result = handLandmarker.detectForVideo(videoEl, nowTs);
          detectErrorCount = 0;
        } catch (err) {
          detectErrorCount += 1;
          if (detectErrorCount === 1) {
            console.warn('Hand tracking frame error:', err);
          }
          if (detectErrorCount > 15) {
            stopTracking();
            showError('Hand tracking paused due to a browser frame error. Click Start Tracking to retry.');
            setStatus('Tracking Paused · Click Start Tracking');
            return;
          }
          trackingRafId = requestAnimationFrame(processFrame);
          return;
        }

        if (
          landmarkCanvas.width !== videoEl.videoWidth ||
          landmarkCanvas.height !== videoEl.videoHeight
        ) {
          landmarkCanvas.width = videoEl.videoWidth;
          landmarkCanvas.height = videoEl.videoHeight;
        }

        const hands = result.landmarks || [];
        const ctx = landmarkCanvas.getContext('2d');
        if (ctx) {
          drawHandLandmarks(ctx, landmarkCanvas.width, landmarkCanvas.height, hands);
        }

        const count = hands.length;
        if (handsBadge) handsBadge.textContent = `${count} ${count === 1 ? 'Hand' : 'Hands'}`;

        if (count > 0) {
          const classified = hands.map((h) => classifyHand(h));
          const primary = classified[0];
          const secondary = classified[1] || null;

          const smoothX = filterX.filter(primary.centerX, nowTs);
          const smoothY = filterY.filter(primary.centerY, nowTs);

          const dtSec = prevHandSample ? Math.max(0.016, (nowTs - prevHandSample.ts) / 1000) : 0.033;
          const speedPerSec = prevHandSample
            ? Math.hypot(smoothX - prevHandSample.x, smoothY - prevHandSample.y) / dtSec
            : 0;
          prevHandSample = { x: smoothX, y: smoothY, ts: nowTs };

          const anyFist = classified.some((c) => c.isClosedFist);
          const anyOpenPalm = classified.some((c) => c.isOpenPalm);
          const isStationaryPalm = anyOpenPalm && !primary.isSpreading && speedPerSec < 0.06;

          if (anyFist) {
            steadyPalmSince = null;
            resetObjectTransform('Closed Fist · Object Reset');
            if (cameraCaption) cameraCaption.textContent = `Hands: ${count} · Fist Reset`;
          } else if (isStationaryPalm) {
            if (steadyPalmSince === null) steadyPalmSince = nowTs;
            if (nowTs - steadyPalmSince >= 650) {
              if (!isPaused) setPausedState(true);
              setStatus('Open Palm Held · Movement Paused');
              if (cameraCaption) cameraCaption.textContent = `Hands: ${count} · Paused`;
            }
          } else {
            steadyPalmSince = null;
            if (isPaused) {
              if (speedPerSec > 0.16 || primary.isPinching || primary.isSpreading) {
                setPausedState(false);
              } else {
                trackingRafId = requestAnimationFrame(processFrame);
                return;
              }
            }

            // Move left/right -> horizontal rotation (Y), move up/down -> vertical rotation (X)
            const normX = THREE.MathUtils.clamp((0.5 - smoothX) / 0.34, -1.35, 1.35);
            const normY = THREE.MathUtils.clamp((smoothY - 0.5) / 0.34, -1.35, 1.35);

            targetState.rotY = normX * Math.PI * 0.92 * sensitivity;
            targetState.rotX = THREE.MathUtils.clamp(
              normY * Math.PI * 0.68 * sensitivity,
              -Math.PI * 0.85,
              Math.PI * 0.85
            );

            // Rotate wrist -> roll object (Z) (unwrap delta before filtering to prevent wrap glitches)
            if (baseRollAngle === null) {
              baseRollAngle = primary.rollAngle;
              baseRotZ = targetState.rotZ;
              filterRollDelta.reset();
            }
            let rawDeltaRoll = primary.rollAngle - baseRollAngle;
            if (rawDeltaRoll > Math.PI) rawDeltaRoll -= Math.PI * 2;
            if (rawDeltaRoll < -Math.PI) rawDeltaRoll += Math.PI * 2;
            const smoothDeltaRoll = filterRollDelta.filter(rawDeltaRoll, nowTs);
            targetState.rotZ = THREE.MathUtils.clamp(
              baseRotZ + smoothDeltaRoll * 1.35 * sensitivity,
              -Math.PI,
              Math.PI
            );

            // Pinch / Spread Zoom (works with 1 hand or 2nd hand; 2-hand wrist span also supported)
            let zoomLabel = '';
            const zoomHand = secondary && (secondary.isPinching || secondary.isSpreading)
              ? secondary
              : primary;

            if (zoomHand.isPinching) {
              targetState.zoom = THREE.MathUtils.clamp(
                targetState.zoom + 0.03 * sensitivity,
                0.55,
                2.6
              );
              zoomLabel = 'Pinch · Zooming In';
            } else if (zoomHand.isSpreading) {
              targetState.zoom = THREE.MathUtils.clamp(
                targetState.zoom - 0.03 * sensitivity,
                0.55,
                2.6
              );
              zoomLabel = 'Spread · Zooming Out';
            }

            if (secondary) {
              const rawSpan = Math.hypot(
                primary.centerX - secondary.centerX,
                primary.centerY - secondary.centerY
              );
              const smoothSpan = filterSpan.filter(rawSpan, nowTs);
              if (prevTwoHandSpan !== null && !zoomLabel) {
                const dSpan = smoothSpan - prevTwoHandSpan;
                if (Math.abs(dSpan) > 0.004) {
                  targetState.zoom = THREE.MathUtils.clamp(
                    targetState.zoom + dSpan * 2.8 * sensitivity,
                    0.55,
                    2.6
                  );
                  zoomLabel = dSpan > 0 ? '2 Hands · Zooming In' : '2 Hands · Zooming Out';
                }
              }
              prevTwoHandSpan = smoothSpan;
            } else {
              prevTwoHandSpan = null;
              filterSpan.reset();
            }

            const activeLabel = zoomLabel || 'Hand Tracking · Rotating Object';
            setStatus(`${activeLabel} (${count} ${count === 1 ? 'Hand' : 'Hands'})`);
            if (cameraCaption) cameraCaption.textContent = `Hands: ${count} · ${zoomLabel || 'Tracking'}`;
          }
        } else {
          // Graceful tracking loss without snapping the 3D object
          prevHandSample = null;
          steadyPalmSince = null;
          baseRollAngle = null;
          prevTwoHandSpan = null;
          filterX.reset();
          filterY.reset();
          filterRollDelta.reset();
          filterSpan.reset();
          setStatus(isPaused ? 'Paused · Show Hand & Move to Resume' : 'No Hand Detected · Show 1 or 2 Hands');
          if (cameraCaption) cameraCaption.textContent = isPaused ? 'Hands: 0 · Paused' : 'Hands: 0 · Waiting';
        }
      }

      trackingRafId = requestAnimationFrame(processFrame);
    };

    trackingRafId = requestAnimationFrame(processFrame);
  } catch (err) {
    stopTracking();
    const message =
      err instanceof Error
        ? err.message
        : 'Unable to access webcam or initialize MediaPipe Hand Landmarker.';
    showError(message);
    setStatus('Camera Unavailable · Touch / Mouse Active');
  }
}

// UI Button Bindings
btnStart?.addEventListener('click', () => {
  void startTracking();
});

btnStop?.addEventListener('click', () => {
  stopTracking();
});

btnPause?.addEventListener('click', () => {
  setPausedState(!isPaused);
  setStatus(isPaused ? 'Paused' : isTracking ? 'Tracking Resumed' : 'Touch / Mouse Active');
});

btnReset?.addEventListener('click', () => {
  resetObjectTransform('Reset · Position & Rotation Centered');
});

btnDismissError?.addEventListener('click', hideError);

btnToggleDock?.addEventListener('click', () => {
  const collapsed = controlDock.classList.toggle('is-collapsed');
  btnToggleDock.textContent = collapsed ? 'Show Controls' : 'Hide Controls';
  btnToggleDock.setAttribute('aria-expanded', String(!collapsed));
});

btnFullscreen?.addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) {
      await (studioRoot || document.documentElement).requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  } catch {
    setStatus('Fullscreen is restricted by the browser frame');
  }
});

document.addEventListener('fullscreenchange', () => {
  if (btnFullscreen) {
    btnFullscreen.textContent = document.fullscreenElement ? 'Exit Fullscreen' : 'Fullscreen';
  }
});

sensitivitySlider?.addEventListener('input', (e) => {
  sensitivity = Number(e.target.value) || 1.0;
  if (sensitivityValue) {
    sensitivityValue.textContent = `${sensitivity.toFixed(1)}x`;
  }
});

presetButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = btn.dataset.preset || 'gyro';
    switchPreset(preset);
  });
});

// Clean up camera tracks and WebGL resources on page unload
window.addEventListener('beforeunload', () => {
  stopTracking();
  renderDisposed = true;
  cancelAnimationFrame(renderId);
  clearTimeout(renderId);
  window.removeEventListener('resize', handleResize);
  disposeObjectGroup(activeArtifact);
  shadowGeo.dispose();
  shadowMat.dispose();
  shadowTex.dispose();
  pGeo.dispose();
  pMat.dispose();
  envTexture.dispose();
  renderer.dispose();
});
