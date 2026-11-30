import { useEffect, useRef, useState } from "react";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera.js";
import { Engine } from "@babylonjs/core/Engines/engine.js";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight.js";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight.js";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer.js";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture.js";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial.js";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder.js";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder.js";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder.js";
import { CreateLines } from "@babylonjs/core/Meshes/Builders/linesBuilder.js";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder.js";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder.js";
import { Mesh } from "@babylonjs/core/Meshes/mesh.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader.js";
import { Scene } from "@babylonjs/core/scene.js";
import "@babylonjs/loaders/glTF/glTFFileLoader.js";
import "@babylonjs/loaders/glTF/2.0/index.js";
import {
  getBatteryPlacementMm,
  getExplodedOffsetMm,
  getFallbackDimensionsMm,
  getFrameDeckMm,
  getFrameMountPointsMm,
  getMotorMountOutlineMm,
  getMotorOriginsMm,
  getMotorSeatHeightMm,
  getPropellerHubDiameterMm,
  getPropellerSweepDiameterMm,
  getPropellerVariant,
  MM_TO_SCENE,
  STACK_GROMMET_MM,
  toSceneVectorMm,
} from "../assembly/assemblyTransforms";
import {
  detectUnitScale,
  getPointBounds,
  getRotorFitScale,
  measureFrameMounts,
  measureRotorAnchor,
} from "../assembly/modelAnchors";
import {
  createBatteryGeometry,
  createBoardGeometry,
  createFrameGeometry,
  createMotorGeometry,
  createPropellerGeometry,
} from "../assembly/partGeometry";
import { getCameraView } from "../assembly/cameraViews";
import { supportsWebGL } from "../assembly/webglSupport";
import { getFrameServoPositionsMm } from "../utils/frameHardware";

const FIXED_UNIT_SCALE = 0.001; // 1 mm -> 0.001 Babylon units (meters)

const createMaterial = (scene, name, hex, emissive = false) => {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = Color3.FromHexString(hex);
  material.specularColor = new Color3(0.18, 0.2, 0.19);
  if (emissive) {
    material.emissiveColor = Color3.FromHexString(hex).scale(0.16);
  }
  return material;
};

const tagFallbackMeshes = (meshes, componentType, variant = null) => {
  meshes.forEach((mesh) => {
    mesh.metadata = {
      ...(mesh.metadata || {}),
      componentType,
      assemblyFallback: true,
      propellerVariant: variant,
    };
  });
};

const getGroupBounds = (meshes) => {
  let min = new Vector3(
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
  );
  let max = new Vector3(
    Number.NEGATIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  );
  let hasFiniteBounds = false;

  meshes.forEach((mesh) => {
    if (!mesh?.getBoundingInfo) return;
    mesh.computeWorldMatrix(true);
    const box = mesh.getBoundingInfo()?.boundingBox;
    if (!box) return;
    const { minimumWorld, maximumWorld } = box;
    if (
      !Number.isFinite(minimumWorld.x) ||
      !Number.isFinite(minimumWorld.y) ||
      !Number.isFinite(minimumWorld.z) ||
      !Number.isFinite(maximumWorld.x) ||
      !Number.isFinite(maximumWorld.y) ||
      !Number.isFinite(maximumWorld.z)
    ) {
      return;
    }
    min = Vector3.Minimize(min, minimumWorld);
    max = Vector3.Maximize(max, maximumWorld);
    hasFiniteBounds = true;
  });

  return hasFiniteBounds ? { min, max } : null;
};

// Bake every imported mesh's full node transform into its vertices once, so
// clones placed under an assembly root keep the authored geometry exactly
// (glTF node transforms and parent nodes are otherwise lost on re-parenting).
// Returns the flat vertex positions of the whole model in model units.
// glTF parts arrive as PBR with no environment map, so near-black carbon and
// metal render as silhouettes against a dark backdrop. Lift them into a
// readable carbon grey with a satin finish; texture detail is kept.
const DARK_ALBEDO_FLOOR = 0.2;
const liftDarkMaterial = (material) => {
  if (!material || material.__carbonLifted) return;
  material.__carbonLifted = true;
  if ("metallic" in material) {
    if (material.metallic == null || material.metallic > 0.4) material.metallic = 0.4;
    if (material.roughness == null || material.roughness < 0.42) material.roughness = 0.42;
  }
  const color = material.albedoColor || material.diffuseColor;
  if (!color) return;
  const luminance = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
  if (luminance < DARK_ALBEDO_FLOOR) {
    const lift = DARK_ALBEDO_FLOOR - luminance;
    color.r += lift;
    color.g += lift;
    color.b += lift * 1.12;
  }
};

const prepareSourceMeshes = (meshes) => {
  if (meshes.__prepared) return meshes.__prepared;
  const positions = [];
  meshes.forEach((mesh) => {
    if (!mesh?.getVerticesData) return;
    mesh.computeWorldMatrix(true);
    const world = mesh.getWorldMatrix().clone();
    mesh.setParent(null);
    mesh.position = Vector3.Zero();
    mesh.rotationQuaternion = null;
    mesh.rotation = Vector3.Zero();
    mesh.scaling = new Vector3(1, 1, 1);
    if (mesh.getTotalVertices?.() > 0) {
      mesh.bakeTransformIntoVertices(world);
      const data = mesh.getVerticesData(VertexBuffer.PositionKind);
      if (data) {
        for (let index = 0; index < data.length; index += 1) positions.push(data[index]);
      }
    }
  });
  meshes.__prepared = positions;
  return positions;
};

// Place a cloned model so its root origin is the part's physical attachment
// point: a rotor's spin axis at its base, a frame's pad-symmetric centre at its
// bottom, any other part's footprint centre at its bottom. Units are corrected
// to the scene (metres) and rotors are fitted to the catalogue diameter.
const createAnchoredInstance = ({
  scene,
  sourceMeshes,
  componentType,
  prefix,
  index,
  position,
  variant = null,
  anchorKind = "box",
  targetDimensionsMm = null,
  rotorDiameterMm = null,
}) => {
  const positions = prepareSourceMeshes(sourceMeshes);
  const bounds = getPointBounds(positions);
  if (!bounds) return null;
  const unit = detectUnitScale(bounds.size, targetDimensionsMm, MM_TO_SCENE);
  let offset = [
    -(bounds.min[0] + bounds.max[0]) / 2,
    -bounds.min[1],
    -(bounds.min[2] + bounds.max[2]) / 2,
  ];
  let fit = 1;
  let anchor = null;
  if (anchorKind === "rotor") {
    anchor = measureRotorAnchor(positions);
    if (anchor) {
      offset = [-anchor.axis[0], -anchor.baseY, -anchor.axis[1]];
      if (rotorDiameterMm) fit = getRotorFitScale(anchor.diameter * unit, rotorDiameterMm, MM_TO_SCENE);
    }
  } else if (anchorKind === "frame") {
    anchor = measureFrameMounts(positions);
    if (anchor) offset = [-anchor.center[0], -anchor.baseY, -anchor.center[1]];
  }

  const rootName = `${prefix}_${index}_root`;
  const root = new TransformNode(rootName, scene);
  const pivot = new TransformNode(`${rootName}_pivot`, scene);
  pivot.parent = root;
  pivot.position = new Vector3(offset[0], offset[1], offset[2]);
  const clones = sourceMeshes.map((source, meshIndex) => {
    if (!source?.clone || !(source.getTotalVertices?.() > 0)) return null;
    const clone = source.clone(`${rootName}_${meshIndex}_${source.name}`, null);
    if (!clone) return null;
    clone.parent = pivot;
    clone.isVisible = true;
    return clone;
  }).filter(Boolean);
  if (!clones.length) {
    root.dispose();
    return null;
  }

  const scale = unit * fit;
  root.scaling = new Vector3(scale, scale, scale);
  const toFinite = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
  root.position = new Vector3(
    toFinite(position?.x ?? position?.[0]),
    toFinite(position?.y ?? position?.[1]),
    toFinite(position?.z ?? position?.[2]),
  );
  const modelToMm = scale / MM_TO_SCENE;
  root.metadata = {
    componentType,
    propellerVariant: variant,
    normalizationScale: scale,
    anchorKind,
    seatHeightMm: anchorKind === "rotor" && anchor
      ? (anchor.seatY - anchor.baseY) * modelToMm
      : null,
    frameAnchor: anchorKind === "frame" && anchor
      ? {
          mountsMm: anchor.mounts.map(([x, y, z]) => [
            x * modelToMm,
            (y - anchor.baseY) * modelToMm,
            z * modelToMm,
          ]),
          deckTopMm: (anchor.deckTop - anchor.baseY) * modelToMm,
          topPlateTopMm: (anchor.topPlateTop - anchor.baseY) * modelToMm,
        }
      : null,
    footprintMm: [
      bounds.size[0] * modelToMm,
      bounds.size[1] * modelToMm,
      bounds.size[2] * modelToMm,
    ],
  };
  tagFallbackMeshes(clones, componentType, variant);
  clones.forEach((mesh) => {
    mesh.metadata.assemblyFallback = false;
  });
  return root;
};

const getVisibleTopY = (root, fallbackY) => {
  if (!root) return fallbackY;
  const bounds = getGroupBounds(root.getChildMeshes());
  return bounds ? bounds.max.y : fallbackY;
};

const createFrameFallback = (scene, frame = {}) => {
  const dimensions = getFallbackDimensionsMm("frame", frame).map((value) => value * MM_TO_SCENE);
  const [width, height, depth] = dimensions;
  const mounts = getFrameMountPointsMm(frame).map((point) => toSceneVectorMm(point));
  const carbon = createMaterial(scene, "frame_carbon", "#26292e", true);
  const edge = createMaterial(scene, "frame_edge", "#5a6069", true);

  if (frame.airframeShape === "wing") {
    const root = new TransformNode("frame_fallback_root", scene);
    const wing = CreateCylinder("frame_fallback_wing", {
      height: Math.max(height * 0.1, 0.008),
      diameter: 1,
      tessellation: 64,
    }, scene);
    wing.parent = root;
    wing.scaling = new Vector3(
      Math.max(width * 0.9, 0.1),
      1,
      Math.max(depth * 0.34, 0.12),
    );
    wing.position.y = height * 0.55;
    wing.material = carbon;

    const fuselage = CreateBox("frame_fallback_fuselage", {
      width: Math.max(width * 0.08, 0.03),
      height: Math.max(height * 0.55, 0.025),
      depth: Math.max(depth * 0.78, 0.2),
    }, scene);
    fuselage.parent = root;
    fuselage.position.y = height * 0.3;
    fuselage.material = carbon;

    const nacelleWidth = Math.max(width * 0.025, 0.014);
    mounts.forEach((mount, index) => {
      const nacelle = CreateBox(`frame_fallback_nacelle_${index}`, {
        width: nacelleWidth,
        height: Math.max(height * 0.14, 0.007),
        depth: Math.max(depth * 0.28, 0.08),
      }, scene);
      nacelle.parent = root;
      nacelle.position = new Vector3(
        mount.x,
        Math.max(mount.y, height * 0.16),
        mount.z,
      );
      nacelle.material = edge;
    });

    tagFallbackMeshes(root.getChildMeshes(), "frame");
    root.metadata = {
      componentType: "frame",
      assemblyFallback: true,
      airframeShape: "wing",
    };
    return root;
  }

  return createFrameGeometry(scene, {
    mounts: getFrameMountPointsMm(frame),
    deck: getFrameDeckMm(frame),
    frame,
  });
};

const createMotorLabel = (scene, root, motorLabel, index) => {
  if (!root || !motorLabel) return null;
  const plane = CreatePlane(
    `motor_label_${index}`,
    { width: 0.045, height: 0.018 },
    scene,
  );
  const texture = new DynamicTexture(
    `motor_label_texture_${index}`,
    { width: 320, height: 128 },
    scene,
    false,
  );
  texture.hasAlpha = true;
  const context = texture.getContext();
  context.clearRect(0, 0, 320, 128);
  context.fillStyle = "rgba(16, 24, 22, 0.9)";
  context.fillRect(5, 5, 310, 118);
  context.strokeStyle = "#8f7bff";
  context.lineWidth = 5;
  context.strokeRect(5, 5, 310, 118);
  context.textAlign = "center";
  context.fillStyle = "#f3f5f3";
  context.font = "700 32px monospace";
  context.fillText(
    `OUT ${motorLabel.output} · ${motorLabel.label || "M"}`,
    160,
    50,
  );
  context.fillStyle = motorLabel.spin === "CW" ? "#ecebe6" : "#5b95ff";
  context.font = "700 28px monospace";
  context.fillText(motorLabel.spin || "SPIN N/A", 160, 92);
  texture.update();

  const material = new StandardMaterial(
    `motor_label_material_${index}`,
    scene,
  );
  material.diffuseTexture = texture;
  material.emissiveTexture = texture;
  material.opacityTexture = texture;
  material.disableLighting = true;
  material.backFaceCulling = false;
  plane.material = material;
  plane.parent = root;
  plane.position.y = 0.11;
  plane.billboardMode = Mesh.BILLBOARDMODE_ALL;
  plane.isPickable = false;
  plane.metadata = { componentType: "motor-label" };
  return plane;
};

const createServoFallback = (scene, hardware, position, index) => {
  const dimensions = (Array.isArray(hardware.dimensionsMm)
    ? hardware.dimensionsMm
    : [23, 12, 24]).map((value) => Number(value) * MM_TO_SCENE);
  const [width, height, depth] = dimensions;
  const root = new TransformNode(`servo_${index}_root`, scene);
  root.position = position;

  const body = CreateBox(`servo_${index}_fallback_body`, {
    width: Math.max(width, 0.018),
    height: Math.max(height, 0.009),
    depth: Math.max(depth, 0.02),
  }, scene);
  body.parent = root;
  body.position.y = Math.max(height, 0.009) * 0.5;
  body.material = createMaterial(scene, `servo_${index}_body_mat`, "#526963");

  const horn = CreateCylinder(`servo_${index}_fallback_horn`, {
    height: 0.002,
    diameter: Math.max(width * 0.5, 0.009),
    tessellation: 18,
  }, scene);
  horn.parent = root;
  horn.position.y = Math.max(height, 0.009) + 0.001;
  horn.material = createMaterial(scene, `servo_${index}_horn_mat`, "#c2c1bb");

  tagFallbackMeshes(root.getChildMeshes(), "servo");
  root.metadata = { componentType: "servo", assemblyFallback: true };
  return root;
};


/**
 * BabylonViewer component
 * Props:
 *  - modelUrl: string (single model to load)
 *  - modelUrls: string[] (multiple models to load)
 *  - autoRotate: boolean (auto spin models)
 *  - onLoaded: (count: number) => void callback after models loaded
 *  - onReady: () => void callback after loaded geometry is normalized and camera-fit
 *  - frameCornerPositions: array of Vector3-like objects [{x,y,z},...] for motor placement
 *  - motorUrl: string (source model for a single motor; cloned to 4 corners)
 *  - motorMountingPoint: [x,y,z] offset from motor model origin to mounting point
 *  - batteryUrl, fcUrl, escUrl, receiverUrl: optional individual component URLs (center stacked)
 *  - propellerUrl + propellerMountingPoint: optional prop mesh + offset for proper alignment
 *  - exploded: boolean (separate inspection layers without changing X/Z mounts)
 */
const BabylonViewer = ({
  modelUrl,
  modelUrls = [],
  autoRotate = true,
  cameraView = "orbit",
  onLoaded,
  onReady,
  frameCornerPositions = [], // motor mount positions from frame data
  motorUrl,
  motorMountingPoint = [0, 0, 0], // [x,y,z] offset from motor origin to mounting point
  motorLabels = [],
  batteryUrl,
  batteryMountingPoint = [0, 0, 0],
  fcUrl,
  fcMountingPoint = [0, 0, 0],
  escUrl,
  escMountingPoint = [0, 0, 0],
  receiverUrl,
  receiverMountingPoint = [0, 0, 0],
  propellerUrl,
  propellerCWUrl,
  propellerCCWUrl,
  propellerDirection = "props-out",
  propellerMountingPoint = [0, 0, 0], // offset from prop origin to mounting plane
  assemblySpec = {},
  exploded = false,
  groundClearance = 2, // millimeters to lift lowest point above ground
  resetKey = 0,
  debug = false,
  showFitOverlay = false,
  fitOverlayStatus = {},
  clearedComponents = [], // array of component type strings to remove (e.g. ['frame','motor'])
  estimatedCgMm = null,
  measuredCgMm = null,
  backgroundColor = "#0a0b0d" // hex color for scene background
}) => {
  const canvasRef = useRef(null);
  const sceneRef = useRef(null);
  const engineRef = useRef(null);
  const cameraRef = useRef(null);
  const autoRotateRef = useRef(autoRotate);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const explodedRef = useRef(exploded);
  const showFitOverlayRef = useRef(showFitOverlay);
  const cgMarkerMeshesRef = useRef([]);
  const fitOverlayStatusRef = useRef(fitOverlayStatus);
  const [, setLoadedCount] = useState(0);
  const normalizeTimerRef = useRef(null);
  const [loadStatuses, setLoadStatuses] = useState({});
  const [viewerError, setViewerError] = useState("");
  const previousUrlsRef = useRef(null);
  const pendingLoadsRef = useRef(0);
  const [cameraStatus, setCameraStatus] = useState({ alpha: 0, beta: 0, radius: 0 });
  const debugRef = useRef(debug);
  debugRef.current = debug;
  const [sceneMetrics, setSceneMetrics] = useState({
    meshCount: 0,
    maxDim: 0,
    largest: [],
  });
  const sampleAssemblyActiveRef = useRef(false);
  const onLoadedRef = useRef(onLoaded);
  const onReadyRef = useRef(onReady);
  const previousModelUrlsRef = useRef([]);
  const frameLoadPromiseRef = useRef(Promise.resolve());
  const previousClearedComponentsRef = useRef([]);
  const unitScaleRef = useRef(FIXED_UNIT_SCALE);
  const motorLabelSignature = motorLabels
    .map((label) => `${label?.output}:${label?.label}:${label?.spin}`)
    .join("|");

  const SAMPLE_CAMERA = { alpha: 7.85, beta: 1.2, radius: 460 };

  useEffect(() => {
    autoRotateRef.current = autoRotate && !prefersReducedMotion;
  }, [autoRotate, prefersReducedMotion]);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setPrefersReducedMotion(motionQuery.matches);
    updatePreference();
    motionQuery.addEventListener?.("change", updatePreference);
    return () => motionQuery.removeEventListener?.("change", updatePreference);
  }, []);

  const disposeFitOverlay = (scene) => {
    if (!scene) return;
    scene.meshes
      .filter((mesh) => mesh.metadata?.viewerFitOverlay)
      .forEach((mesh) => {
        const material = mesh.material;
        mesh.dispose(false, true);
        material?.dispose?.();
      });
  };

  const applyFitOverlay = (scene, enabled) => {
    if (!scene) return;
    disposeFitOverlay(scene);
    if (!enabled) return;

    const scale = unitScaleRef.current || FIXED_UNIT_SCALE;
    const status = fitOverlayStatusRef.current || {};
    const propellerColor = status.propellerConflict ? "#ff5f66"
      : status.propellerMeasured ? "#3fcdc1"
        : status.propellerKnown ? "#5b95ff" : "#94948f";
    const motorColor = status.motorConflict ? "#ff5f66"
      : status.motorMeasured ? "#3fcdc1"
        : status.motorKnown ? "#5b95ff" : "#94948f";
    const propellerMaterial = createMaterial(
      scene,
      "__fit_overlay_prop_material",
      propellerColor,
      true,
    );
    propellerMaterial.alpha = 0.92;
    propellerMaterial.disableLighting = true;
    propellerMaterial.backFaceCulling = false;
    const sweepMaterial = createMaterial(
      scene,
      "__fit_overlay_sweep_material",
      propellerColor,
      true,
    );
    sweepMaterial.alpha = 0.08;
    sweepMaterial.disableLighting = true;
    sweepMaterial.backFaceCulling = false;

    const sweepDiameter = getPropellerSweepDiameterMm(assemblySpec.propeller || {}) * scale;
    (scene.__propellerRoots || []).forEach((root, index) => {
      const ring = CreateTorus(
        `__fit_overlay_prop_${index}`,
        {
          diameter: sweepDiameter,
          thickness: Math.max(sweepDiameter * 0.012, 0.0006),
          tessellation: 72,
        },
        scene,
      );
      ring.parent = root;
      ring.isPickable = false;
      ring.material = propellerMaterial;
      ring.metadata = { viewerFitOverlay: true };

      const sweep = CreateDisc(
        `__fit_overlay_sweep_${index}`,
        { radius: sweepDiameter / 2, tessellation: 72 },
        scene,
      );
      sweep.parent = root;
      sweep.rotation.x = Math.PI / 2;
      sweep.position.y = 0.0004;
      sweep.isPickable = false;
      sweep.material = sweepMaterial;
      sweep.metadata = { viewerFitOverlay: true };
    });

    const mountOutline = getMotorMountOutlineMm(assemblySpec.motor || {});
    if (mountOutline) {
      (scene.__motorRoots || []).forEach((root, index) => {
        const outline = CreateLines(
          `__fit_overlay_mount_${index}`,
          {
            points: mountOutline.map(
              ([x, y, z]) => new Vector3(x * scale, y * scale, z * scale),
            ),
          },
          scene,
        );
        outline.parent = root;
        outline.color = Color3.FromHexString(motorColor);
        outline.alpha = 0.96;
        outline.isPickable = false;
        outline.metadata = { viewerFitOverlay: true };
      });
    }
  };

  const disposeCenterOfGravityMarkers = () => {
    cgMarkerMeshesRef.current.forEach((mesh) => {
      const material = mesh.material;
      mesh.dispose(false, true);
      material?.dispose?.();
    });
    cgMarkerMeshesRef.current = [];
  };

  const applyCenterOfGravityMarkers = (scene) => {
    disposeCenterOfGravityMarkers();
    if (
      !scene
      || !Array.isArray(estimatedCgMm)
      || estimatedCgMm.length !== 3
      || !estimatedCgMm.every((value) => Number.isFinite(Number(value)))
    ) {
      return;
    }
    const scale = unitScaleRef.current || FIXED_UNIT_SCALE;
    const measured = Array.isArray(measuredCgMm)
      && measuredCgMm.length === 2
      && measuredCgMm.every((value) => Number.isFinite(Number(value)))
      ? [
          Number(measuredCgMm[0]),
          Number(estimatedCgMm[1]),
          Number(measuredCgMm[1]),
        ]
      : null;

    scene.setRenderingAutoClearDepthStencil?.(2, true, true, true);
    const addMarker = (name, pointMm, color, diameter) => {
      const center = new Vector3(
        Number(pointMm[0]) * scale,
        Number(pointMm[1]) * scale,
        Number(pointMm[2]) * scale,
      );
      const material = createMaterial(
        scene,
        `__cg_material_${name}`,
        color,
        true,
      );
      material.disableLighting = true;
      material.alpha = 0.96;
      const disc = CreateDisc(
        `__cg_marker_${name}_disc`,
        { radius: diameter * 0.33, tessellation: 32 },
        scene,
      );
      disc.rotation.x = Math.PI / 2;
      disc.position = center;
      disc.material = material;
      disc.visibility = 0.45;
      disc.renderingGroupId = 2;
      disc.isPickable = false;
      disc.alwaysSelectAsActiveMesh = true;
      disc.metadata = { viewerCgMarker: name };

      const ring = CreateTorus(
        `__cg_marker_${name}_ring`,
        {
          diameter,
          thickness: Math.max(diameter * 0.085, 0.0018),
          tessellation: 40,
        },
        scene,
      );
      ring.position = center;
      ring.material = material;
      ring.renderingGroupId = 2;
      ring.isPickable = false;
      ring.alwaysSelectAsActiveMesh = true;
      ring.metadata = { viewerCgMarker: name };
      cgMarkerMeshesRef.current.push(disc, ring);
      if (name === "measured") {
        const arm = Math.max(diameter * 1.65, 0.045);
        [
          [center.add(new Vector3(-arm, 0, 0)), center.add(new Vector3(arm, 0, 0))],
          [center.add(new Vector3(0, 0, -arm)), center.add(new Vector3(0, 0, arm))],
        ].forEach((points, index) => {
          const cross = CreateLines(
            `__cg_marker_measured_cross_${index}`,
            { points },
            scene,
          );
          cross.color = Color3.FromHexString("#3fcdc1");
          cross.renderingGroupId = 2;
          cross.isPickable = false;
          cross.alwaysSelectAsActiveMesh = true;
          cross.metadata = { viewerCgMarker: "measured-cross" };
          cgMarkerMeshesRef.current.push(cross);
        });
      }
    };

    addMarker("estimated", estimatedCgMm, "#5b95ff", 0.038);
    if (measured) {
      addMarker("measured", measured, "#3fcdc1", 0.03);
      const connector = CreateLines(
        "__cg_marker_comparison_line",
        {
          points: [
            new Vector3(
              Number(estimatedCgMm[0]) * scale,
              (Number(estimatedCgMm[1]) + 0.25) * scale,
              Number(estimatedCgMm[2]) * scale,
            ),
            new Vector3(
              measured[0] * scale,
              (measured[1] + 0.25) * scale,
              measured[2] * scale,
            ),
          ],
        },
        scene,
      );
      connector.color = Color3.FromHexString("#3fcdc1");
      connector.renderingGroupId = 2;
      connector.isPickable = false;
      connector.alwaysSelectAsActiveMesh = true;
      connector.metadata = { viewerCgMarker: "comparison-line" };
      cgMarkerMeshesRef.current.push(connector);
    }
  };

  useEffect(() => {
    showFitOverlayRef.current = showFitOverlay;
    fitOverlayStatusRef.current = fitOverlayStatus;
    applyFitOverlay(sceneRef.current, showFitOverlay);
    // Rebuild after selection/toggle changes; the browser renderer owns these meshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showFitOverlay, fitOverlayStatus, assemblySpec, resetKey, clearedComponents]);

  const applyExplodedAssembly = (scene, enabled) => {
    if (!scene) return false;
    let changed = false;
    (scene.transformNodes || []).forEach((node) => {
      const componentType = node.metadata?.componentType;
      if (!componentType || !node.position) return;
      if (!Number.isFinite(node.metadata.assembledY)) {
        node.metadata.assembledY = node.position.y;
      }
      const nextY =
        node.metadata.assembledY
        + getExplodedOffsetMm(componentType, enabled) * FIXED_UNIT_SCALE;
      if (Math.abs(node.position.y - nextY) > 1e-7) {
        node.position.y = nextY;
        changed = true;
      }
    });
    return changed;
  };

  useEffect(() => {
    explodedRef.current = exploded;
    const scene = sceneRef.current;
    if (!scene) return;
    const changed = applyExplodedAssembly(scene, exploded);
    if (!changed) return;
    requestAnimationFrame(() => {
      fitCameraToScene(exploded ? 1.8 : 1.5);
      onReadyRef.current?.();
    });
    // The helper only mutates the current sketch's transform roots.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exploded]);

  const isSampleAssemblyUrl = (url) => typeof url === 'string' && url.toLowerCase().includes('sample_assembly');
  const waitForFrameReady = async () => {
    if (!frameLoadPromiseRef.current) return;
    try {
      await frameLoadPromiseRef.current;
    } catch (err) {
      console.warn('[BabylonViewer] Frame load promise rejected:', err);
    }
  };
  const waitForSceneFrame = () => new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
      return;
    }
    setTimeout(resolve, 0);
  });

  /*
  const clearanceToSceneUnits = (clearanceMm) => {
    if (!clearanceMm) return 0;
    const scale = unitScaleRef.current;
    if (Number.isFinite(scale) && scale > 0) {
      return clearanceMm * scale;
    }
    return clearanceMm * 0.001;
  };
  */
  const clearanceToSceneUnits = (clearanceMm) => {
    if (!clearanceMm) return 0;
    const scale = unitScaleRef.current;
    if (Number.isFinite(scale) && scale > 0) {
      return clearanceMm * scale;
    }
    return clearanceMm * FIXED_UNIT_SCALE;
  };

  // Initialize engine + scene once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!supportsWebGL(canvas)) {
      setViewerError(
        "The 3D preview needs WebGL. Enable hardware acceleration or use a WebGL-capable browser.",
      );
      return;
    }
    setViewerError("");
    let engine;
    try {
      engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
      // Babylon defaults the render canvas to tabindex 1 for keyboard capture.
      // This viewer exposes camera actions as labelled buttons, so an unlabeled
      // first-stop canvas only adds an unusable keyboard stop.
      engine.canvasTabIndex = -1;
    } catch {
      setViewerError(
        "The 3D preview could not start WebGL. Enable hardware acceleration or use a WebGL-capable browser.",
      );
      return;
    }
    const scene = new Scene(engine);
    // glTF and the catalogue both use a right-handed frame with the nose at
    // -Z. A left-handed scene mirrors every model (CW props read as CCW and
    // left motors render on the right), so the viewer matches the data.
    scene.useRightHandedSystem = true;
    if (import.meta.env.DEV) window.__rotorbenchScene = scene;
    engineRef.current = engine;
    sceneRef.current = scene;

    // Camera - start very close then auto-fit once models load
    const camera = new ArcRotateCamera("cam", Math.PI / 2, Math.PI / 2.4, 2.5, Vector3.Zero(), scene);
    camera.attachControl(canvas, true);
    camera.lowerRadiusLimit = 0.3;    // Allow reasonably close zoom without clipping
    camera.upperRadiusLimit = 160;   // Allow more room when fitting large models
    camera.wheelPrecision = 80;     // Smooth zoom
    camera.panningSensibility = 75; // Enable panning comfortably
    camera.useNaturalPinchZoom = true;
    camera.minZ = 0.05; // prevent clipping for close radius
    camera.maxZ = 20000;
    cameraRef.current = camera;

    let resumeRotationTimer = null;
    const pauseAutoRotation = () => {
      scene.__userInteracting = true;
      if (resumeRotationTimer) clearTimeout(resumeRotationTimer);
    };
    const resumeAutoRotation = () => {
      if (resumeRotationTimer) clearTimeout(resumeRotationTimer);
      resumeRotationTimer = setTimeout(() => {
        scene.__userInteracting = false;
      }, 1200);
    };
    canvas.addEventListener("pointerdown", pauseAutoRotation);
    canvas.addEventListener("pointerup", resumeAutoRotation);
    canvas.addEventListener("pointercancel", resumeAutoRotation);
    canvas.addEventListener("wheel", pauseAutoRotation, { passive: true });
    canvas.addEventListener("wheel", resumeAutoRotation, { passive: true });

    // Lighting - brighter and more directional for better visibility
    const hemiLight = new HemisphericLight("hemi", new Vector3(0.2, 1, 0.1), scene);
    hemiLight.intensity = 0.9;
    hemiLight.groundColor = new Color3(0.24, 0.23, 0.3);
    const keyLight = new DirectionalLight("key", new Vector3(-0.45, -1, -0.35), scene);
    keyLight.intensity = 1.4;
    const rimLight = new DirectionalLight("rim", new Vector3(0.6, -0.25, 0.8), scene);
    rimLight.intensity = 0.7;
    rimLight.diffuse = new Color3(0.72, 0.68, 1);

    // Render loop
    engine.runRenderLoop(() => {
      // Orbit the whole model. Rotating each mesh independently tears an
      // assembly apart because every part has a different local origin.
      if (autoRotateRef.current && !scene.__userInteracting) camera.alpha += 0.0014;
      // Debug readout only: React state at 60 Hz re-renders the whole viewer.
      if (debugRef.current) {
        const now = performance.now();
        if (now - (scene.__lastCameraStatusAt || 0) > 250) {
          scene.__lastCameraStatusAt = now;
          setCameraStatus({ alpha: camera.alpha, beta: camera.beta, radius: camera.radius });
        }
      }
      scene.render();
    });

    const onResize = () => engine.resize();
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      canvas.removeEventListener("pointerdown", pauseAutoRotation);
      canvas.removeEventListener("pointerup", resumeAutoRotation);
      canvas.removeEventListener("pointercancel", resumeAutoRotation);
      canvas.removeEventListener("wheel", pauseAutoRotation);
      canvas.removeEventListener("wheel", resumeAutoRotation);
      if (resumeRotationTimer) clearTimeout(resumeRotationTimer);
      if (normalizeTimerRef.current) {
        clearTimeout(normalizeTimerRef.current);
        normalizeTimerRef.current = null;
      }
      scene.dispose();
      engine.dispose();
    };
    // Scene initialization intentionally runs once. Auto-rotation is read from
    // a ref so toggling inspection modes does not rebuild and reload the scene.
  }, []);

  useEffect(() => {
    applyCenterOfGravityMarkers(sceneRef.current);
    // The marker meshes are separate from model loading and remain above the
    // selected component geometry at the same physical X/Y/Z coordinates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estimatedCgMm, measuredCgMm]);

  useEffect(() => {
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!scene || !camera) return;
    const view = getCameraView(cameraView);
    camera.alpha = view.alpha;
    camera.beta = view.beta;
    scene.__userInteracting = !view.autoRotate;
  }, [cameraView]);

  useEffect(() => {
    onLoadedRef.current = onLoaded;
  }, [onLoaded]);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  // Convert frame corner positions to Vector3 and apply motor mounting point offset
  const computeMotorPositions = (cornerPositions, mountingPoint) => {
    if (!cornerPositions || cornerPositions.length === 0) return [];

    // mountingPoint is the offset from motor origin to its mounting hole
    // We need to subtract this offset so the mounting hole aligns with frame corner
    const offset = new Vector3(-mountingPoint[0], -mountingPoint[1], -mountingPoint[2]);

    return cornerPositions.map(corner => {
      const framePos = new Vector3(corner[0], corner[1], corner[2]);
      return framePos.add(offset);
    });
  };
  // Helper: fit camera to current scene meshes
  const isRenderableMesh = (mesh) => {
    if (!mesh || typeof mesh.getBoundingInfo !== 'function') return false;
    if (!mesh.name) return true;
    const hasMetadata = Boolean(mesh.metadata?.componentType || mesh.metadata?.sourceUrl);
    const isSystemName = mesh.name.startsWith("__");
    if (!isSystemName) return true;
    if (hasMetadata) return true;
    if (mesh.getTotalVertices && mesh.getTotalVertices() > 0) return true;
    return false;
  };

  const fitCameraToScene = (paddingFactor = 1.5) => {
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!scene || !camera) return;

    const meshes = scene.meshes.filter(m => isRenderableMesh(m) && m.isVisible && m.getBoundingInfo);
    if (!meshes.length) return;

    // 1. Calculate the bounding box of all meshes
    let minVec = new Vector3(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
    let maxVec = new Vector3(Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY);

    const meshBounds = [];
    meshes.forEach(m => {
      // Update the mesh world matrix to ensure bounds are accurate
      m.computeWorldMatrix(true);
      const info = m.getBoundingInfo();
      const bmin = info.boundingBox.minimumWorld;
      const bmax = info.boundingBox.maximumWorld;

      minVec.x = Math.min(minVec.x, bmin.x);
      minVec.y = Math.min(minVec.y, bmin.y);
      minVec.z = Math.min(minVec.z, bmin.z);
      maxVec.x = Math.max(maxVec.x, bmax.x);
      maxVec.y = Math.max(maxVec.y, bmax.y);
      maxVec.z = Math.max(maxVec.z, bmax.z);
      meshBounds.push({
        name: m.name || "(unnamed)",
        componentType: m.metadata?.componentType || "",
        maxDim: Math.max(bmax.x - bmin.x, bmax.y - bmin.y, bmax.z - bmin.z),
      });
    });

    const sizeVec = maxVec.subtract(minVec);
    const center = minVec.add(sizeVec.scale(0.5));
    const maxDim = Math.max(sizeVec.x, sizeVec.y, sizeVec.z);

    // 2. Center the camera on the object
    camera.target = center;

    // 3. Calculate distance needed to fit object
    // If maxDim is 0.2 (20cm), radius becomes ~0.3
    let desiredRadius = maxDim * paddingFactor;

    // Safety check for "ghost" meshes or empty scenes
    if (desiredRadius < 0.01) desiredRadius = 5;

    // 4. adjust limit dynamically before assigning the fitted radius so the
    // previous scene's limit cannot clamp a tighter fit.
    camera.lowerRadiusLimit = desiredRadius * 0.1;
    camera.upperRadiusLimit = desiredRadius * 10;
    camera.radius = desiredRadius;

    // 5. Fix clipping so it doesn't disappear
    camera.minZ = desiredRadius * 0.01;
    camera.maxZ = desiredRadius * 1000;
    setSceneMetrics({
      meshCount: meshes.length,
      maxDim,
      largest: meshBounds
        .sort((a, b) => b.maxDim - a.maxDim)
        .slice(0, 4),
    });
  };
  const getRootNode = (node) => {
    if (!node) return null;
    let current = node;
    while (current.parent) current = current.parent;
    return current;
  };

  /*
  const shiftSceneBy = (offset) => {
    const scene = sceneRef.current;
    if (!scene || Math.abs(offset) < 1e-3) return;
    const shifted = new Set();
    const shiftNode = (node) => {
      if (!node || shifted.has(node) || !node.position) return;
      node.position.y += offset;
      if (Number.isFinite(node.metadata?.assembledY)) {
        node.metadata.assembledY += offset;
      }
      shifted.add(node);
    };

    scene.meshes.forEach(m => {
      if (!isRenderableMesh(m)) return;
      const root = getRootNode(m);
      shiftNode(root || m);
    });

    (scene.transformNodes || []).forEach(n => {
      if (!n.parent) shiftNode(n);
    });

    scene.__groundShift = (scene.__groundShift || 0) + offset;
  };
  */
  const shiftSceneBy = (offset) => {
    const scene = sceneRef.current;
    if (!scene || Math.abs(offset) < 1e-3) return;
    const shifted = new Set();
    const shiftNode = (node) => {
      if (!node || shifted.has(node) || !node.position) return;
      node.position.y += offset;
      if (Number.isFinite(node.metadata?.assembledY)) {
        node.metadata.assembledY += offset;
      }
      shifted.add(node);
    };

    scene.meshes.forEach(m => {
      if (!isRenderableMesh(m)) return;
      const root = getRootNode(m);
      shiftNode(root || m);
    });

    (scene.transformNodes || []).forEach(n => {
      if (!n.parent) shiftNode(n);
    });

    scene.__groundShift = (scene.__groundShift || 0) + offset;
  };

  // Normalize Y so lowest point sits at ground (y=0) with slight clearance
  /*
  const normalizeSceneY = (clearance = 0) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const meshes = scene.meshes.filter(m => isRenderableMesh(m) && m.isVisible && m.getBoundingInfo);
    if (!meshes.length) return;
    let minY = Number.POSITIVE_INFINITY;
    meshes.forEach(m => {
      const info = m.getBoundingInfo();
      minY = Math.min(minY, info.boundingBox.minimumWorld.y);
    });
    if (minY === Number.POSITIVE_INFINITY) return;
    const offset = -minY + clearance;
    shiftSceneBy(offset);
  };
  */
  const normalizeSceneY = (clearance = 0) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const meshes = scene.meshes.filter(m => isRenderableMesh(m) && m.isVisible && m.getBoundingInfo);
    if (!meshes.length) return;
    let minY = Number.POSITIVE_INFINITY;
    meshes.forEach(m => {
      const info = m.getBoundingInfo();
      minY = Math.min(minY, info.boundingBox.minimumWorld.y);
    });
    if (minY === Number.POSITIVE_INFINITY) return;
    const offset = -minY + clearance;
    shiftSceneBy(offset);
  };

  // Debounce normalization to run after all loads complete
  /*
  const scheduleNormalization = (sessionToken) => {
    if (normalizeTimerRef.current) clearTimeout(normalizeTimerRef.current);
    normalizeTimerRef.current = setTimeout(() => {
      const scene = sceneRef.current;
      if (!scene || scene.__currentLoadSession !== sessionToken) return;
      if (scene.__assemblyInProgress) return;
      const clearanceSceneUnits = clearanceToSceneUnits(groundClearance);
      normalizeSceneY(clearanceSceneUnits);
      fitCameraToScene(); // refit after vertical shift

      if (sampleAssemblyActiveRef.current) {
        const camera = cameraRef.current;
        if (camera) {
          camera.alpha = SAMPLE_CAMERA.alpha;
          camera.beta = SAMPLE_CAMERA.beta;
          camera.radius = SAMPLE_CAMERA.radius;
        }
      }
    }, 120); // small delay to allow subsequent loads/clones
  };
  */
  const scheduleNormalization = (sessionToken) => {
    if (normalizeTimerRef.current) clearTimeout(normalizeTimerRef.current);
    normalizeTimerRef.current = setTimeout(() => {
      const scene = sceneRef.current;
      if (!scene || scene.__currentLoadSession !== sessionToken) return;
      const clearanceSceneUnits = clearanceToSceneUnits(groundClearance);
      normalizeSceneY(clearanceSceneUnits);
      fitCameraToScene(explodedRef.current ? 1.8 : 1.5);

      if (sampleAssemblyActiveRef.current) {
        const camera = cameraRef.current;
        if (camera) {
          camera.alpha = SAMPLE_CAMERA.alpha;
          camera.beta = SAMPLE_CAMERA.beta;
          camera.radius = SAMPLE_CAMERA.radius;
        }
      }
      requestAnimationFrame(() => onReadyRef.current?.());
    }, 120);
  };

  // Update background color when it changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    // "transparent" lets the page's own ground show through the canvas.
    scene.clearColor = backgroundColor === "transparent"
      ? new Color4(0, 0, 0, 0)
      : Color3.FromHexString(backgroundColor).toColor4(1.0);
  }, [backgroundColor]);

  // Clear components when clearedComponents changes (separate effect to handle toggles)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    // Remove meshes and transform nodes for cleared component types
    scene.meshes.forEach(m => {
      const t = m.metadata?.componentType;
      if (t && clearedComponents.includes(t)) {
        m.dispose();
      }
    });
    // Also dispose transform nodes (used for motors, propellers)
    (scene.transformNodes || []).forEach(n => {
      const t = n.metadata?.componentType;
      if (t && clearedComponents.includes(t)) {
        n.dispose();
      }
    });
  }, [clearedComponents]);

  // Load models & layout when dependencies change or reset triggered
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (typeof scene.__groundShift !== 'number') {
      scene.__groundShift = 0;
    }

    if (normalizeTimerRef.current) {
      clearTimeout(normalizeTimerRef.current);
      normalizeTimerRef.current = null;
    }

    const disposeComponentType = (componentType) => {
      if (!componentType) return;
      const meshList = [...scene.meshes];
      meshList.forEach(m => {
        if (!m || m.name.startsWith("__")) return;
        const tagged = m.metadata?.componentType === componentType;
        const byName = m.name.toLowerCase().includes(componentType) || m.name.startsWith(`${componentType}_`);
        if (tagged || byName) {
          m.dispose();
        }
      });
      const nodeList = [...(scene.transformNodes || [])];
      nodeList.forEach(n => {
        if (n.metadata?.componentType === componentType) {
          n.dispose();
        }
      });
    };

    // Each dependency change starts a new load session so late async loads from
    // previous selections can be ignored safely.
    const loadSession = Symbol('loadSession');
    scene.__currentLoadSession = loadSession;
    pendingLoadsRef.current = 0;
    sampleAssemblyActiveRef.current = false;

    // Clear previous non-system meshes only when URLs actually change
    // Track individual component URLs to avoid clearing everything when only positioning changes
    const currentUrls = {
      motorUrl,
      batteryUrl,
      fcUrl,
      escUrl,
      receiverUrl,
      propellerUrl,
      propellerCWUrl,
      propellerCCWUrl,
      frameUrl: modelUrls[0] || null,
      sampleUrl: (!modelUrls.length && modelUrl) ? modelUrl : null
    };

    const previousUrls = previousUrlsRef.current || {};

    // Force dispose if resetKey changed explicitly
    const resetTriggered = resetKey !== (scene.__lastResetKey || 0);
    if (resetTriggered) {
      scene.__lastResetKey = resetKey;
      scene.__groundShift = 0;
    }

    // Only dispose meshes for components whose URLs actually change
    if (resetTriggered) {
      const meshesToDispose = scene.meshes.filter(m => !m.name.startsWith("__"));
      meshesToDispose.forEach(m => m.dispose());
      const nodesToDispose = (scene.transformNodes || []).filter(n => !n.name.startsWith("__"));
      nodesToDispose.forEach(n => n.dispose());
      pendingLoadsRef.current = 0; // drop any stale load bookkeeping on hard reset
      setLoadStatuses({});
    } else {
      // Selective disposal based on which URLs changed
      Object.keys(currentUrls).forEach(key => {
        if (currentUrls[key] !== previousUrls[key]) {
          // Map key to a normalized component type
          const keyToType = {
            motorUrl: 'motor',
            batteryUrl: 'battery',
            fcUrl: 'flight_controller',
            escUrl: 'esc',
            receiverUrl: 'receiver',
            propellerUrl: 'propeller',
            propellerCWUrl: 'propeller',
            propellerCCWUrl: 'propeller',
            frameUrl: 'frame',
            sampleUrl: 'sample'
          };
          const componentType = keyToType[key] || key.replace('Url', '');

          // Dispose meshes tagged with this component type; fallback to name heuristic
          scene.meshes.forEach(m => {
            const tagged = m.metadata?.componentType === componentType;
            const byName = m.name.toLowerCase().includes(componentType) || m.name.startsWith(`${componentType}_`);
            if (!m.name.startsWith("__") && (tagged || byName)) {
              m.dispose();
            }
          });
          // Also dispose transform roots for this component type
          (scene.transformNodes || []).forEach(n => {
            if (n.metadata?.componentType === componentType) {
              n.dispose();
            }
          });
        }
      });
    }

    previousUrlsRef.current = currentUrls;
    setLoadedCount(0);

    const dynamicUrls = [...modelUrls];
    const includeSampleUrl = !dynamicUrls.length && Boolean(modelUrl);

    const dynamicUrlsToLoad = dynamicUrls;

    const activeUrls = new Set([
      ...dynamicUrls,
      motorUrl,
      batteryUrl,
      fcUrl,
      escUrl,
      receiverUrl,
      propellerUrl,
      propellerCWUrl,
      propellerCCWUrl,
      includeSampleUrl ? modelUrl : null
    ].filter(Boolean));
    setLoadStatuses(prev => {
      const next = {};
      Object.entries(prev).forEach(([url, info]) => {
        if (activeUrls.has(url)) next[url] = info;
      });
      if (Object.keys(next).length === Object.keys(prev).length) return prev;
      return next;
    });

    const applyGroundShiftToMeshes = (meshList) => {
      const shift = scene.__groundShift || 0;
      if (!shift || !Array.isArray(meshList)) return;
      const adjusted = new Set();
      meshList.forEach(mesh => {
        if (!mesh) return;
        const root = getRootNode(mesh) || mesh;
        if (!root || !root.position || adjusted.has(root)) return;
        root.position.y += shift;
        if (Number.isFinite(root.metadata?.assembledY)) {
          root.metadata.assembledY += shift;
        }
        adjusted.add(root);
      });
    };

    // Remove meshes for cleared component types before any new loads
    if (clearedComponents.length) {
      scene.meshes.forEach(m => {
        const t = m.metadata?.componentType;
        if (t && clearedComponents.includes(t)) {
          m.dispose();
        }
      });
    }

    // If no URLs and all component URLs are null, exit early after ensuring scene cleared
    const hasFallbackAssembly = Boolean(
      assemblySpec.frame ||
      assemblySpec.motor ||
      assemblySpec.propeller ||
      assemblySpec.battery ||
      assemblySpec.esc ||
      assemblySpec.flightController ||
      assemblySpec.receiver
    );
    const noComponentUrls = !motorUrl && !batteryUrl && !fcUrl && !escUrl && !receiverUrl &&
      !propellerUrl && !propellerCWUrl && !propellerCCWUrl &&
      dynamicUrls.length === 0 && !includeSampleUrl && !hasFallbackAssembly;
    if (noComponentUrls) {
      previousModelUrlsRef.current = [];
      scene.__assemblyInProgress = false;
      fitCameraToScene(explodedRef.current ? 1.8 : 1.5);
      return; // nothing to load
    }

    const markStatus = (url, status, info) => {
      if (scene.__currentLoadSession !== loadSession) return;
      setLoadStatuses(prev => ({ ...prev, [url]: { status, info } }));
    };

    const preflight = async (url) => {
      const sceneInstance = sceneRef.current;
      if (!sceneInstance || sceneInstance.isDisposed) return false;
      try {
        const headResp = await fetch(url, { method: 'HEAD' });
        if (!headResp.ok) {
          markStatus(url, 'warn', `HEAD ${headResp.status}; loading anyway`);
          return false;
        }
        markStatus(url, 'pending', 'fetching');
        return true;
      } catch (e) {
        markStatus(url, 'warn', `HEAD failed: ${e.message}; loading anyway`);
        return false;
      }
    };

    // Normalize URL to ensure Babylon.js recognizes it as GLB
    // Replace .step/.stp/.sldprt extensions with .glb in the URL for Babylon.js
    const normalizeModelUrl = (url) => {
      if (!url) return url;
      // Replace file extensions that Babylon.js might misinterpret
      return url.replace(/\.(step|stp|sldprt)(\?|$)/gi, '.glb$2');
    };

    const loadSingle = async (url, cb, componentType) => {
      if (!url) return null;
      const sceneInstance = sceneRef.current;
      if (!sceneInstance || sceneInstance.isDisposed) return null;
      await preflight(url);
      pendingLoadsRef.current += 1;
      const normalizedUrl = normalizeModelUrl(url);

      try {
        if (!sceneInstance || sceneInstance.isDisposed) {
          return null;
        }
        // Babylon 8 module API: (source, scene, options). The model service
        // URLs carry a query string, so name the glTF binary plugin explicitly.
        const result = await ImportMeshAsync(normalizedUrl, sceneInstance, {
          pluginExtension: ".glb",
        });
        if (scene.__currentLoadSession !== loadSession) {
          result.meshes.forEach(m => {
            if (!m.name.startsWith("__")) m.dispose();
          });
          return null;
        }

        const newMeshes = result.meshes.filter(m => !m.name.startsWith("__"));
        const isSample = isSampleAssemblyUrl(url);
        // The sample assembly is authored with its own finish; only catalog
        // parts get the dark-material lift.
        if (!isSample) {
          newMeshes.forEach((m) => {
            liftDarkMaterial(m.material);
            m.material?.subMaterials?.forEach(liftDarkMaterial);
          });
        }
        applyGroundShiftToMeshes(newMeshes);

        newMeshes.forEach(m => {
          const baseMetadata = m.metadata || {};
          const resolvedType = componentType || (isSample ? 'sample' : undefined);
          m.metadata = { ...baseMetadata, autoSpin: true, sourceUrl: url };
          if (resolvedType) m.metadata.componentType = resolvedType;
        });

        setLoadedCount(prev => {
          const next = prev + 1;
          const callback = onLoadedRef.current;
          if (callback) callback(next);
          return next;
        });

        if (newMeshes.length === 0) {
          markStatus(url, 'error', 'No meshes loaded');
        } else {
          markStatus(url, 'success', `${newMeshes.length} mesh(es)`);
          if (isSample) {
            sampleAssemblyActiveRef.current = true;
          }
          scheduleNormalization(loadSession);
        }

        if (cb) await cb(newMeshes);
        return newMeshes;
      } catch (e) {
        console.error("Failed to load model:", normalizedUrl, "(original:", url, ")", e);
        if (scene.__currentLoadSession === loadSession) {
          markStatus(url, 'error', (e && e.message) || 'Load failed');
        }
        return null;
      } finally {
        if (scene.__currentLoadSession === loadSession) {
          pendingLoadsRef.current -= 1;
          if (pendingLoadsRef.current === 0) {
            scheduleNormalization(loadSession);
          }
        }
      }
    };

    const shouldAssemble = Boolean(assemblySpec?.frame);
    if (shouldAssemble) {
      scene.__assemblyInProgress = true;
      ["frame", "motor", "propeller", "servo", "battery", "esc", "flight_controller", "receiver"]
        .forEach(disposeComponentType);
    }

    // Load non-motor components first (centered) - skip if in clearedComponents
    const frameUrlToLoad = dynamicUrlsToLoad.find(url => url === currentUrls.frameUrl && url);
    // Shared vertical layout every later step builds on. A loaded frame model
    // replaces the catalogue estimate with the pads and plates it really has.
    const catalogDeck = getFrameDeckMm(assemblySpec.frame || {});
    scene.__frameLayout = {
      motorOriginsMm: assemblySpec.frame ? getMotorOriginsMm(assemblySpec.frame, assemblySpec.motor || {}) : [],
      deckTopMm: catalogDeck.deckTop,
      topPlateTopMm: catalogDeck.topPlateTop,
      measured: false,
    };
    const handleFrameLoaded = async (loadedMeshes) => {
      unitScaleRef.current = FIXED_UNIT_SCALE;
      const normalizedRoot = createAnchoredInstance({
        scene,
        sourceMeshes: loadedMeshes || [],
        componentType: "frame",
        prefix: "frame",
        index: 0,
        position: Vector3.Zero(),
        anchorKind: Number(assemblySpec.frame?.motorCount || 4) === 4 ? "frame" : "box",
        targetDimensionsMm: assemblySpec.frame?.dimensionsMm
          || getFallbackDimensionsMm("frame", assemblySpec.frame || {}),
      });
      if (normalizedRoot) {
        scene.__frameRoot = normalizedRoot;
        const measured = normalizedRoot.metadata?.frameAnchor;
        if (measured?.mountsMm?.length === scene.__frameLayout.motorOriginsMm.length) {
          // Keep the catalogue's corner order; take each pad from the model.
          scene.__frameLayout = {
            motorOriginsMm: measured.mountsMm,
            deckTopMm: measured.deckTopMm,
            topPlateTopMm: measured.topPlateTopMm,
            measured: true,
          };
        }
        loadedMeshes.forEach((mesh) => mesh.dispose());
      }
    };
    if (frameUrlToLoad && !clearedComponents.includes('frame')) {
      frameLoadPromiseRef.current = loadSingle(frameUrlToLoad, handleFrameLoaded, 'frame').then((meshes) => {
        if ((!meshes || meshes.length === 0) && assemblySpec.frame) {
          createFrameFallback(scene, assemblySpec.frame);
        }
        return meshes;
      });
    } else if (assemblySpec.frame && !clearedComponents.includes('frame')) {
      disposeComponentType('frame');
      createFrameFallback(scene, assemblySpec.frame);
      unitScaleRef.current = FIXED_UNIT_SCALE;
      frameLoadPromiseRef.current = Promise.resolve();
    } else {
      frameLoadPromiseRef.current = Promise.resolve();
    }

    dynamicUrlsToLoad.forEach(url => {
      if (url === frameUrlToLoad) return;
      const compType = isSampleAssemblyUrl(url) ? 'sample' : (url === currentUrls.frameUrl ? 'frame' : undefined);
      if (!compType || !clearedComponents.includes(compType)) {
        loadSingle(url, null, compType);
      }
    });

    previousModelUrlsRef.current = dynamicUrls;

    const frameSpec = assemblySpec.frame || {};
    const motorSpec = assemblySpec.motor || {};
    const propellerSpec = assemblySpec.propeller || {};
    const batterySpec = assemblySpec.battery || {};
    const escSpec = assemblySpec.esc || {};
    const flightControllerSpec = assemblySpec.flightController || {};
    const receiverSpec = assemblySpec.receiver || {};
    const unitScale = unitScaleRef.current || FIXED_UNIT_SCALE;

    const isStale = () => scene.__currentLoadSession !== loadSession || scene.isDisposed;

    const loadStackComponents = async () => {
      const stackDefinitions = [
        { url: escUrl, fallbackSpec: escSpec, type: "esc", key: "esc" },
        { url: fcUrl, fallbackSpec: flightControllerSpec, type: "flight_controller", key: "flightController" },
        { url: receiverUrl, fallbackSpec: receiverSpec, type: "receiver", key: "receiver" },
      ];
      const active = stackDefinitions.filter((entry) =>
        !clearedComponents.includes(entry.type) && (entry.url || entry.fallbackSpec?.id)
      );
      active.forEach((entry) => disposeComponentType(entry.type));

      // The stack stands on the centre plate, on grommets, between standoffs.
      const deckTopMm = scene.__frameLayout?.deckTopMm ?? getFrameDeckMm(frameSpec).deckTop;
      let nextLevelY = (deckTopMm + STACK_GROMMET_MM) * unitScale;
      let stackTopY = deckTopMm * unitScale;

      for (const entry of active) {
        const placement = new Vector3(0, nextLevelY, 0);
        const dimensions = getFallbackDimensionsMm(entry.type, entry.fallbackSpec);
        let root = null;
        if (entry.url) {
          const meshes = await loadSingle(entry.url, null, entry.type);
          if (isStale()) return;
          if (meshes?.length) {
            root = createAnchoredInstance({
              scene,
              sourceMeshes: meshes,
              componentType: entry.type,
              prefix: entry.key,
              index: 0,
              position: placement,
              targetDimensionsMm: entry.fallbackSpec?.dimensionsMm || dimensions,
            });
            meshes.forEach((mesh) => mesh.dispose());
          }
        }
        if (!root && entry.fallbackSpec?.id) {
          root = createBoardGeometry(scene, entry.type, entry.fallbackSpec, dimensions, entry.key);
          root.position = placement;
        }
        await waitForSceneFrame();
        if (isStale()) return;
        const fallbackTop = nextLevelY + dimensions[1] * unitScale;
        const measuredTop = getVisibleTopY(root, fallbackTop);
        stackTopY = Number.isFinite(measuredTop) ? measuredTop : fallbackTop;
        nextLevelY = stackTopY + (3 * unitScale);
      }
      scene.__stackTopY = stackTopY;
    };
    const loadBattery = async () => {
      if (clearedComponents.includes("battery") || (!batteryUrl && !batterySpec?.id)) return;
      disposeComponentType("battery");
      const batteryPlacement = getBatteryPlacementMm(frameSpec, batterySpec, {
        esc: escSpec,
        flightController: flightControllerSpec,
        receiver: receiverSpec,
      });
      await waitForSceneFrame();
      if (isStale()) return;
      // The pack straps onto the top plate; a stack that pokes through the
      // top plate lifts it, so the pack never intersects the electronics.
      const topPlateY = (scene.__frameLayout?.topPlateTopMm ?? batteryPlacement.origin[1]) * unitScale;
      const supportY = Math.max(
        topPlateY,
        Number.isFinite(scene.__stackTopY) ? scene.__stackTopY : 0,
      );
      const batteryOrigin = new Vector3(
        batteryPlacement.origin[0] * unitScale,
        supportY + 0.5 * unitScale,
        batteryPlacement.origin[2] * unitScale,
      );
      let batteryRoot = null;
      if (batteryUrl) {
        const meshes = await loadSingle(batteryUrl, null, "battery");
        if (isStale()) return;
        if (meshes?.length) {
          batteryRoot = createAnchoredInstance({
            scene,
            sourceMeshes: meshes,
            componentType: "battery",
            prefix: "battery",
            index: 0,
            position: batteryOrigin,
            targetDimensionsMm: batterySpec?.dimensionsMm || batteryPlacement.size,
          });
          meshes.forEach((mesh) => mesh.dispose());
          // Packs lie along the aircraft: turn a model authored across it.
          const footprint = batteryRoot?.metadata?.footprintMm;
          if (footprint && footprint[0] > footprint[2] * 1.15) {
            batteryRoot.rotation.y = Math.PI / 2;
          }
        }
      }
      if (!batteryRoot) {
        batteryRoot = createBatteryGeometry(scene, batteryPlacement.size);
        batteryRoot.position = batteryOrigin;
      }
    };

    const buildServos = async () => {
      if (clearedComponents.includes("servo")) return;
      const positions = getFrameServoPositionsMm(frameSpec);
      if (positions.length === 0 || !frameSpec.servoHardware) return;
      await waitForFrameReady();
      if (isStale()) return;
      disposeComponentType("servo");
      scene.__servoRoots = positions.map((position, index) => (
        createServoFallback(
          scene,
          frameSpec.servoHardware,
          toSceneVectorMm(position),
          index,
        )
      ));
    };

    const buildMotors = async () => {
      if (clearedComponents.includes("motor")) return;
      const canBuildFallback = Boolean(motorSpec?.id);
      if (!motorUrl && !canBuildFallback) return;
      await waitForFrameReady();
      if (isStale()) return;

      const motorOriginsMm = scene.__frameLayout?.motorOriginsMm?.length
        ? scene.__frameLayout.motorOriginsMm
        : frameSpec?.size || assemblySpec.frame
          ? getMotorOriginsMm(frameSpec, motorSpec)
          : computeMotorPositions(frameCornerPositions, motorMountingPoint).map((p) => [p.x, p.y, p.z]);
      if (motorOriginsMm.length === 0) return;
      disposeComponentType("motor");

      const positions = motorOriginsMm.map((origin) =>
        toSceneVectorMm(origin).reduce((vector, value, index) => {
          if (index === 0) vector.x = value;
          if (index === 1) vector.y = value;
          if (index === 2) vector.z = value;
          return vector;
        }, new Vector3())
      );

      const motorRoots = [];
      const motorDimensions = getFallbackDimensionsMm("motor", motorSpec);
      if (motorUrl) {
        const meshes = await loadSingle(motorUrl, null, "motor");
        if (isStale()) return;
        const usable = (meshes || []).filter((mesh) => !mesh.name.startsWith("__"));
        if (usable.length) {
          positions.forEach((position, index) => {
            const root = createAnchoredInstance({
              scene,
              sourceMeshes: usable,
              componentType: "motor",
              prefix: "motor",
              index,
              position,
              anchorKind: "rotor",
              targetDimensionsMm: motorDimensions,
              rotorDiameterMm: motorDimensions[0],
            });
            if (root) motorRoots.push(root);
          });
          usable.forEach((mesh) => mesh.dispose());
        }
      } else {
        positions.forEach((position, index) => {
          const root = createMotorGeometry(scene, motorSpec, motorDimensions, index);
          root.position = position;
          motorRoots.push(root);
        });
      }
      scene.__motorRoots = motorRoots.sort((a, b) => a.name.localeCompare(b.name));
      scene.__motorRoots.forEach((root, index) => {
        createMotorLabel(scene, root, motorLabels[index], index);
      });
      scene.__motorReady = true;
    };

    const buildPropellers = async (motorAssemblyPromise) => {
      if (clearedComponents.includes("propeller")) return;
      if (!propellerUrl && !propellerCWUrl && !propellerCCWUrl && !propellerSpec?.id) return;
      await motorAssemblyPromise;
      if (isStale()) return;
      disposeComponentType("propeller");

      const originValues = (scene.__frameLayout?.motorOriginsMm?.length
        ? scene.__frameLayout.motorOriginsMm
        : getMotorOriginsMm(frameSpec, motorSpec)
      ).map((origin) => [origin[0], origin[1] + getMotorSeatHeightMm(motorSpec), origin[2]]);
      const sources = {};
      if (propellerCWUrl) sources.CW = (await loadSingle(propellerCWUrl, null, "propeller"))?.filter((mesh) => !mesh.name.startsWith("__")) || [];
      if (propellerCCWUrl) sources.CCW = (await loadSingle(propellerCCWUrl, null, "propeller"))?.filter((mesh) => !mesh.name.startsWith("__")) || [];
      if (!sources.CW?.length && !sources.CCW?.length && propellerUrl) {
        sources.CCW = (await loadSingle(propellerUrl, null, "propeller"))?.filter((mesh) => !mesh.name.startsWith("__")) || [];
      }

      const motorRoots = (scene.__motorRoots || []).sort((a, b) => a.name.localeCompare(b.name));
      await waitForSceneFrame();
      if (isStale()) return;
      const propellerDimensions = getFallbackDimensionsMm("propeller", propellerSpec);
      const sweepDiameterMm = getPropellerSweepDiameterMm(propellerSpec);
      const mountedRoots = [];
      originValues.forEach((origin, index) => {
        const variant = getPropellerVariant(index, propellerDirection);
        const meshes = sources[variant]?.length ? sources[variant] : sources[variant === "CW" ? "CCW" : "CW"] || [];
        const motorRoot = motorRoots[index];
        // The hub seats on the bell of the motor it is mounted on: the same
        // X/Z axis, and the bell seat measured from that motor's own geometry.
        const seatMm = Number.isFinite(motorRoot?.metadata?.seatHeightMm)
          ? motorRoot.metadata.seatHeightMm
          : getMotorSeatHeightMm(motorSpec);
        const position = motorRoot
          ? new Vector3(
              motorRoot.position.x,
              motorRoot.position.y + (seatMm + 0.5) * unitScale,
              motorRoot.position.z,
            )
          : new Vector3(origin[0] * unitScale, (origin[1] + 0.5) * unitScale, origin[2] * unitScale);
        let root = null;
        if (meshes.length) {
          root = createAnchoredInstance({
            scene,
            sourceMeshes: meshes,
            componentType: "propeller",
            prefix: "prop",
            index,
            position,
            variant,
            anchorKind: "rotor",
            targetDimensionsMm: propellerDimensions,
            rotorDiameterMm: sweepDiameterMm,
          });
        }
        if (!root) {
          root = createPropellerGeometry(scene, propellerSpec || {}, {
            diameterMm: sweepDiameterMm,
            hubDiameterMm: getPropellerHubDiameterMm(propellerSpec),
            hubHeightMm: Math.max(propellerDimensions[1], 4),
          }, index, variant);
          root.position = position;
        }
        mountedRoots.push(root);
      });
      scene.__propellerRoots = mountedRoots.sort((a, b) => a.name.localeCompare(b.name));
      [...(sources.CW || []), ...(sources.CCW || [])].forEach((mesh) => mesh.dispose());
    };

    const assembleComponents = async () => {
      try {
        await waitForFrameReady();
        await buildServos();
        await loadStackComponents();
        const motorAssemblyPromise = buildMotors();
        await buildPropellers(motorAssemblyPromise);
        await loadBattery();
        if (isStale()) return;
        applyExplodedAssembly(scene, explodedRef.current);
        applyFitOverlay(scene, showFitOverlayRef.current);
      } finally {
        if (scene.__currentLoadSession === loadSession) {
          scene.__assemblyInProgress = false;
          const assemblyMeshes = scene.meshes.filter(
            (mesh) => isRenderableMesh(mesh) && mesh.isVisible,
          );
          const fallbackMeshes = assemblyMeshes.filter(
            (mesh) => mesh.metadata?.assemblyFallback,
          );
          markStatus(
            "assembly",
            assemblyMeshes.length ? "success" : "warn",
            assemblyMeshes.length
              ? `${assemblyMeshes.length} meshes · ${fallbackMeshes.length} generated fallback`
              : "no renderable assembly meshes",
          );
          scheduleNormalization(loadSession);
        }
      }
    };
    assembleComponents();

    if (includeSampleUrl && !clearedComponents.includes('sample')) {
      loadSingle(modelUrl, null, 'sample');
    }

    previousClearedComponentsRef.current = clearedComponents;
    // Assembly helpers are local to this effect and intentionally stable for its lifecycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelUrl, modelUrls, frameCornerPositions, motorUrl, motorMountingPoint, motorLabelSignature, batteryUrl, batteryMountingPoint, fcUrl, fcMountingPoint, escUrl, escMountingPoint, receiverUrl, receiverMountingPoint, propellerUrl, propellerCWUrl, propellerCCWUrl, propellerDirection, propellerMountingPoint, assemblySpec, groundClearance, resetKey, clearedComponents]);

  return (
    <div
      style={{
        width: "100%",
        height: "var(--babylon-viewer-height, clamp(320px, 52vh, 620px))",
        border: "1px solid var(--line)",
        borderRadius: "var(--radius-panel)",
        overflow: "hidden",
        background: backgroundColor === "transparent" ? "transparent" : "var(--carbon-0)",
        position: "relative",
      }}
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="3D assembly preview. Use the camera and component controls to inspect the build."
        style={{ width: "100%", height: "100%", display: "block" }}
      >
        3D assembly preview. Use the camera and component controls to inspect
        the build.
      </canvas>
      {viewerError && (
        <div className="viewer-webgl-fallback" role="alert">
          <strong>3D preview unavailable</strong>
          <span>{viewerError}</span>
        </div>
      )}
      {Array.isArray(estimatedCgMm) && (
        <div className="babylon-cg-legend" role="note">
          <strong>Center of gravity</strong>
          <span className="is-estimated">CG estimate</span>
          {Array.isArray(measuredCgMm) && (
            <span className="is-measured">Measured CG</span>
          )}
        </div>
      )}
      {debug && (
        <div style={{ position: 'absolute', top: 8, left: 8, background: 'rgba(0,0,0,0.6)', padding: '6px 8px', fontSize: 11, color: '#eee', maxWidth: 260, overflowY: 'auto', maxHeight: 180 }}>
          <div style={{ fontWeight: '600', marginBottom: 4 }}>Model Load Status</div>
          {Object.keys(loadStatuses).length === 0 && <div>Waiting...</div>}
          {Object.entries(loadStatuses).map(([url, info]) => (
            <div key={url} style={{ marginBottom: 4 }}>
              <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{url}</div>
              <div style={{ color: info.status === 'success' ? '#4cc58f' : info.status === 'error' ? '#ff5f66' : '#ffa24a' }}>
                {info.status}: {info.info}
              </div>
            </div>
          ))}
          <div style={{ marginTop: 6, borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 4 }}>
            <div>Camera α: {cameraStatus.alpha.toFixed(2)}</div>
            <div>Camera β: {cameraStatus.beta.toFixed(2)}</div>
            <div>Radius: {cameraStatus.radius.toFixed(2)}</div>
            <div>Meshes: {sceneMetrics.meshCount} · Max: {sceneMetrics.maxDim.toFixed(3)}</div>
            {sceneMetrics.largest.map((mesh) => (
              <div key={`${mesh.name}-${mesh.maxDim}`} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {mesh.componentType || "mesh"} · {mesh.maxDim.toFixed(3)} · {mesh.name}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default BabylonViewer;
