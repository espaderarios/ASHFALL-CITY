import * as THREE from "three";
import { EXRLoader } from "three/examples/jsm/loaders/EXRLoader.js";
import { mapState } from "../../ui/map/mapState";
import {
  CAMERA_FAR_DISTANCE,
  DIRECTIONAL_SHADOW_MAP_SIZE,
  HIGH_FRAME_RATE,
  LOW_FRAME_RATE,
  MAX_RENDER_PIXEL_RATIO,
  MIN_RENDER_PIXEL_RATIO,
  RENDER_PIXEL_RATIO_STEP_DOWN,
  RENDER_PIXEL_RATIO_STEP_UP,
  SHADOW_REFRESH_INTERVAL_FRAMES,
  SHADOW_UPDATE_RADIUS,
} from "../config";
import { assetUrl } from "../core/assetUrl";
import type { WorldBounds } from "../physics/collision";
import { debugLog } from "../core/debugLog";

const BACKGROUND_COLOR = "#202523";
const UNDERWATER_COLOR = "#0b3b49";

/** Renderer, scene, camera, lights and sky. */
export function createStage(canvas: HTMLCanvasElement) {
  let disposed = false;
  const scene = new THREE.Scene();
  let surfaceBackground: THREE.Color | THREE.Texture = new THREE.Color(BACKGROUND_COLOR);
  const underwaterBackground = new THREE.Color(UNDERWATER_COLOR);
  scene.background = surfaceBackground;
  const surfaceFog = new THREE.Fog(BACKGROUND_COLOR, 24, 76);
  const underwaterFog = new THREE.Fog(UNDERWATER_COLOR, 8, 68);
  scene.fog = surfaceFog;

  // A capped pixel ratio and no MSAA pass are large GPU wins on integrated
  // graphics.
  const camera = new THREE.PerspectiveCamera(54, 1, 0.1, CAMERA_FAR_DISTANCE);
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: "high-performance",
  });
  const maxPixelRatio = Math.min(window.devicePixelRatio || 1, MAX_RENDER_PIXEL_RATIO);
  let pixelRatio = maxPixelRatio;
  renderer.setPixelRatio(pixelRatio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false; // render() decides when
  renderer.shadowMap.needsUpdate = true;
  // Basic PCF is cheaper than PCFSoft while retaining dynamic shadows.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  if (import.meta.env.DEV) {
    debugLog("[performance] Rendering profile:", {
      antialias: false,
      pixelRatio,
      shadowMap: `${DIRECTIONAL_SHADOW_MAP_SIZE}x${DIRECTIONAL_SHADOW_MAP_SIZE}`,
      shadowType: "PCFShadowMap",
      cameraFarPlane: camera.far,
    });
  }

  const surfaceHemisphere = new THREE.HemisphereLight("#c0c2ca", "#454b4a", 1.8);
  scene.add(surfaceHemisphere);
  // Keeps submerged buildings visible while the directional light still casts
  // shadows.
  const underwaterHemisphere = new THREE.HemisphereLight("#78b6c5", "#102b35", 0);
  scene.add(underwaterHemisphere);

  const moonlight = new THREE.DirectionalLight("#89958f", 2.2);
  moonlight.position.set(-12, 22, 8);
  moonlight.castShadow = true;
  moonlight.shadow.mapSize.set(DIRECTIONAL_SHADOW_MAP_SIZE, DIRECTIONAL_SHADOW_MAP_SIZE);
  moonlight.shadow.camera.left = -28;
  moonlight.shadow.camera.right = 28;
  moonlight.shadow.camera.top = 36;
  moonlight.shadow.camera.bottom = -36;
  scene.add(moonlight);

  let underwater = false;
  const setUnderwater = (enabled: boolean) => {
    if (underwater === enabled) return;
    underwater = enabled;
    scene.fog = enabled ? underwaterFog : surfaceFog;
    scene.background = enabled ? underwaterBackground : surfaceBackground;
    surfaceHemisphere.intensity = enabled ? 0.38 : 1.8;
    underwaterHemisphere.intensity = enabled ? 0.72 : 0;
    moonlight.intensity = enabled ? 1.15 : 2.2;
    moonlight.color.set(enabled ? "#83b6c4" : "#89958f");
    scene.environmentIntensity = enabled ? 0.32 : 0.5;
  };

  let skyTexture: THREE.Texture | null = null;
  new EXRLoader().load(
    assetUrl("/assets/environment/sky.exr"),
    (texture) => {
      if (disposed) {
        texture.dispose();
        return;
      }
      texture.mapping = THREE.EquirectangularReflectionMapping;
      skyTexture = texture;
      surfaceBackground = texture;
      if (!underwater) scene.background = texture;
      scene.environment = texture; // lets the sky light the materials
      scene.environmentIntensity = underwater ? 0.32 : 0.5;
      scene.backgroundIntensity = 1;
    },
    undefined,
    (error) => console.error("Failed to load sky.exr.", error),
  );

  const updateSize = () => {
    const { clientWidth, clientHeight } = canvas;
    if (clientWidth === 0 || clientHeight === 0) return;
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
  };
  const resizeObserver = new ResizeObserver(updateSize);
  resizeObserver.observe(canvas);
  updateSize();

  /** One-off top-down render of the whole world for the minimap. */
  const captureMap = (bounds: WorldBounds, hidden: THREE.Object3D) => {
    const { minX, maxX, minZ, maxZ } = bounds;
    const size = Math.max(maxX - minX, maxZ - minZ);
    const centerX = (minX + maxX) / 2;
    const centerZ = (minZ + maxZ) / 2;
    const half = size / 2;
    const top = new THREE.OrthographicCamera(-half, half, half, -half, 1, 2000);
    top.position.set(centerX, 1000, centerZ);
    top.up.set(0, 0, -1);
    top.lookAt(centerX, 0, centerZ);
    const { fog, background } = scene;
    scene.fog = null;
    scene.background = new THREE.Color(BACKGROUND_COLOR);
    hidden.visible = false;
    const pixels = Math.min(4096, renderer.capabilities.maxTextureSize);
    const resolution = pixels / renderer.getPixelRatio();
    renderer.setSize(resolution, resolution, false);
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, top);
    const image = new Image();
    image.src = renderer.domElement.toDataURL();
    Object.assign(mapState, { image, size, minX: centerX - half, minZ: centerZ - half });
    scene.fog = fog;
    scene.background = background;
    hidden.visible = true;
    updateSize();
  };

  let frames = 0;
  let elapsed = 0;
  /** Lowers the resolution if the last two seconds ran slowly. */
  const trackFrameRate = (seconds: number) => {
    if (seconds > 0.5) return; // the tab was hidden or stalled on loading
    frames += 1;
    elapsed += seconds;
    if (elapsed < 2) return;
    const fps = frames / elapsed;
    frames = 0;
    elapsed = 0;
    if (import.meta.env.DEV) {
      const { calls, triangles } = renderer.info.render;
      debugLog(
        `[performance] ${fps.toFixed(0)} fps, ${calls} draw calls, ${triangles} triangles, pixel ratio ${pixelRatio}`,
      );
    }
    let nextPixelRatio = pixelRatio;

    if (fps < LOW_FRAME_RATE) {
      nextPixelRatio = Math.max(
        MIN_RENDER_PIXEL_RATIO,
        pixelRatio - RENDER_PIXEL_RATIO_STEP_DOWN,
      );
    } else if (fps >= HIGH_FRAME_RATE && pixelRatio < maxPixelRatio) {
      // Recover gradually so resolution changes are less noticeable.
      nextPixelRatio = Math.min(
        maxPixelRatio,
        pixelRatio + RENDER_PIXEL_RATIO_STEP_UP,
      );
    }

    if (Math.abs(nextPixelRatio - pixelRatio) < 0.001) return;
    pixelRatio = nextPixelRatio;
    renderer.setPixelRatio(pixelRatio);
    updateSize();
  };

  let shadowFramesSinceRefresh = 0;
  let wasInsideShadowArea = false;

  return {
    scene,
    camera,
    renderer,
    setUnderwater,
    captureMap,
    trackFrameRate,
    render: (focus: THREE.Vector3) => {
      const insideShadowArea =
        Math.hypot(focus.x, focus.z) < SHADOW_UPDATE_RADIUS;

      if (insideShadowArea) {
        // Refresh immediately on entering the shadow area, then every few
        // rendered frames rather than recalculating the map every frame.
        if (
          !wasInsideShadowArea ||
          shadowFramesSinceRefresh >= SHADOW_REFRESH_INTERVAL_FRAMES - 1
        ) {
          renderer.shadowMap.needsUpdate = true;
          shadowFramesSinceRefresh = 0;
        } else {
          shadowFramesSinceRefresh += 1;
        }
      } else {
        shadowFramesSinceRefresh = 0;
      }

      wasInsideShadowArea = insideShadowArea;
      renderer.render(scene, camera);
    },
    stopResizing: () => resizeObserver.disconnect(),
    /** Call after the scene's objects have been disposed. */
    dispose: () => {
      disposed = true;
      skyTexture?.dispose();
      renderer.dispose();
    },
  };
}
