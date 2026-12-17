import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import {
  ArrowLeft,
  Camera,
  CameraOff,
  RotateCcw,
  Maximize2,
  Minimize2,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  Upload,
  Images,
  AlertCircle,
  Box,
  ExternalLink,
} from 'lucide-react';
import type { GalleryImage } from '../types/dooms';

export type StudioMode = 'object' | 'image';
export type ObjectPreset = 'gyro' | 'prism' | 'toroid';

interface GestureStudioViewProps {
  initialMode?: StudioMode;
  selectedImage: GalleryImage | null;
  galleryImages: GalleryImage[];
  parallaxIntensity: number;
  onSelectImage: (image: GalleryImage) => void;
  onSaveUploadedImage: (image: GalleryImage) => Promise<void>;
  onBack: () => void;
}

interface StudioTargetPose {
  panX: number;
  panY: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  zoom: number;
}

const DEFAULT_OBJECT_POSE: StudioTargetPose = {
  panX: 0,
  panY: 0,
  rotX: 0.18,
  rotY: 0.35,
  rotZ: 0,
  zoom: 1,
};

const DEFAULT_IMAGE_POSE: StudioTargetPose = {
  panX: 0,
  panY: 0,
  rotX: 0,
  rotY: 0,
  rotZ: 0,
  zoom: 1,
};

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const BASE_URL = import.meta.env.BASE_URL || '/';
const HAND_MODEL_LOCAL_URL = `${BASE_URL}mediapipe/hand_landmarker.task`;
const HAND_MODEL_REMOTE_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

class OneEuroFilter {
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;
  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev: number | null = null;

  constructor(minCutoff = 1.5, beta = 0.05, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  private alpha(cutoff: number, dt: number): number {
    const r = 2 * Math.PI * cutoff * dt;
    return r / (r + 1);
  }

  filter(x: number, tMs: number): number {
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

  reset(): void {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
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

function createBrushedMetalMap(): THREE.CanvasTexture {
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

function buildCompositeArtifact(preset: ObjectPreset, isSoftwareGl: boolean): THREE.Group {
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
    const prism = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), crystalCoreMat);
    prism.scale.set(0.95, 1.32, 0.95);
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
    const knot = new THREE.Mesh(
      new THREE.TorusKnotGeometry(0.76, 0.22, 140, 24, 2, 3),
      emeraldAlloy
    );
    group.add(knot);

    const outerCage = new THREE.Mesh(
      new THREE.TorusKnotGeometry(0.79, 0.24, 96, 16, 2, 3),
      wireMat
    );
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
    const outerGimbal = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.075, 24, 80), obsidianMetal);
    group.add(outerGimbal);

    const midGimbal = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.06, 20, 72), emeraldAlloy);
    midGimbal.rotation.y = Math.PI / 3;
    group.add(midGimbal);

    const innerGimbal = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.045, 18, 64), platinumTrim);
    innerGimbal.rotation.x = Math.PI / 2.4;
    group.add(innerGimbal);

    const crystalCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.46, 0), crystalCoreMat);
    group.add(crystalCore);

    const coreLattice = new THREE.Mesh(new THREE.IcosahedronGeometry(0.56, 1), wireMat);
    group.add(coreLattice);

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

function disposeObjectGroup(group: THREE.Group | null): void {
  if (!group) return;
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  group.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && !geos.has(mesh.geometry)) {
      geos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const matList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of matList) {
      if (m && !mats.has(m)) {
        mats.add(m);
        m.dispose();
      }
    }
  });
  const tex = group.userData.roughnessMap as THREE.Texture | undefined;
  tex?.dispose();
}

function createSampleArtworkDataUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const bg = ctx.createRadialGradient(512, 460, 40, 512, 512, 680);
  bg.addColorStop(0, '#1B5E46');
  bg.addColorStop(0.45, '#0B281E');
  bg.addColorStop(1, '#050E0B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 1024);

  const crystalGrad = ctx.createLinearGradient(360, 180, 660, 740);
  crystalGrad.addColorStop(0, '#ECFDF5');
  crystalGrad.addColorStop(0.35, '#34D399');
  crystalGrad.addColorStop(0.75, '#10B981');
  crystalGrad.addColorStop(1, '#064E3B');

  ctx.save();
  ctx.shadowColor = '#34D399';
  ctx.shadowBlur = 45;
  ctx.fillStyle = crystalGrad;
  ctx.beginPath();
  ctx.moveTo(512, 160);
  ctx.lineTo(680, 450);
  ctx.lineTo(512, 760);
  ctx.lineTo(344, 450);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  return canvas.toDataURL('image/png');
}

function buildDepthTextureFromImage(img: HTMLImageElement): {
  colorTexture: THREE.Texture;
  depthTexture: THREE.Texture;
  aspect: number;
} {
  const maxDim = 512;
  const aspect =
    img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;

  const w = aspect >= 1 ? maxDim : Math.max(128, Math.round(maxDim * aspect));
  const h = aspect >= 1 ? Math.max(128, Math.round(maxDim / aspect)) : maxDim;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = img.naturalWidth || 1024;
  colorCanvas.height = img.naturalHeight || 1024;
  const cCtx = colorCanvas.getContext('2d');
  cCtx?.drawImage(img, 0, 0, colorCanvas.width, colorCanvas.height);

  const colorTexture = new THREE.CanvasTexture(colorCanvas);
  colorTexture.colorSpace = THREE.SRGBColorSpace;
  colorTexture.minFilter = THREE.LinearMipmapLinearFilter;
  colorTexture.magFilter = THREE.LinearFilter;
  colorTexture.needsUpdate = true;

  const depthCanvas = document.createElement('canvas');
  depthCanvas.width = w;
  depthCanvas.height = h;
  const dCtx = depthCanvas.getContext('2d');
  if (dCtx) {
    dCtx.filter = 'blur(4px)';
    dCtx.drawImage(img, 0, 0, w, h);
    dCtx.filter = 'none';
    const imageData = dCtx.getImageData(0, 0, w, h);
    const data = imageData.data;

    for (let y = 0; y < h; y++) {
      const ny = (y / h) * 2 - 1;
      for (let x = 0; x < w; x++) {
        const nx = (x / w) * 2 - 1;
        const idx = (y * w + x) * 4;
        const lum = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
        const radial = Math.max(0, 1 - (nx * nx + ny * ny) * 0.45);
        const depth = Math.min(255, Math.max(0, Math.round((lum * 0.65 + radial * 0.35) * 255)));
        data[idx] = depth;
        data[idx + 1] = depth;
        data[idx + 2] = depth;
        data[idx + 3] = 255;
      }
    }
    dCtx.putImageData(imageData, 0, 0);
  }

  const depthTexture = new THREE.CanvasTexture(depthCanvas);
  depthTexture.minFilter = THREE.LinearFilter;
  depthTexture.magFilter = THREE.LinearFilter;
  depthTexture.needsUpdate = true;

  return { colorTexture, depthTexture, aspect };
}

function classifyHandGesture(landmarks: Array<{ x: number; y: number; z: number }>) {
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

  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y);

  const palmScale = Math.max(0.055, dist(wrist, middleMcp));
  const pinchRatio = dist(thumbTip, indexTip) / palmScale;

  const isFingerExtended = (tip: { x: number; y: number }, pip: { x: number; y: number }) =>
    dist(wrist, tip) > dist(wrist, pip) * 1.12;

  const indexExt = isFingerExtended(indexTip, indexPip);
  const middleExt = isFingerExtended(middleTip, middlePip);
  const ringExt = isFingerExtended(ringTip, ringPip);
  const pinkyExt = isFingerExtended(pinkyTip, pinkyPip);
  const thumbExt = dist(wrist, thumbTip) > palmScale * 1.04;

  const extendedCount = [indexExt, middleExt, ringExt, pinkyExt].filter(Boolean).length;
  const fingerSpread = dist(indexTip, pinkyTip) / palmScale;

  const isClosedFist =
    extendedCount === 0 &&
    dist(middleTip, middleMcp) < palmScale * 0.62 &&
    dist(indexTip, indexMcp) < palmScale * 0.68;

  const isOpenPalm =
    extendedCount === 4 && thumbExt && pinchRatio > 0.6 && fingerSpread > 1.05;

  const isPinching = !isClosedFist && pinchRatio < 0.45;
  const isSpreading =
    !isClosedFist &&
    thumbExt &&
    indexExt &&
    ((pinchRatio > 0.96 && extendedCount <= 3) || pinchRatio > 1.26);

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

function drawHandsOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  hands: Array<Array<{ x: number; y: number; z: number }>>
): void {
  ctx.clearRect(0, 0, width, height);
  hands.forEach((hand, idx) => {
    ctx.lineWidth = 2;
    ctx.strokeStyle = idx === 0 ? 'rgba(52, 211, 153, 0.85)' : 'rgba(56, 189, 248, 0.85)';
    for (const [a, b] of HAND_CONNECTIONS) {
      const pA = hand[a];
      const pB = hand[b];
      ctx.beginPath();
      ctx.moveTo((1 - pA.x) * width, pA.y * height);
      ctx.lineTo((1 - pB.x) * width, pB.y * height);
      ctx.stroke();
    }

    for (let i = 0; i < hand.length; i++) {
      const pt = hand[i];
      const x = (1 - pt.x) * width;
      const y = pt.y * height;
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      ctx.beginPath();
      ctx.arc(x, y, isTip ? 4.2 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = isTip ? (idx === 0 ? '#ECFDF5' : '#BAE6FD') : idx === 0 ? '#10B981' : '#0284C7';
      ctx.fill();
    }
  });
}

export const GestureStudioView: React.FC<GestureStudioViewProps> = ({
  initialMode = 'object',
  selectedImage,
  galleryImages,
  parallaxIntensity,
  onSelectImage,
  onSaveUploadedImage,
  onBack,
}) => {
  const studioContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handOverlayRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [studioMode, setStudioMode] = useState<StudioMode>(initialMode);
  const [objectPreset, setObjectPreset] = useState<ObjectPreset>('gyro');
  const [sensitivity, setSensitivity] = useState(1.0);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [handsCount, setHandsCount] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showImagePicker, setShowImagePicker] = useState(false);
  const [depthAmount, setDepthAmount] = useState(parallaxIntensity);
  const [activeGestureLabel, setActiveGestureLabel] = useState(
    'Standby · Click Start Tracking or drag with Touch/Mouse'
  );
  const [webglLost, setWebglLost] = useState(false);

  const initialPose = initialMode === 'object' ? DEFAULT_OBJECT_POSE : DEFAULT_IMAGE_POSE;
  const targetPoseRef = useRef<StudioTargetPose>({ ...initialPose });
  const currentPoseRef = useRef<StudioTargetPose>({ ...initialPose });
  const studioModeRef = useRef<StudioMode>(studioMode);
  const sensitivityRef = useRef(sensitivity);
  const depthAmountRef = useRef(depthAmount);
  const isPausedRef = useRef(isPaused);

  const mediaStreamRef = useRef<MediaStream | null>(null);
  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const handLoopIdRef = useRef<number>(0);

  const handRefBaseline = useRef<{
    baseRoll: number | null;
    baseRotZ: number;
    prevTwoHandSpan: number | null;
  }>({
    baseRoll: null,
    baseRotZ: 0,
    prevTwoHandSpan: null,
  });

  const sceneRefs = useRef<{
    isSoftwareGl: boolean;
    objectStageGroup: THREE.Group | null;
    artifactGroup: THREE.Group | null;
    imageStageGroup: THREE.Group | null;
    shaderMaterial: THREE.ShaderMaterial | null;
    planeMesh: THREE.Mesh | null;
    bezelGroup: THREE.Group | null;
    colorTexture: THREE.Texture | null;
    depthTexture: THREE.Texture | null;
  }>({
    isSoftwareGl: false,
    objectStageGroup: null,
    artifactGroup: null,
    imageStageGroup: null,
    shaderMaterial: null,
    planeMesh: null,
    bezelGroup: null,
    colorTexture: null,
    depthTexture: null,
  });

  useEffect(() => {
    studioModeRef.current = studioMode;
    if (sceneRefs.current.objectStageGroup && sceneRefs.current.imageStageGroup) {
      sceneRefs.current.objectStageGroup.visible = studioMode === 'object';
      sceneRefs.current.imageStageGroup.visible = studioMode === 'image';
    }
  }, [studioMode]);

  useEffect(() => {
    sensitivityRef.current = sensitivity;
  }, [sensitivity]);

  useEffect(() => {
    depthAmountRef.current = depthAmount;
  }, [depthAmount]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  const resetPose = useCallback(() => {
    const base = studioModeRef.current === 'object' ? DEFAULT_OBJECT_POSE : DEFAULT_IMAGE_POSE;
    targetPoseRef.current = { ...base };
    handRefBaseline.current = {
      baseRoll: null,
      baseRotZ: 0,
      prevTwoHandSpan: null,
    };
    setIsPaused(false);
    setActiveGestureLabel(cameraEnabled ? 'Reset Pose · Tracking Active' : 'Reset Pose');
  }, [cameraEnabled]);

  const stopCameraResources = useCallback(() => {
    if (handLoopIdRef.current) {
      cancelAnimationFrame(handLoopIdRef.current);
      handLoopIdRef.current = 0;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (handLandmarkerRef.current) {
      try {
        handLandmarkerRef.current.close();
      } catch {
        // Ignore close errors
      }
      handLandmarkerRef.current = null;
    }
    const overlay = handOverlayRef.current;
    const ctx = overlay?.getContext('2d');
    if (overlay && ctx) {
      ctx.clearRect(0, 0, overlay.width, overlay.height);
    }
    setCameraEnabled(false);
    setCameraLoading(false);
    setHandsCount(0);
    setActiveGestureLabel('Tracking Stopped · Touch / Mouse Active');
  }, []);

  useEffect(() => {
    return () => {
      stopCameraResources();
    };
  }, [stopCameraResources]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        const targetEl = studioContainerRef.current ?? document.documentElement;
        await targetEl.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setActiveGestureLabel('Fullscreen restricted by browser frame');
    }
  };

  // Initialize Three.js Scene once
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    sceneRefs.current.isSoftwareGl = isSoftwareGl;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x07130f, 1);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const handleContextRestored = () => {
      setWebglLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x07130f);
    scene.fog = new THREE.FogExp2(0x07130f, 0.075);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 100);
    camera.position.set(0, 0.12, 4.6);

    const hemiLight = new THREE.HemisphereLight(0xa7f3d0, 0x05110d, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xecfdf5, 1.45);
    keyLight.position.set(3.5, 5, 4.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x10b981, 1.15);
    rimLight.position.set(-4, -2, -2.5);
    scene.add(rimLight);

    // 1. 3D Object Stage Group
    const objectStageGroup = new THREE.Group();
    objectStageGroup.visible = studioModeRef.current === 'object';
    scene.add(objectStageGroup);
    sceneRefs.current.objectStageGroup = objectStageGroup;

    const artifact = buildCompositeArtifact('gyro', isSoftwareGl);
    objectStageGroup.add(artifact);
    sceneRefs.current.artifactGroup = artifact;

    // 2. 2.5D Image Parallax Stage Group
    const imageStageGroup = new THREE.Group();
    imageStageGroup.visible = studioModeRef.current === 'image';
    scene.add(imageStageGroup);
    sceneRefs.current.imageStageGroup = imageStageGroup;

    const initialSample = createSampleArtworkDataUrl();
    const blankTex = new THREE.DataTexture(new Uint8Array([13, 33, 25, 255]), 1, 1);
    blankTex.colorSpace = THREE.SRGBColorSpace;
    blankTex.needsUpdate = true;
    const blankDepth = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    blankDepth.needsUpdate = true;

    const shaderMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uColorMap: { value: blankTex },
        uDepthMap: { value: blankDepth },
        uParallax: { value: new THREE.Vector2(0, 0) },
        uDepthScale: { value: 0.28 },
        uTime: { value: 0 },
      },
      vertexShader: `
        uniform sampler2D uDepthMap;
        uniform float uDepthScale;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          float d = texture2D(uDepthMap, uv).r;
          vec3 displaced = position + normal * ((d - 0.5) * uDepthScale);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uColorMap;
        uniform sampler2D uDepthMap;
        uniform vec2 uParallax;
        varying vec2 vUv;
        void main() {
          float depth = texture2D(uDepthMap, vUv).r;
          vec2 offsetUv = clamp(vUv + uParallax * (depth - 0.5) * 0.08, 0.002, 0.998);
          vec4 texColor = texture2D(uColorMap, offsetUv);
          float shading = 0.92 + depth * 0.14;
          gl_FragColor = vec4(texColor.rgb * shading, texColor.a);
        }
      `,
    });
    sceneRefs.current.shaderMaterial = shaderMaterial;

    const planeGeo = new THREE.PlaneGeometry(2.6, 2.6, 128, 128);
    const planeMesh = new THREE.Mesh(planeGeo, shaderMaterial);
    imageStageGroup.add(planeMesh);
    sceneRefs.current.planeMesh = planeMesh;

    const bezelGroup = new THREE.Group();
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x0d2119,
      metalness: 0.85,
      roughness: 0.25,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      metalness: 0.75,
      roughness: 0.2,
      emissive: 0x052e1f,
      emissiveIntensity: 0.5,
    });
    const frameThickness = 0.06;
    const frameDepth = 0.16;
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(2.74, frameThickness, frameDepth), bezelMat);
    topBar.position.set(0, 1.33, -0.02);
    const bottomBar = new THREE.Mesh(new THREE.BoxGeometry(2.74, frameThickness, frameDepth), bezelMat);
    bottomBar.position.set(0, -1.33, -0.02);
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(frameThickness, 2.6, frameDepth), bezelMat);
    leftBar.position.set(-1.33, 0, -0.02);
    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(frameThickness, 2.6, frameDepth), bezelMat);
    rightBar.position.set(1.33, 0, -0.02);
    const backPlate = new THREE.Mesh(new THREE.BoxGeometry(2.68, 2.68, 0.04), trimMat);
    backPlate.position.set(0, 0, -0.14);
    bezelGroup.add(topBar, bottomBar, leftBar, rightBar, backPlate);
    imageStageGroup.add(bezelGroup);
    sceneRefs.current.bezelGroup = bezelGroup;

    // Spatial particle backdrop
    const particleCount = 130;
    const particlePositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      particlePositions[i * 3] = (Math.random() - 0.5) * 10;
      particlePositions[i * 3 + 1] = (Math.random() - 0.5) * 7;
      particlePositions[i * 3 + 2] = -1.0 - Math.random() * 5;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0x34d399,
      size: 0.032,
      transparent: true,
      opacity: 0.55,
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    const loadSrc = selectedImage?.dataUrl || initialSample;
    if (loadSrc) {
      const img = new Image();
      img.onload = () => {
        const { colorTexture, depthTexture, aspect } = buildDepthTextureFromImage(img);
        colorTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
        shaderMaterial.uniforms.uColorMap.value = colorTexture;
        shaderMaterial.uniforms.uDepthMap.value = depthTexture;
        sceneRefs.current.colorTexture = colorTexture;
        sceneRefs.current.depthTexture = depthTexture;

        const clampedAspect = Math.max(0.55, Math.min(1.85, aspect));
        const planeW = clampedAspect >= 1 ? 2.6 : 2.6 * clampedAspect;
        const planeH = clampedAspect >= 1 ? 2.6 / clampedAspect : 2.6;
        planeMesh.scale.set(planeW / 2.6, planeH / 2.6, 1);
        bezelGroup.scale.set(planeW / 2.6, planeH / 2.6, 1);
      };
      img.src = loadSrc;
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();

      const target = targetPoseRef.current;
      const current = currentPoseRef.current;
      const lambda = 7.5;

      current.panX = THREE.MathUtils.damp(current.panX, target.panX, lambda, dt);
      current.panY = THREE.MathUtils.damp(current.panY, target.panY, lambda, dt);
      current.rotX = THREE.MathUtils.damp(current.rotX, target.rotX, lambda, dt);
      current.rotY = THREE.MathUtils.damp(current.rotY, target.rotY, lambda, dt);
      current.rotZ = THREE.MathUtils.damp(current.rotZ, target.rotZ, lambda, dt);
      current.zoom = THREE.MathUtils.damp(current.zoom, target.zoom, lambda, dt);

      objectStageGroup.position.set(current.panX, current.panY, 0);
      objectStageGroup.rotation.set(current.rotX, current.rotY, current.rotZ);

      imageStageGroup.position.set(current.panX, current.panY, 0);
      imageStageGroup.rotation.set(current.rotX, current.rotY, current.rotZ);

      camera.position.z = 4.6 / current.zoom;

      const depthFactor = depthAmountRef.current;
      shaderMaterial.uniforms.uDepthScale.value = 0.26 * depthFactor;
      shaderMaterial.uniforms.uParallax.value.set(
        current.rotY * 1.4 * depthFactor,
        -current.rotX * 1.4 * depthFactor
      );
      shaderMaterial.uniforms.uTime.value = elapsed;

      particles.rotation.y = elapsed * 0.025;
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      disposeObjectGroup(sceneRefs.current.artifactGroup);
      planeGeo.dispose();
      shaderMaterial.dispose();
      blankTex.dispose();
      blankDepth.dispose();
      sceneRefs.current.colorTexture?.dispose();
      sceneRefs.current.depthTexture?.dispose();

      bezelGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
      bezelMat.dispose();
      trimMat.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      envTexture.dispose();

      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap 3D Object preset cleanly
  useEffect(() => {
    const stage = sceneRefs.current.objectStageGroup;
    if (!stage) return;
    if (sceneRefs.current.artifactGroup) {
      stage.remove(sceneRefs.current.artifactGroup);
      disposeObjectGroup(sceneRefs.current.artifactGroup);
    }
    const nextArtifact = buildCompositeArtifact(objectPreset, sceneRefs.current.isSoftwareGl);
    stage.add(nextArtifact);
    sceneRefs.current.artifactGroup = nextArtifact;
  }, [objectPreset]);

  // Swap 2.5D Image texture cleanly
  useEffect(() => {
    if (!selectedImage?.dataUrl || !sceneRefs.current.shaderMaterial) return;
    const shaderMat = sceneRefs.current.shaderMaterial;
    const planeMesh = sceneRefs.current.planeMesh;
    const bezelGroup = sceneRefs.current.bezelGroup;

    const img = new Image();
    img.onload = () => {
      const { colorTexture, depthTexture, aspect } = buildDepthTextureFromImage(img);
      sceneRefs.current.colorTexture?.dispose();
      sceneRefs.current.depthTexture?.dispose();
      sceneRefs.current.colorTexture = colorTexture;
      sceneRefs.current.depthTexture = depthTexture;

      shaderMat.uniforms.uColorMap.value = colorTexture;
      shaderMat.uniforms.uDepthMap.value = depthTexture;

      const clampedAspect = Math.max(0.55, Math.min(1.85, aspect));
      const planeW = clampedAspect >= 1 ? 2.6 : 2.6 * clampedAspect;
      const planeH = clampedAspect >= 1 ? 2.6 / clampedAspect : 2.6;
      planeMesh?.scale.set(planeW / 2.6, planeH / 2.6, 1);
      bezelGroup?.scale.set(planeW / 2.6, planeH / 2.6, 1);
    };
    img.src = selectedImage.dataUrl;
  }, [selectedImage]);

  // Touchscreen & Mouse pointer fallback controls
  useEffect(() => {
    const el = canvasMountRef.current;
    if (!el) return;

    const pointers = new Map<number, { x: number; y: number }>();
    let prevPinchDist: number | null = null;
    let prevPinchAngle: number | null = null;
    let lastTapTime = 0;

    const onPointerDown = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const now = Date.now();
      if (pointers.size === 1 && now - lastTapTime < 280) {
        resetPose();
      }
      lastTapTime = now;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId) || isPausedRef.current) return;
      const prev = pointers.get(e.pointerId)!;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const sens = sensitivityRef.current;

      if (pointers.size === 1) {
        if (e.shiftKey) {
          targetPoseRef.current.rotZ = THREE.MathUtils.clamp(
            targetPoseRef.current.rotZ - dx * 0.006 * sens,
            -Math.PI,
            Math.PI
          );
          setActiveGestureLabel('Pointer · Rotating Z');
        } else if (studioModeRef.current === 'object') {
          targetPoseRef.current.rotY += dx * 0.008 * sens;
          targetPoseRef.current.rotX = THREE.MathUtils.clamp(
            targetPoseRef.current.rotX + dy * 0.007 * sens,
            -Math.PI * 0.85,
            Math.PI * 0.85
          );
          setActiveGestureLabel('Touch / Mouse · Rotating 3D Object');
        } else {
          targetPoseRef.current.panX = THREE.MathUtils.clamp(
            targetPoseRef.current.panX + dx * 0.004 * sens,
            -1.4,
            1.4
          );
          targetPoseRef.current.panY = THREE.MathUtils.clamp(
            targetPoseRef.current.panY - dy * 0.004 * sens,
            -1.1,
            1.1
          );
          targetPoseRef.current.rotY = THREE.MathUtils.clamp(
            targetPoseRef.current.rotY + dx * 0.003 * sens,
            -0.55,
            0.55
          );
          targetPoseRef.current.rotX = THREE.MathUtils.clamp(
            targetPoseRef.current.rotX + dy * 0.003 * sens,
            -0.45,
            0.45
          );
          setActiveGestureLabel('Move & Tilt (Touch/Mouse)');
        }
      } else if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
        if (prevPinchDist !== null) {
          targetPoseRef.current.zoom = THREE.MathUtils.clamp(
            targetPoseRef.current.zoom + (dist - prevPinchDist) * 0.005 * sens,
            0.55,
            2.6
          );
        }
        if (prevPinchAngle !== null) {
          let deltaAngle = angle - prevPinchAngle;
          if (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
          if (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;
          targetPoseRef.current.rotZ = THREE.MathUtils.clamp(
            targetPoseRef.current.rotZ - deltaAngle,
            -Math.PI,
            Math.PI
          );
        }
        prevPinchDist = dist;
        prevPinchAngle = angle;
        setActiveGestureLabel('Pinch Zoom & Rotate (Touch)');
      }
    };

    const onPointerUpOrCancel = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) {
        prevPinchDist = null;
        prevPinchAngle = null;
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (isPausedRef.current) return;
      targetPoseRef.current.zoom = THREE.MathUtils.clamp(
        targetPoseRef.current.zoom - e.deltaY * 0.0012 * sensitivityRef.current,
        0.55,
        2.6
      );
      setActiveGestureLabel('Zoom (Scroll)');
    };

    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerUpOrCancel);
    el.addEventListener('pointercancel', onPointerUpOrCancel);
    el.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUpOrCancel);
      el.removeEventListener('pointercancel', onPointerUpOrCancel);
      el.removeEventListener('wheel', onWheel);
    };
  }, [resetPose]);

  // Start Camera & MediaPipe 1-2 Hand Landmarker ONLY after user click
  const handleStartTracking = async () => {
    if (cameraEnabled || cameraLoading) return;
    setCameraLoading(true);
    setCameraError(null);
    setActiveGestureLabel('Requesting camera permission…');

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera access is not supported in this browser.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      mediaStreamRef.current = stream;

      if (videoRef.current) {
        const videoEl = videoRef.current;
        videoEl.muted = true;
        videoEl.playsInline = true;
        videoEl.setAttribute('playsinline', '');
        videoEl.srcObject = stream;
        await videoEl.play();
      }

      const vision = await FilesetResolver.forVisionTasks(`${BASE_URL}mediapipe/wasm`);
      const createLandmarker = async (modelAssetPath: string, delegate: 'CPU' | 'GPU') =>
        HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath, delegate },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.4,
          minHandPresenceConfidence: 0.4,
          minTrackingConfidence: 0.4,
        });

      // Prefer WASM SIMD CPU delegate to avoid WebGL2 context conflicts with Three.js in iframes/Safari
      let landmarker: HandLandmarker;
      try {
        landmarker = await createLandmarker(HAND_MODEL_LOCAL_URL, 'CPU');
      } catch {
        try {
          landmarker = await createLandmarker(HAND_MODEL_REMOTE_URL, 'CPU');
        } catch {
          landmarker = await createLandmarker(HAND_MODEL_LOCAL_URL, 'GPU');
        }
      }

      handLandmarkerRef.current = landmarker;
      setCameraEnabled(true);
      setCameraLoading(false);
      setActiveGestureLabel('Camera Active · Show 1 or 2 Hands');

      const filterX = new OneEuroFilter(1.6, 0.08);
      const filterY = new OneEuroFilter(1.6, 0.08);
      const filterRollDelta = new OneEuroFilter(1.6, 0.06);
      const filterSpan = new OneEuroFilter(1.4, 0.05);

      let lastVideoTime = -1;
      let lastInferenceTs = 0;
      let prevHandSample: { x: number; y: number; ts: number } | null = null;
      let steadyOpenPalmSince: number | null = null;
      let detectErrorCount = 0;

      const processFrame = () => {
        if (!mediaStreamRef.current || !handLandmarkerRef.current || !videoRef.current) {
          return;
        }
        const video = videoRef.current;
        if (
          video.readyState >= 2 &&
          video.videoWidth > 0 &&
          video.videoHeight > 0 &&
          video.currentTime !== lastVideoTime
        ) {
          lastVideoTime = video.currentTime;
          const nowTs = Math.max(lastInferenceTs + 1, performance.now());
          lastInferenceTs = nowTs;

          let result;
          try {
            result = handLandmarkerRef.current.detectForVideo(video, nowTs);
            detectErrorCount = 0;
          } catch (err) {
            detectErrorCount += 1;
            if (detectErrorCount === 1) {
              console.warn('Hand tracking frame error:', err);
            }
            if (detectErrorCount > 15) {
              setCameraError('Hand tracking paused due to a browser frame error. Stop and restart tracking.');
              stopCameraResources();
              return;
            }
            handLoopIdRef.current = requestAnimationFrame(processFrame);
            return;
          }

          const hands = result.landmarks || [];
          const overlay = handOverlayRef.current;
          if (overlay) {
            if (overlay.width !== video.videoWidth || overlay.height !== video.videoHeight) {
              overlay.width = video.videoWidth || 320;
              overlay.height = video.videoHeight || 240;
            }
            const ctx = overlay.getContext('2d');
            if (ctx) {
              drawHandsOverlay(ctx, overlay.width, overlay.height, hands);
            }
          }

          setHandsCount(hands.length);

          if (hands.length > 0) {
            const classified = hands.map((h) => classifyHandGesture(h));
            const primary = classified[0];
            const secondary = classified[1] ?? null;
            const sens = sensitivityRef.current;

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
              steadyOpenPalmSince = null;
              const base =
                studioModeRef.current === 'object' ? DEFAULT_OBJECT_POSE : DEFAULT_IMAGE_POSE;
              targetPoseRef.current = { ...base };
              handRefBaseline.current.baseRoll = null;
              handRefBaseline.current.prevTwoHandSpan = null;
              filterRollDelta.reset();
              setIsPaused(false);
              setActiveGestureLabel('Closed Fist · Reset');
            } else if (isStationaryPalm) {
              if (steadyOpenPalmSince === null) {
                steadyOpenPalmSince = nowTs;
              }
              if (nowTs - steadyOpenPalmSince >= 650) {
                if (!isPausedRef.current) setIsPaused(true);
                setActiveGestureLabel('Open Palm Held · Paused (Move hand to resume)');
              }
            } else {
              steadyOpenPalmSince = null;
              if (isPausedRef.current) {
                // Require intentional hand motion or pinch/spread to exit open-palm pause
                if (speedPerSec > 0.16 || primary.isPinching || primary.isSpreading) {
                  setIsPaused(false);
                } else {
                  handLoopIdRef.current = requestAnimationFrame(processFrame);
                  return;
                }
              }

              if (studioModeRef.current === 'object') {
                const normX = THREE.MathUtils.clamp((0.5 - smoothX) / 0.34, -1.35, 1.35);
                const normY = THREE.MathUtils.clamp((smoothY - 0.5) / 0.34, -1.35, 1.35);
                targetPoseRef.current.rotY = normX * Math.PI * 0.92 * sens;
                targetPoseRef.current.rotX = THREE.MathUtils.clamp(
                  normY * Math.PI * 0.68 * sens,
                  -Math.PI * 0.85,
                  Math.PI * 0.85
                );
              } else {
                const normX = THREE.MathUtils.clamp((0.5 - smoothX) / 0.36, -1.25, 1.25);
                const normY = THREE.MathUtils.clamp((0.5 - smoothY) / 0.36, -1.25, 1.25);
                targetPoseRef.current.panX = THREE.MathUtils.clamp(normX * 1.25 * sens, -1.4, 1.4);
                targetPoseRef.current.panY = THREE.MathUtils.clamp(normY * 1.0 * sens, -1.1, 1.1);
                targetPoseRef.current.rotY = THREE.MathUtils.clamp(normX * 0.5 * sens, -0.6, 0.6);
                targetPoseRef.current.rotX = THREE.MathUtils.clamp(-normY * 0.4 * sens, -0.48, 0.48);
              }

              // Unwrap wrist roll before filtering to avoid +/-pi wrap jumps
              if (handRefBaseline.current.baseRoll === null) {
                handRefBaseline.current.baseRoll = primary.rollAngle;
                handRefBaseline.current.baseRotZ = targetPoseRef.current.rotZ;
                filterRollDelta.reset();
              }
              let rawDeltaRoll = primary.rollAngle - handRefBaseline.current.baseRoll;
              if (rawDeltaRoll > Math.PI) rawDeltaRoll -= Math.PI * 2;
              if (rawDeltaRoll < -Math.PI) rawDeltaRoll += Math.PI * 2;
              const smoothDeltaRoll = filterRollDelta.filter(rawDeltaRoll, nowTs);
              targetPoseRef.current.rotZ = THREE.MathUtils.clamp(
                handRefBaseline.current.baseRotZ + smoothDeltaRoll * 1.35 * sens,
                -Math.PI,
                Math.PI
              );

              let zoomLabel = '';
              const zoomHand =
                secondary && (secondary.isPinching || secondary.isSpreading) ? secondary : primary;

              if (zoomHand.isPinching) {
                targetPoseRef.current.zoom = THREE.MathUtils.clamp(
                  targetPoseRef.current.zoom + 0.03 * sens,
                  0.55,
                  2.6
                );
                zoomLabel = 'Pinch · Zooming In';
              } else if (zoomHand.isSpreading) {
                targetPoseRef.current.zoom = THREE.MathUtils.clamp(
                  targetPoseRef.current.zoom - 0.03 * sens,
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
                const prevSpan = handRefBaseline.current.prevTwoHandSpan;
                if (prevSpan !== null && !zoomLabel) {
                  const dSpan = smoothSpan - prevSpan;
                  if (Math.abs(dSpan) > 0.004) {
                    targetPoseRef.current.zoom = THREE.MathUtils.clamp(
                      targetPoseRef.current.zoom + dSpan * 2.8 * sens,
                      0.55,
                      2.6
                    );
                    zoomLabel = dSpan > 0 ? '2 Hands · Zooming In' : '2 Hands · Zooming Out';
                  }
                }
                handRefBaseline.current.prevTwoHandSpan = smoothSpan;
              } else {
                handRefBaseline.current.prevTwoHandSpan = null;
                filterSpan.reset();
              }

              setActiveGestureLabel(
                zoomLabel
                  ? `${zoomLabel} (${hands.length} ${hands.length === 1 ? 'Hand' : 'Hands'})`
                  : `Tracking · ${hands.length} ${hands.length === 1 ? 'Hand' : 'Hands'}`
              );
            }
          } else {
            prevHandSample = null;
            steadyOpenPalmSince = null;
            handRefBaseline.current.baseRoll = null;
            handRefBaseline.current.prevTwoHandSpan = null;
            filterX.reset();
            filterY.reset();
            filterRollDelta.reset();
            filterSpan.reset();
            setActiveGestureLabel(
              isPausedRef.current
                ? 'Paused · Show Hand & Move to Resume'
                : 'No Hand Detected · Show 1 or 2 Hands'
            );
          }
        }
        handLoopIdRef.current = requestAnimationFrame(processFrame);
      };

      handLoopIdRef.current = requestAnimationFrame(processFrame);
    } catch (err) {
      stopCameraResources();
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Unable to initialize camera or MediaPipe hand tracking. Touch and mouse controls remain active.'
      );
    }
  };

  const handleBackClick = () => {
    stopCameraResources();
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
    onBack();
  };

  const handleUploadLocal = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const item: GalleryImage = {
        id: crypto.randomUUID(),
        prompt: file.name.replace(/\.[^.]+$/, ''),
        dataUrl,
        aspectRatio: 'custom',
        model: 'local-upload',
        createdAt: Date.now(),
        source: 'uploaded',
      };
      await onSaveUploadedImage(item);
      onSelectImage(item);
      setStudioMode('image');
      setShowImagePicker(false);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div
      ref={studioContainerRef}
      className="relative flex-1 h-full w-full overflow-hidden bg-[#07130F] select-none"
    >
      <div
        ref={canvasMountRef}
        className="absolute inset-0 h-full w-full touch-none cursor-grab active:cursor-grabbing"
      />

      {webglLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#07130F]/95 p-6 text-center">
          <div className="max-w-md space-y-2 rounded-2xl border border-emerald-500/25 bg-[#0D2119] p-6">
            <h2 className="font-display text-lg font-semibold text-[#ECFDF5]">
              Graphics context paused
            </h2>
            <p className="text-sm text-[#9EC2B3]">
              WebGL context was interrupted by your browser. Reload or return to restore rendering.
            </p>
          </div>
        </div>
      )}

      {/* Top Minimal Floating Studio Bar */}
      <div className="pointer-events-none absolute top-4 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-3">
        <div className="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-emerald-500/25 bg-[#07130F]/90 px-3 py-2">
          <button
            type="button"
            onClick={handleBackClick}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#ECFDF5] hover:bg-emerald-500/15 hover:text-[#34D399] whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
          <span className="h-4 w-px bg-emerald-500/25" aria-hidden="true" />
          <div className="min-w-0">
            <div className="font-display text-xs sm:text-sm font-semibold text-[#ECFDF5] truncate">
              3D Gesture Studio
            </div>
            <div className="text-[11px] text-[#9EC2B3] truncate max-w-[190px] sm:max-w-sm">
              {studioMode === 'object' ? '3D Object' : '2.5D Depth Parallax'} · {activeGestureLabel}
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-[#07130F]/90 p-1.5">
          <div className="hidden md:block px-2 font-mono-code text-xs text-[#34D399] tabular-nums whitespace-nowrap">
            {handsCount} {handsCount === 1 ? 'Hand' : 'Hands'}
          </div>
          <a
            href={`${BASE_URL}touchless-gesture/index.html`}
            onClick={() => stopCameraResources()}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#34D399] hover:bg-emerald-500/15 whitespace-nowrap"
            title="Open standalone HTML/CSS/JS version"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Standalone JS</span>
          </a>
          <button
            type="button"
            onClick={resetPose}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#ECFDF5] hover:bg-emerald-500/15 whitespace-nowrap"
            title="Reset position, rotation, and zoom"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#34D399]" />
            <span className="hidden sm:inline">Reset</span>
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#ECFDF5] hover:bg-emerald-500/15 whitespace-nowrap"
            title="Toggle Fullscreen"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-3.5 w-3.5 text-[#34D399]" />
                <span className="hidden sm:inline">Exit</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5 text-[#34D399]" />
                <span className="hidden sm:inline">Fullscreen</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Camera Feed + 21-Point Landmark Preview */}
      <div
        className={`absolute right-4 bottom-32 z-20 overflow-hidden rounded-xl border border-emerald-500/35 bg-[#07130F] shadow-xl transition-opacity ${
          cameraEnabled ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <div className="relative h-28 w-36 sm:h-36 sm:w-48">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="h-full w-full object-cover -scale-x-100"
          />
          <canvas
            ref={handOverlayRef}
            className="pointer-events-none absolute inset-0 h-full w-full"
          />
        </div>
        <div className="border-t border-emerald-500/20 px-2.5 py-1 font-mono-code text-[10px] text-[#34D399] tabular-nums">
          Hands: {handsCount} · {isPaused ? 'Paused' : 'Live'}
        </div>
      </div>

      {/* Camera / Model Honest Error Banner */}
      {cameraError && (
        <div className="absolute top-20 left-1/2 z-20 -translate-x-1/2 w-[min(92vw,480px)] rounded-xl border border-red-400/40 bg-[#1A0D0E]/95 px-4 py-3 text-xs text-red-200 flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
          <div className="flex-1">{cameraError}</div>
          <button
            type="button"
            onClick={() => setCameraError(null)}
            className="text-red-300 hover:text-white font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Gallery Image Picker Drawer */}
      {showImagePicker && (
        <div className="absolute bottom-28 left-1/2 z-20 w-[min(94vw,640px)] -translate-x-1/2 rounded-2xl border border-emerald-500/30 bg-[#0D2119] p-4 shadow-2xl">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-emerald-500/15">
            <h3 className="font-display text-sm font-semibold text-[#ECFDF5]">
              Select Image for 2.5D Depth Stage
            </h3>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleUploadLocal}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-[#07130F] px-3 py-1.5 text-xs font-medium text-[#34D399] hover:border-[#34D399]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Photo</span>
              </button>
              <button
                type="button"
                onClick={() => setShowImagePicker(false)}
                className="rounded-lg px-2 py-1 text-xs text-[#9EC2B3] hover:text-[#ECFDF5]"
              >
                Close
              </button>
            </div>
          </div>

          {galleryImages.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#9EC2B3]">
              No saved gallery images yet. Upload a photo above or generate one in Image Generator.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-3 sm:grid-cols-5 gap-2.5 max-h-52 overflow-y-auto">
              {galleryImages.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => {
                    onSelectImage(img);
                    setStudioMode('image');
                    setShowImagePicker(false);
                  }}
                  className={`aspect-square overflow-hidden rounded-xl border transition-colors ${
                    selectedImage?.id === img.id
                      ? 'border-[#34D399]'
                      : 'border-emerald-500/20 hover:border-emerald-500/50'
                  }`}
                >
                  <img
                    src={img.dataUrl}
                    alt={img.prompt}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
      <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 w-[min(94vw,940px)] -translate-x-1/2 flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-emerald-500/25 bg-[#07130F]/95 px-3 py-1 text-[11px] font-medium text-[#9EC2B3] hover:text-[#ECFDF5]"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full rounded-2xl border border-emerald-500/25 bg-[#07130F]/95 px-4 py-3 shadow-2xl space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Start & Stop Tracking + Pause */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleStartTracking()}
                  disabled={cameraEnabled || cameraLoading}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#10B981] px-3.5 py-2 text-xs font-semibold text-[#04120D] hover:bg-[#34D399] disabled:opacity-45 whitespace-nowrap"
                >
                  <Camera className="h-4 w-4" />
                  <span>{cameraLoading ? 'Starting…' : 'Start Tracking'}</span>
                </button>

                <button
                  type="button"
                  onClick={stopCameraResources}
                  disabled={!cameraEnabled && !cameraLoading}
                  className="inline-flex items-center gap-2 rounded-xl bg-red-500/20 border border-red-400/40 px-3.5 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/30 disabled:opacity-45 whitespace-nowrap"
                >
                  <CameraOff className="h-4 w-4" />
                  <span>Stop Tracking</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsPaused((p) => !p)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/25 bg-[#0D2119] px-3 py-2 text-xs font-medium text-[#ECFDF5] hover:border-[#34D399] whitespace-nowrap"
                >
                  {isPaused ? (
                    <>
                      <Play className="h-3.5 w-3.5 text-[#34D399]" />
                      <span>Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5 text-[#34D399]" />
                      <span>Pause</span>
                    </>
                  )}
                </button>
              </div>

              {/* Stage Mode Switch: 3D Object vs 2.5D Image */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/20 bg-[#06100C] p-1">
                  <button
                    type="button"
                    onClick={() => setStudioMode('object')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      studioMode === 'object'
                        ? 'bg-[#0D2119] text-[#34D399] border border-emerald-500/30'
                        : 'text-[#9EC2B3] hover:text-[#ECFDF5]'
                    }`}
                  >
                    <Box className="h-3.5 w-3.5" />
                    <span>3D Object</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioMode('image')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      studioMode === 'image'
                        ? 'bg-[#0D2119] text-[#34D399] border border-emerald-500/30'
                        : 'text-[#9EC2B3] hover:text-[#ECFDF5]'
                    }`}
                  >
                    <Images className="h-3.5 w-3.5" />
                    <span>2.5D Image</span>
                  </button>
                </div>

                {studioMode === 'object' ? (
                  <div className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/20 bg-[#06100C] p-1">
                    {(
                      [
                        ['gyro', 'Gyro'],
                        ['prism', 'Prism'],
                        ['toroid', 'Toroid'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setObjectPreset(id)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          objectPreset === id
                            ? 'bg-[#0D2119] text-[#34D399]'
                            : 'text-[#9EC2B3] hover:text-[#ECFDF5]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowImagePicker((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/25 bg-[#0D2119] px-3 py-1.5 text-xs font-medium text-[#ECFDF5] hover:border-[#34D399] whitespace-nowrap"
                  >
                    <Images className="h-3.5 w-3.5 text-[#34D399]" />
                    <span>Select Image</span>
                  </button>
                )}
              </div>

              {/* Sensitivity / Depth Slider */}
              <div className="flex items-center gap-2.5">
                <label
                  htmlFor="studio-sensitivity-slider"
                  className="text-xs text-[#9EC2B3] whitespace-nowrap"
                >
                  Sensitivity
                </label>
                <input
                  id="studio-sensitivity-slider"
                  type="range"
                  min="0.4"
                  max="2.2"
                  step="0.1"
                  value={sensitivity}
                  onChange={(e) => setSensitivity(Number(e.target.value))}
                  className="w-24 sm:w-28 accent-[#10B981]"
                />
                <span className="font-mono-code text-xs text-[#34D399] tabular-nums w-8 text-right">
                  {sensitivity.toFixed(1)}x
                </span>
                {studioMode === 'image' && (
                  <>
                    <label
                      htmlFor="studio-depth-slider"
                      className="hidden sm:inline text-xs text-[#9EC2B3] whitespace-nowrap ml-2"
                    >
                      Depth
                    </label>
                    <input
                      id="studio-depth-slider"
                      type="range"
                      min="0.2"
                      max="2.2"
                      step="0.1"
                      value={depthAmount}
                      onChange={(e) => setDepthAmount(Number(e.target.value))}
                      className="hidden sm:inline w-20 accent-[#10B981]"
                    />
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-emerald-500/15 pt-2 text-[11px] text-[#7DA898]">
              <span>
                Move Left/Right &amp; Up/Down: Rotate · Pinch: Zoom In · Spread Thumb+Index: Zoom Out ·
                Rotate Wrist: Spin · Open Palm: Pause · Fist: Reset
              </span>
              <footer className="text-[#9EC2B3] font-medium whitespace-nowrap">
                made by rishankh .c
              </footer>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
