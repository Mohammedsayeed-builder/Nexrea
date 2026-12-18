import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const damp = (current, target, lambda, dt) => THREE.MathUtils.damp(current, target, lambda, dt);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundedRectShape(width, height, radius) {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  const r = Math.min(radius, width / 2, height / 2);
  shape.moveTo(x + r, y);
  shape.lineTo(x + width - r, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + r);
  shape.lineTo(x + width, y + height - r);
  shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  shape.lineTo(x + r, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  return shape;
}

function makeEnvironmentTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  const base = ctx.createLinearGradient(0, 0, 0, 512);
  base.addColorStop(0, "#0b1716");
  base.addColorStop(0.42, "#060d0d");
  base.addColorStop(1, "#020404");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 1024, 512);

  const overhead = ctx.createRadialGradient(512, 40, 10, 512, 40, 330);
  overhead.addColorStop(0, "rgba(255,255,255,0.92)");
  overhead.addColorStop(0.28, "rgba(214,255,241,0.38)");
  overhead.addColorStop(1, "rgba(214,255,241,0)");
  ctx.fillStyle = overhead;
  ctx.fillRect(0, 0, 1024, 512);

  const mint = ctx.createLinearGradient(130, 0, 330, 0);
  mint.addColorStop(0, "rgba(124,245,207,0)");
  mint.addColorStop(0.5, "rgba(124,245,207,0.55)");
  mint.addColorStop(1, "rgba(124,245,207,0)");
  ctx.fillStyle = mint;
  ctx.fillRect(80, 60, 300, 452);

  const amber = ctx.createLinearGradient(710, 0, 940, 0);
  amber.addColorStop(0, "rgba(255,178,107,0)");
  amber.addColorStop(0.5, "rgba(255,178,107,0.42)");
  amber.addColorStop(1, "rgba(255,178,107,0)");
  ctx.fillStyle = amber;
  ctx.fillRect(680, 120, 300, 392);

  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 5; i += 1) {
    const x = 120 + i * 190;
    const y = 300 + (i % 3) * 40;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 90);
    glow.addColorStop(0, i % 2 ? "rgba(255,178,107,0.22)" : "rgba(124,245,207,0.2)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - 90, y - 90, 180, 180);
  }
  ctx.globalCompositeOperation = "source-over";

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function makeEtchTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1280;
  const ctx = canvas.getContext("2d");
  const rand = mulberry32(7419);
  ctx.clearRect(0, 0, 1024, 1280);

  const mint = "rgba(124,245,207,";
  const amber = "rgba(255,178,107,";
  const white = "rgba(236,255,248,";

  ctx.save();
  ctx.strokeStyle = mint + "0.5)";
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 42, 940, 1196);
  ctx.strokeStyle = mint + "0.16)";
  ctx.lineWidth = 1;
  ctx.strokeRect(58, 58, 908, 1164);

  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.arc(512, 610, 260 + i * 38, 0, Math.PI * 2);
    ctx.strokeStyle = i % 2 ? amber + "0.12)" : mint + "0.14)";
    ctx.stroke();
  }

  ctx.setLineDash([2, 12]);
  ctx.beginPath();
  ctx.arc(512, 610, 408, 0, Math.PI * 2);
  ctx.strokeStyle = white + "0.12)";
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.font = "500 24px 'Geist Mono', ui-monospace, monospace";
  ctx.fillStyle = mint + "0.62)";
  ctx.fillText("APK / EVIDENCE CORE", 74, 112);
  ctx.fillStyle = white + "0.32)";
  ctx.fillText("STATIC · BOUNDED · TRACEABLE", 74, 148);
  ctx.textAlign = "right";
  ctx.fillStyle = amber + "0.65)";
  ctx.fillText("NEXREA 2.0.0", 950, 112);
  ctx.textAlign = "left";

  const labels = [
    ["MANIFEST", 84, 330],
    ["DEX", 84, 560],
    ["RESOURCES", 84, 790],
    ["SIGNATURE", 84, 1000],
    ["GRAPH", 742, 330],
    ["EVIDENCE", 742, 560],
    ["ARTIFACTS", 742, 790],
    ["INTEGRITY", 742, 1000],
  ];
  ctx.font = "500 19px 'Geist Mono', ui-monospace, monospace";
  labels.forEach(([label, x, y], index) => {
    ctx.fillStyle = index % 3 === 1 ? amber + "0.55)" : mint + "0.5)";
    ctx.fillText(label, x, y);
    ctx.fillStyle = white + "0.18)";
    ctx.fillRect(x, y + 16, 170, 1);
  });

  for (let i = 0; i < 9; i += 1) {
    const x = 300 + (i % 3) * 160;
    const y = 300 + Math.floor(i / 3) * 240;
    ctx.strokeStyle = i % 2 ? amber + "0.3)" : mint + "0.34)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 68, y);
    ctx.lineTo(x + 68, y + 34);
    ctx.lineTo(x + 112, y + 34);
    ctx.lineTo(x + 112, y + 78);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 112, y + 78, 4, 0, Math.PI * 2);
    ctx.fillStyle = mint + "0.55)";
    ctx.fill();
  }

  for (let i = 0; i < 42; i += 1) {
    const x = 300 + Math.floor(rand() * 30) * 14;
    const y = 850 + Math.floor(rand() * 14) * 14;
    ctx.fillStyle = rand() > 0.72 ? amber + "0.42)" : white + (0.12 + rand() * 0.18) + ")";
    ctx.fillRect(x, y, 5 + rand() * 5, 3);
  }

  ctx.font = "400 16px 'Geist Mono', ui-monospace, monospace";
  for (let row = 0; row < 7; row += 1) {
    let x = 330;
    const y = 412 + row * 36;
    for (let col = 0; col < 22; col += 1) {
      ctx.fillStyle = col % 7 === 0 ? amber + "0.42)" : mint + (0.16 + rand() * 0.26) + ")";
      const width = 4 + Math.floor(rand() * 12);
      ctx.fillRect(x, y, width, 3);
      x += width + 6;
    }
  }

  ctx.strokeStyle = mint + "0.42)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(512, 610 - 230);
  ctx.lineTo(512, 610 + 230);
  ctx.moveTo(512 - 230, 610);
  ctx.lineTo(512 + 230, 610);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(512, 610, 74, 0, Math.PI * 2);
  ctx.strokeStyle = amber + "0.55)";
  ctx.stroke();

  ctx.font = "500 15px 'Geist Mono', ui-monospace, monospace";
  ctx.fillStyle = white + "0.26)";
  ctx.fillText("SHA-256 · TARGET IDENTITY · EVIDENCE INDEX", 74, 1208);
  ctx.textAlign = "right";
  ctx.fillStyle = mint + "0.34)";
  ctx.fillText("ev_<64 hex>", 950, 1208);
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function makeGlowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.18, "rgba(196,255,235,0.72)");
  gradient.addColorStop(0.48, "rgba(124,245,207,0.2)");
  gradient.addColorStop(1, "rgba(124,245,207,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeAmberGlowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.2, "rgba(255,214,170,0.68)");
  gradient.addColorStop(0.5, "rgba(255,178,107,0.2)");
  gradient.addColorStop(1, "rgba(255,178,107,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeScanTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createLinearGradient(0, 0, 512, 0);
  gradient.addColorStop(0, "rgba(124,245,207,0)");
  gradient.addColorStop(0.35, "rgba(124,245,207,0.26)");
  gradient.addColorStop(0.5, "rgba(232,255,248,0.95)");
  gradient.addColorStop(0.65, "rgba(124,245,207,0.26)");
  gradient.addColorStop(1, "rgba(124,245,207,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 24, 512, 16);
  const vertical = ctx.createLinearGradient(0, 0, 0, 64);
  vertical.addColorStop(0, "rgba(124,245,207,0)");
  vertical.addColorStop(0.5, "rgba(124,245,207,0.16)");
  vertical.addColorStop(1, "rgba(124,245,207,0)");
  ctx.fillStyle = vertical;
  ctx.fillRect(0, 0, 512, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeShadowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  gradient.addColorStop(0, "rgba(0,0,0,0.72)");
  gradient.addColorStop(0.55, "rgba(0,0,0,0.26)");
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

export function createNexreaScene(options) {
  const {
    canvas,
    container,
    fallbackNote,
    onReady = () => {},
    onPauseChange = () => {},
    onError = () => {},
  } = options;

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const saveData = Boolean(connection && connection.saveData);
  const deviceMemory = navigator.deviceMemory || 8;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });
  } catch (error) {
    onError(error);
    throw error;
  }

  const gl = renderer.getContext();
  const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
  const rendererName = debugInfo ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)) : "";
  const softwareRenderer = /swiftshader|llvmpipe|software|softpipe|mesa offscreen/i.test(rendererName);
  const lowPower = softwareRenderer || deviceMemory <= 4 || saveData;
  const pixelRatio = lowPower ? 1 : Math.min(window.devicePixelRatio || 1, 1.75);

  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = false;
  renderer.setClearColor(0x050808, 0);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x050809, 0.048);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  camera.position.set(0, 0.75, 9.8);
  camera.lookAt(0, 0.05, 0);

  const world = new THREE.Group();
  scene.add(world);

  const envTexture = makeEnvironmentTexture();
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTarget = pmrem.fromEquirectangular(envTexture);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = lowPower ? 0.7 : 1;
  envTexture.dispose();
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xbaffea, 0x020404, 0.32);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff6e8, 2.4);
  key.position.set(5, 6.5, 8);
  scene.add(key);

  const fill = new THREE.PointLight(0x7cf5cf, 24, 18, 2);
  fill.position.set(-4, 1.8, 4.5);
  scene.add(fill);

  const faceFill = new THREE.PointLight(0x8dffe0, 9, 12, 2);
  faceFill.position.set(-2.6, 1.4, 5.4);
  scene.add(faceFill);

  const rim = new THREE.PointLight(0xffb26b, 16, 16, 2);
  rim.position.set(4.5, -1.2, 2.5);
  scene.add(rim);

  const spot = new THREE.SpotLight(0xd8fff3, 32, 22, 0.62, 1, 2);
  spot.position.set(0.5, 7, 4);
  spot.target.position.set(0, 0, 0);
  scene.add(spot, spot.target);

  /* ------------------------------------------------------------------------
     Artifact
     ------------------------------------------------------------------------ */

  const artifact = new THREE.Group();
  artifact.position.set(-1.7, 0.15, 0);
  artifact.rotation.set(0.12, -0.38, 0.02);
  world.add(artifact);

  const slabW = 2.15;
  const slabH = 2.75;
  const shellShape = roundedRectShape(slabW, slabH, 0.27);
  const shellGeometry = new THREE.ExtrudeGeometry(shellShape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: 0.05,
    bevelThickness: 0.05,
    curveSegments: 20,
    steps: 1,
  });
  shellGeometry.center();

  const shellMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x0b1415,
    metalness: 0.94,
    roughness: 0.24,
    clearcoat: 0.6,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.15,
  });
  const shell = new THREE.Mesh(shellGeometry, shellMaterial);
  artifact.add(shell);

  const insetShape = roundedRectShape(slabW * 0.91, slabH * 0.925, 0.23);
  const insetGeometry = new THREE.ExtrudeGeometry(insetShape, {
    depth: 0.018,
    bevelEnabled: false,
    curveSegments: 20,
    steps: 1,
  });
  insetGeometry.center();

  const backplate = new THREE.Mesh(
    new THREE.PlaneGeometry(slabW * 0.9, slabH * 0.915),
    new THREE.MeshBasicMaterial({ color: 0x031a16, toneMapped: false }),
  );
  backplate.position.z = 0.1555;
  artifact.add(backplate);

  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x7cf5cf,
    metalness: 0.12,
    roughness: 0.08,
    transparent: true,
    opacity: 0.07,
    envMapIntensity: 0.25,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  const glass = new THREE.Mesh(insetGeometry, glassMaterial);
  glass.position.z = 0.166;
  artifact.add(glass);

  const faceGeometry = new THREE.PlaneGeometry(slabW * 0.85, slabH * 0.885, 1, 1);
  const etchTexture = makeEtchTexture();
  etchTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const etchMaterial = new THREE.MeshBasicMaterial({
    map: etchTexture,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const etchedFace = new THREE.Mesh(faceGeometry, etchMaterial);
  etchedFace.position.z = 0.181;
  artifact.add(etchedFace);

  const layerMaterials = [];
  const layerMeshes = [];
  const layerConfigs = [
    { z: -0.24, y: 0, scale: 1.035, opacity: 0.24, color: 0x7cf5cf },
    { z: 0.31, y: 0, scale: 0.965, opacity: 0.2, color: 0xffb26b },
  ];
  layerConfigs.forEach((config) => {
    const layerShape = roundedRectShape(slabW * config.scale, slabH * config.scale, 0.26);
    const layerGeometry = new THREE.ExtrudeGeometry(layerShape, {
      depth: 0.022,
      bevelEnabled: false,
      curveSegments: 18,
      steps: 1,
    });
    layerGeometry.center();
    const material = new THREE.MeshPhysicalMaterial({
      color: config.color,
      metalness: 0.15,
      roughness: 0.12,
      transparent: true,
      opacity: config.opacity,
      envMapIntensity: 1.2,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    layerMaterials.push(material);
    const mesh = new THREE.Mesh(layerGeometry, material);
    mesh.position.z = config.z;
    mesh.userData.baseZ = config.z;
    artifact.add(mesh);
    layerMeshes.push(mesh);
  });

  const trimMaterial = new THREE.MeshBasicMaterial({
    color: 0x7cf5cf,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const trimShape = roundedRectShape(slabW * 1.01, slabH * 1.01, 0.28);
  const trimPoints = trimShape.getPoints(120).map((point) => new THREE.Vector3(point.x, point.y, 0.176));
  trimPoints.push(trimPoints[0].clone());
  const trimCurve = new THREE.CatmullRomCurve3(trimPoints, false, "centripetal");
  const trimGeometry = new THREE.TubeGeometry(trimCurve, 240, 0.008, 5, false);
  const trim = new THREE.Mesh(trimGeometry, trimMaterial);
  artifact.add(trim);

  const boltMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x2d3c3a,
    metalness: 1,
    roughness: 0.28,
    envMapIntensity: 1.2,
  });
  const boltGeometry = new THREE.CylinderGeometry(0.035, 0.035, 0.03, 16);
  const boltPositions = [
    [-slabW * 0.41, slabH * 0.43],
    [slabW * 0.41, slabH * 0.43],
    [-slabW * 0.41, -slabH * 0.43],
    [slabW * 0.41, -slabH * 0.43],
  ];
  boltPositions.forEach(([x, y]) => {
    const bolt = new THREE.Mesh(boltGeometry, boltMaterial);
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(x, y, 0.19);
    artifact.add(bolt);
  });

  const scanTexture = makeScanTexture();
  const scanMaterial = new THREE.MeshBasicMaterial({
    map: scanTexture,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const scanPlane = new THREE.Mesh(new THREE.PlaneGeometry(slabW * 0.86, 0.2), scanMaterial);
  scanPlane.position.set(0, 0, 0.205);
  artifact.add(scanPlane);

  const scanGlowMaterial = new THREE.MeshBasicMaterial({
    color: 0x9dffe6,
    transparent: true,
    opacity: 0.09,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const scanGlow = new THREE.Mesh(new THREE.PlaneGeometry(slabW * 0.86, 1.1), scanGlowMaterial);
  scanGlow.position.z = 0.2;
  artifact.add(scanGlow);

  const haloMaterial = new THREE.MeshBasicMaterial({
    color: 0x7cf5cf,
    transparent: true,
    opacity: 0.18,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const halo = new THREE.Mesh(new THREE.TorusGeometry(1.82, 0.005, 6, 180), haloMaterial);
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -1.62;
  artifact.add(halo);

  const tickMaterial = new THREE.MeshBasicMaterial({
    color: 0x7cf5cf,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const tickGeometry = new THREE.BoxGeometry(0.014, 0.001, 0.1);
  const tickMesh = new THREE.InstancedMesh(tickGeometry, tickMaterial, 44);
  const tickDummy = new THREE.Object3D();
  for (let i = 0; i < 44; i += 1) {
    const angle = (i / 44) * Math.PI * 2;
    const radius = i % 11 === 0 ? 1.92 : 1.86;
    tickDummy.position.set(Math.cos(angle) * radius, -1.62, Math.sin(angle) * radius);
    tickDummy.rotation.set(0, -angle, 0);
    tickDummy.updateMatrix();
    tickMesh.setMatrixAt(i, tickDummy.matrix);
  }
  tickMesh.instanceMatrix.needsUpdate = true;
  artifact.add(tickMesh);

  /* ------------------------------------------------------------------------
     Provenance graph
     ------------------------------------------------------------------------ */

  const graph = new THREE.Group();
  graph.position.set(2.25, 0.32, -0.3);
  world.add(graph);

  const rand = mulberry32(20260200);
  const nodePositions = [];
  const hubPositions = [
    new THREE.Vector3(0.06, 1.26, 0.12),
    new THREE.Vector3(1.02, 0.18, 0.28),
    new THREE.Vector3(-0.78, -0.58, 0.24),
    new THREE.Vector3(0.22, -1.26, -0.2),
  ];
  for (let i = 0; i < 30; i += 1) {
    const phi = Math.acos(2 * rand() - 1);
    const theta = rand() * Math.PI * 2;
    const radius = 0.58 + 0.42 * Math.cbrt(rand());
    nodePositions.push(
      new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta) * radius * 1.08,
        Math.cos(phi) * radius * 1.52,
        Math.sin(phi) * Math.sin(theta) * radius * 0.86,
      ),
    );
  }
  const corePositions = nodePositions.slice();
  nodePositions.push(...hubPositions);

  const nodeGeometry = new THREE.IcosahedronGeometry(1, 1);
  const nodeMaterial = new THREE.MeshStandardMaterial({
    color: 0x0b201b,
    emissive: 0x63f1ca,
    emissiveIntensity: 1.7,
    metalness: 0.35,
    roughness: 0.28,
    toneMapped: false,
  });
  const nodes = new THREE.InstancedMesh(nodeGeometry, nodeMaterial, corePositions.length);
  const hubMaterial = new THREE.MeshStandardMaterial({
    color: 0x28190d,
    emissive: 0xffa95c,
    emissiveIntensity: 2,
    metalness: 0.3,
    roughness: 0.26,
    toneMapped: false,
  });
  const hubs = new THREE.InstancedMesh(nodeGeometry, hubMaterial, hubPositions.length);
  const nodeDummy = new THREE.Object3D();
  corePositions.forEach((position, index) => {
    const scale = 0.04 + rand() * 0.052;
    nodeDummy.position.copy(position);
    nodeDummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    nodeDummy.scale.setScalar(scale);
    nodeDummy.updateMatrix();
    nodes.setMatrixAt(index, nodeDummy.matrix);
  });
  hubPositions.forEach((position, index) => {
    nodeDummy.position.copy(position);
    nodeDummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    nodeDummy.scale.setScalar(0.092);
    nodeDummy.updateMatrix();
    hubs.setMatrixAt(index, nodeDummy.matrix);
  });
  nodes.instanceMatrix.needsUpdate = true;
  hubs.instanceMatrix.needsUpdate = true;
  graph.add(nodes, hubs);

  const edgePositions = [];
  const connected = new Set();
  const connect = (a, b, array) => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (connected.has(key)) return;
    connected.add(key);
    array.push(
      nodePositions[a].x, nodePositions[a].y, nodePositions[a].z,
      nodePositions[b].x, nodePositions[b].y, nodePositions[b].z,
    );
  };
  const coreCount = nodePositions.length - hubPositions.length;
  for (let i = 0; i < coreCount; i += 1) {
    const distances = [];
    for (let j = 0; j < coreCount; j += 1) {
      if (i === j) continue;
      distances.push({ index: j, distance: nodePositions[i].distanceToSquared(nodePositions[j]) });
    }
    distances.sort((a, b) => a.distance - b.distance);
    connect(i, distances[0].index, edgePositions);
    if (i % 2 === 0) connect(i, distances[1].index, edgePositions);
  }
  for (let h = coreCount; h < nodePositions.length; h += 1) {
    const distances = [];
    for (let j = 0; j < coreCount; j += 1) {
      distances.push({ index: j, distance: nodePositions[h].distanceToSquared(nodePositions[j]) });
    }
    distances.sort((a, b) => a.distance - b.distance);
    distances.slice(0, 4).forEach((entry) => connect(h, entry.index, edgePositions));
  }
  const edgeGeometry = new THREE.BufferGeometry();
  edgeGeometry.setAttribute("position", new THREE.Float32BufferAttribute(edgePositions, 3));
  const edgeMaterial = new THREE.LineBasicMaterial({
    color: 0x63f1ca,
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const edges = new THREE.LineSegments(edgeGeometry, edgeMaterial);
  graph.add(edges);

  const glowTexture = makeGlowTexture();
  const amberGlowTexture = makeAmberGlowTexture();
  const hubGlows = [];
  hubPositions.forEach((position, index) => {
    const material = new THREE.SpriteMaterial({
      map: index % 2 === 0 ? amberGlowTexture : glowTexture,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.copy(position);
    sprite.scale.setScalar(0.62);
    graph.add(sprite);
    hubGlows.push(sprite);
  });

  const orbitRingMaterial = new THREE.MeshBasicMaterial({
    color: 0x7cf5cf,
    transparent: true,
    opacity: 0.17,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const orbitRingA = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.004, 6, 160), orbitRingMaterial);
  orbitRingA.rotation.set(1.12, 0.2, 0.4);
  graph.add(orbitRingA);
  const orbitRingB = new THREE.Mesh(
    new THREE.TorusGeometry(1.38, 0.003, 6, 160),
    new THREE.MeshBasicMaterial({
      color: 0xffb26b,
      transparent: true,
      opacity: 0.15,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  orbitRingB.rotation.set(0.42, 0.8, 1.1);
  graph.add(orbitRingB);

  /* ------------------------------------------------------------------------
     Evidence streams
     ------------------------------------------------------------------------ */

  const curveStarts = [
    new THREE.Vector3(-0.82, 0.85, 0.28),
    new THREE.Vector3(-0.82, 0.05, 0.34),
    new THREE.Vector3(-0.82, -0.8, 0.22),
  ];
  const curveEnds = [
    graph.position.clone().add(hubPositions[0]),
    graph.position.clone().add(hubPositions[1]),
    graph.position.clone().add(hubPositions[2]),
  ];
  const curves = curveStarts.map((start, index) => {
    const end = curveEnds[index];
    const mid = new THREE.Vector3(
      (start.x + end.x) * 0.5,
      Math.max(start.y, end.y) + 0.55 + index * 0.12,
      (start.z + end.z) * 0.5 + 0.5,
    );
    return new THREE.QuadraticBezierCurve3(start, mid, end);
  });

  curves.forEach((curve) => {
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 64, 0.0045, 4, false),
      new THREE.MeshBasicMaterial({
        color: 0x7cf5cf,
        transparent: true,
        opacity: 0.13,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    world.add(tube);
  });

  const packetCount = lowPower ? 28 : 44;
  const packetGeometry = new THREE.OctahedronGeometry(0.036, 0);
  const packetMaterial = new THREE.MeshBasicMaterial({
    color: 0x9dffe6,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const packets = new THREE.InstancedMesh(packetGeometry, packetMaterial, packetCount);
  const packetData = [];
  const packetDummy = new THREE.Object3D();
  for (let i = 0; i < packetCount; i += 1) {
    packetData.push({
      curve: i % curves.length,
      offset: rand(),
      speed: 0.045 + rand() * 0.075,
      size: 0.55 + rand() * 0.9,
    });
  }
  world.add(packets);

  /* ------------------------------------------------------------------------
     Environment details
     ------------------------------------------------------------------------ */

  const groundMaterial = new THREE.MeshStandardMaterial({
    color: 0x030707,
    metalness: 0.75,
    roughness: 0.52,
    transparent: true,
    opacity: 0.92,
  });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(8, 64), groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.64;
  world.add(ground);

  const shadowTexture = makeShadowTexture();
  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    color: 0x000000,
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 3.4), shadowMaterial);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(-1.3, -1.62, 0.1);
  world.add(shadow);

  const grid = new THREE.GridHelper(16, 64, 0x0e2b24, 0x081815);
  grid.position.y = -1.63;
  grid.material.transparent = true;
  grid.material.opacity = 0.28;
  grid.material.depthWrite = false;
  world.add(grid);

  const dustCount = lowPower ? 90 : 160;
  const dustGeometry = new THREE.BufferGeometry();
  const dustPositions = new Float32Array(dustCount * 3);
  const dustColors = new Float32Array(dustCount * 3);
  const dustRand = mulberry32(99123);
  const mintColor = new THREE.Color(0x7cf5cf);
  const amberColor = new THREE.Color(0xffb26b);
  for (let i = 0; i < dustCount; i += 1) {
    dustPositions[i * 3] = (dustRand() - 0.5) * 12;
    dustPositions[i * 3 + 1] = (dustRand() - 0.5) * 6.5;
    dustPositions[i * 3 + 2] = (dustRand() - 0.5) * 7 - 1;
    const color = dustRand() > 0.82 ? amberColor : mintColor;
    dustColors[i * 3] = color.r;
    dustColors[i * 3 + 1] = color.g;
    dustColors[i * 3 + 2] = color.b;
  }
  dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  dustGeometry.setAttribute("color", new THREE.BufferAttribute(dustColors, 3));
  const dustMaterial = new THREE.PointsMaterial({
    size: 0.018,
    vertexColors: true,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    toneMapped: false,
  });
  const dust = new THREE.Points(dustGeometry, dustMaterial);
  world.add(dust);

  /* ------------------------------------------------------------------------
     Postprocessing
     ------------------------------------------------------------------------ */

  let composer = null;
  let bloomPass = null;
  if (!lowPower) {
    composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.62, 0.58, 0.82);
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }

  /* ------------------------------------------------------------------------
     Layout & animation state
     ------------------------------------------------------------------------ */

  const state = {
    mode: "overview",
    modeAmount: 0,
    targetModeAmount: 0,
    intro: reducedMotion ? 1 : 0,
    pointerX: 0,
    pointerY: 0,
    targetPointerX: 0,
    targetPointerY: 0,
    yaw: 0,
    pitch: 0,
    paused: false,
    visible: true,
    disposed: false,
    elapsed: 0,
    frame: 0,
  };

  let width = 1;
  let height = 1;
  let aspect = 1;

  const modeSettings = {
    overview: { spread: 0, rotateY: -0.38, rotateX: 0.12, graphScale: 1, cameraX: 0, cameraZ: 9.8 },
    layers: { spread: 1, rotateY: -0.58, rotateX: 0.2, graphScale: 0.94, cameraX: -0.1, cameraZ: 9.35 },
    provenance: { spread: 0.16, rotateY: -0.3, rotateX: 0.1, graphScale: 1.06, cameraX: 0.28, cameraZ: 9.55 },
  };

  function resize() {
    const rect = container.getBoundingClientRect();
    width = Math.max(1, Math.floor(rect.width));
    height = Math.max(1, Math.floor(rect.height));
    aspect = width / height;
    renderer.setPixelRatio(lowPower ? 1 : Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height, false);
    if (composer) {
      composer.setSize(width, height);
      bloomPass.setSize(width, height);
    }
    camera.aspect = aspect;
    const compact = aspect < 0.92;
    camera.fov = compact ? 42 : 34;
    camera.position.z = compact ? 10.9 : 9.8;
    camera.updateProjectionMatrix();

    const fit = clamp(aspect / 1.18, 0.7, 1);
    world.scale.setScalar(fit);
    world.position.y = compact ? 0.08 : 0;
    artifact.position.x = compact ? -0.92 : -1.7;
    artifact.position.y = compact ? 0.2 : 0.15;
    artifact.scale.setScalar(compact ? 0.9 : 1);
    graph.position.x = compact ? 1.36 : 2.25;
    graph.position.y = compact ? 0.58 : 0.32;
    graph.scale.setScalar(compact ? 0.78 : 1);
    shadow.position.x = compact ? -0.7 : -1.3;
    grid.position.x = 0;
    dust.position.x = 0;
    if (reducedMotion) renderFrame(0);
  }

  function renderFrame(dt) {
    if (state.disposed) return;
    update(dt);
    if (composer && !lowPower) composer.render();
    else renderer.render(scene, camera);
  }

  function update(dt) {
    const t = state.elapsed;
    const intro = state.intro;
    state.frame += 1;

    if (!state.paused && !reducedMotion) {
      state.elapsed += dt;
    }

    state.yaw = damp(state.yaw, state.targetPointerX, 3.2, dt || 0.016);
    state.pitch = damp(state.pitch, state.targetPointerY, 3.2, dt || 0.016);
    const idleYaw = reducedMotion ? 0 : Math.sin(t * 0.17) * 0.022;
    const idlePitch = reducedMotion ? 0 : Math.cos(t * 0.13) * 0.01;
    world.rotation.y = state.yaw + idleYaw;
    world.rotation.x = state.pitch + idlePitch;

    const settings = modeSettings[state.mode];
    state.modeAmount = damp(state.modeAmount, state.targetModeAmount, 4, dt || 0.016);
    const spreadAmount = settings.spread * intro;
    artifact.rotation.x = damp(artifact.rotation.x, settings.rotateX, 3, dt || 0.016);
    artifact.rotation.y = damp(artifact.rotation.y, settings.rotateY, 3, dt || 0.016);
    artifact.rotation.z = 0.02 + Math.sin(t * 0.22) * (reducedMotion ? 0 : 0.012);
    artifact.position.y = (aspect < 0.92 ? 0.2 : 0.15) + Math.sin(t * 0.52) * (reducedMotion ? 0 : 0.035);

    layerMeshes.forEach((mesh, index) => {
      const direction = index === 0 ? -1 : 1;
      const base = mesh.userData.baseZ;
      mesh.position.z = base + direction * spreadAmount * 0.6;
      mesh.position.y = direction * spreadAmount * 0.08;
      mesh.rotation.x = direction * spreadAmount * 0.055;
      mesh.rotation.y = direction * spreadAmount * 0.03;
      const restOpacity = index === 0 ? 0.16 : 0.045;
      layerMaterials[index].opacity = restOpacity * (0.8 + spreadAmount * 1.1);
    });

    graph.scale.setScalar((aspect < 0.92 ? 0.78 : 1) * (1 + (settings.graphScale - 1) * state.modeAmount));
    graph.rotation.y = (reducedMotion ? 0 : Math.sin(t * 0.09) * 0.07) + state.modeAmount * 0.22;
    graph.rotation.x = (reducedMotion ? 0 : Math.cos(t * 0.08) * 0.025) + state.modeAmount * 0.04;

    const introScale = 0.94 + intro * 0.06;
    artifact.scale.setScalar((aspect < 0.92 ? 0.9 : 1) * introScale);

    nodeMaterial.emissiveIntensity = 1.4 + intro * 0.45 + Math.sin(t * 1.6) * (reducedMotion ? 0 : 0.22);
    hubMaterial.emissiveIntensity = 1.8 + intro * 0.3 + Math.sin(t * 1.2 + 1.7) * (reducedMotion ? 0 : 0.3);
    edgeMaterial.opacity = 0.08 + intro * 0.22 + state.modeAmount * 0.12;
    hubGlows.forEach((sprite, index) => {
      sprite.material.opacity = (0.2 + intro * 0.25) + Math.sin(t * 1.3 + index) * (reducedMotion ? 0 : 0.08);
      sprite.scale.setScalar(0.52 + intro * 0.16 + (index % 2) * 0.1);
    });
    orbitRingA.rotation.z = (reducedMotion ? 0 : t * 0.035) + 0.4;
    orbitRingB.rotation.x = (reducedMotion ? 0 : -t * 0.028) + 0.42;

    const scanY = -1.18 + ((state.elapsed * 0.2) % 1) * 2.36;
    scanPlane.position.y = scanY;
    scanGlow.position.y = scanY;
    scanMaterial.opacity = (0.36 + intro * 0.3) * (state.mode === "layers" ? 0.45 : 1);
    scanGlowMaterial.opacity = 0.045 * (state.mode === "layers" ? 0.4 : 1);
    scanGlow.scale.y = 0.9 + Math.sin(t * 2.1) * (reducedMotion ? 0 : 0.08);

    haloMaterial.opacity = 0.1 + intro * 0.08;
    tickMaterial.opacity = 0.2 + intro * 0.12;
    tickMesh.rotation.y = reducedMotion ? 0 : t * 0.015;

    packets.visible = intro > 0.2;
    const packetSpeedBoost = state.mode === "provenance" ? 1.7 : 1;
    for (let i = 0; i < packetCount; i += 1) {
      const packet = packetData[i];
      const progress = (state.elapsed * packet.speed * packetSpeedBoost + packet.offset) % 1;
      const point = curves[packet.curve].getPointAt(progress);
      packetDummy.position.copy(point);
      packetDummy.rotation.set(progress * 4 + i, progress * 2, i);
      const pulse = 0.8 + Math.sin(state.elapsed * 2.4 + i) * (reducedMotion ? 0 : 0.22);
      packetDummy.scale.setScalar(packet.size * pulse * (0.5 + intro * 0.5));
      packetDummy.updateMatrix();
      packets.setMatrixAt(i, packetDummy.matrix);
    }
    packets.instanceMatrix.needsUpdate = true;
    packetMaterial.opacity = 0.6 + intro * 0.32 + state.modeAmount * 0.08;

    dust.rotation.y = reducedMotion ? 0 : t * 0.008;
    dustMaterial.opacity = 0.32 + intro * 0.25;

    const targetCameraX = settings.cameraX * state.modeAmount;
    const targetCameraZ = settings.cameraZ - (reducedMotion ? 0 : Math.sin(t * 0.1) * 0.04);
    camera.position.x = damp(camera.position.x, targetCameraX, 2.2, dt || 0.016);
    camera.position.z = damp(camera.position.z, (aspect < 0.92 ? 10.9 : targetCameraZ), 2.2, dt || 0.016);
    camera.lookAt(0, 0.08, 0);

    if (!reducedMotion && state.intro < 1) {
      state.intro = Math.min(1, state.intro + (dt || 0.016) * 0.65);
    }
  }

  let raf = 0;
  let clock = new THREE.Clock();

  function loop() {
    if (state.disposed) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    renderFrame(dt);
    if (!state.paused && !reducedMotion && state.visible && !document.hidden) {
      raf = requestAnimationFrame(loop);
    } else {
      raf = 0;
    }
  }

  function startLoop() {
    if (state.disposed || reducedMotion) return;
    if (!raf && !state.paused && state.visible && !document.hidden) {
      clock.getDelta();
      raf = requestAnimationFrame(loop);
    }
  }

  function stopLoop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  const resizeObserver = new ResizeObserver(() => {
    resize();
  });
  resizeObserver.observe(container);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      state.visible = entries.some((entry) => entry.isIntersecting);
      if (state.visible) startLoop();
      else stopLoop();
    },
    { threshold: 0.08 },
  );
  intersectionObserver.observe(container);

  const onVisibility = () => {
    if (document.hidden) stopLoop();
    else startLoop();
  };
  document.addEventListener("visibilitychange", onVisibility);

  const onMotionChange = (event) => {
    reducedMotion = event.matches;
    if (reducedMotion) {
      stopLoop();
      state.intro = 1;
      renderFrame(0);
    } else {
      startLoop();
    }
  };
  if (motionQuery.addEventListener) motionQuery.addEventListener("change", onMotionChange);
  else motionQuery.addListener(onMotionChange);

  const onContextLost = (event) => {
    event.preventDefault();
    stopLoop();
    container.classList.remove("is-live");
    container.classList.add("is-fallback-only");
    if (fallbackNote) fallbackNote.textContent = "3D context lost — showing the still frame.";
    onPauseChange(true);
  };
  canvas.addEventListener("webglcontextlost", onContextLost);

  resize();
  update(0);
  if (reducedMotion) renderFrame(0);
  else startLoop();

  onReady({ reducedMotion, lowPower, rendererName });

  return {
    setMode(mode) {
      if (!modeSettings[mode]) return;
      state.mode = mode;
      state.targetModeAmount = mode === "overview" ? 0 : mode === "layers" ? 0.55 : 1;
      if (reducedMotion) renderFrame(0);
    },
    replay() {
      state.intro = reducedMotion ? 1 : 0;
      state.elapsed = 0;
      if (state.paused) {
        state.paused = false;
        onPauseChange(false);
      }
      startLoop();
      if (reducedMotion) renderFrame(0);
    },
    togglePause() {
      if (reducedMotion) return state.paused;
      state.paused = !state.paused;
      onPauseChange(state.paused);
      if (state.paused) stopLoop();
      else startLoop();
      return state.paused;
    },
    orbitBy(dx, dy) {
      state.targetPointerX = clamp(state.targetPointerX + dx * 0.0016, -0.2, 0.2);
      state.targetPointerY = clamp(state.targetPointerY + dy * 0.0011, -0.12, 0.12);
      if (reducedMotion) renderFrame(0);
    },
    dispose() {
      state.disposed = true;
      stopLoop();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      if (motionQuery.removeEventListener) motionQuery.removeEventListener("change", onMotionChange);
      else motionQuery.removeListener(onMotionChange);
      if (composer) composer.dispose();
      renderer.dispose();
    },
  };
}
