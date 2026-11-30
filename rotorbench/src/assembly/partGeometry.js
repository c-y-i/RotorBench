// Procedural part geometry for catalogue items that have no CAD model.
//
// Every builder works in millimetres converted to scene units, returns a
// TransformNode whose origin is the part's physical attachment point (a motor
// root sits on the arm pad, a propeller root sits on the bell seat, a board
// root sits on its standoff plane), and tags its meshes so inspection layers,
// exploded view and the fit overlay can find them.

import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture.js";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial.js";
import { Color3 } from "@babylonjs/core/Maths/math.color.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder.js";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder.js";
import { CreateRibbon } from "@babylonjs/core/Meshes/Builders/ribbonBuilder.js";
import { Mesh } from "@babylonjs/core/Meshes/mesh.js";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";

export const PART_COLORS = Object.freeze({
  carbon: "#34383f",
  carbonEdge: "#5a6069",
  standoff: "#7a5cff",
  motorBase: "#24272b",
  motorBell: "#c8323c",
  motorBellAlt: "#2f6fe0",
  magnet: "#4a4f57",
  shaft: "#c9ced6",
  nut: "#d9a521",
  propCw: "#e9ecef",
  propCcw: "#3d8bff",
  pcbFc: "#17251f",
  pcbEsc: "#1a1c22",
  pcbRx: "#20242c",
  chip: "#0c0d0f",
  copper: "#c69a4a",
  batteryWrap: "#2b2e33",
  batteryLabel: "#d9a521",
  strap: "#c8323c",
  lead: "#d9a521",
});

const SCENE_UNITS_PER_MM = 0.001;
const mm = (value) => value * SCENE_UNITS_PER_MM;

function getMaterial(scene, key, hex, {
  metallic = 0.1,
  roughness = 0.55,
  albedoTexture = null,
  alpha = 1,
} = {}) {
  scene.__partMaterials = scene.__partMaterials || new Map();
  const cacheKey = `${key}:${hex}`;
  const cached = scene.__partMaterials.get(cacheKey);
  if (cached && !cached.isDisposed?.()) return cached;
  // Standard materials: metallic PBR would render black without an
  // environment map, and the viewer must not fetch one from a CDN.
  const material = new StandardMaterial(`part_${cacheKey}`, scene);
  const base = Color3.FromHexString(hex);
  material.diffuseColor = base;
  material.specularColor = Color3.Lerp(
    new Color3(0.12, 0.12, 0.12),
    base.add(new Color3(0.25, 0.25, 0.25)),
    metallic,
  ).scale(1.1 - roughness * 0.7);
  material.specularPower = 8 + (1 - roughness) * 120;
  material.alpha = alpha;
  if (albedoTexture) material.diffuseTexture = albedoTexture;
  scene.__partMaterials.set(cacheKey, material);
  return material;
}

// 3K twill weave as a small tiled texture: carbon reads as carbon at a glance.
function getCarbonTexture(scene) {
  if (scene.__carbonTexture && !scene.__carbonTexture.isDisposed?.()) {
    return scene.__carbonTexture;
  }
  const size = 64;
  const texture = new DynamicTexture("part_carbon_twill", { width: size, height: size }, scene, true);
  const context = texture.getContext();
  const cell = size / 8;
  for (let row = 0; row < 8; row += 1) {
    for (let column = 0; column < 8; column += 1) {
      const twill = (row + column) % 4 < 2;
      context.fillStyle = twill ? "#2a2d32" : "#16181b";
      context.fillRect(column * cell, row * cell, cell, cell);
    }
  }
  texture.update();
  texture.uScale = 18;
  texture.vScale = 18;
  scene.__carbonTexture = texture;
  return texture;
}

function tag(root, componentType, variant = null) {
  root.getChildMeshes().forEach((mesh) => {
    mesh.metadata = {
      ...(mesh.metadata || {}),
      componentType,
      assemblyFallback: true,
      propellerVariant: variant,
    };
  });
  root.metadata = { componentType, assemblyFallback: true, propellerVariant: variant };
  return root;
}

// Extrude a convex outline (X/Z points, millimetres) into a flat plate.
export function createConvexPlate(name, outlineMm, bottomMm, thicknessMm, scene) {
  const outline = outlineMm.map(([x, z]) => [mm(x), mm(z)]);
  const y0 = mm(bottomMm);
  const y1 = mm(bottomMm + thicknessMm);
  const positions = [];
  const indices = [];
  const count = outline.length;
  // Caps (fan triangulation is valid for convex outlines).
  [y1, y0].forEach((y, capIndex) => {
    const start = positions.length / 3;
    outline.forEach(([x, z]) => positions.push(x, y, z));
    for (let index = 1; index < count - 1; index += 1) {
      if (capIndex === 0) indices.push(start, start + index + 1, start + index);
      else indices.push(start, start + index, start + index + 1);
    }
  });
  // Sides.
  for (let index = 0; index < count; index += 1) {
    const next = (index + 1) % count;
    const start = positions.length / 3;
    const [ax, az] = outline[index];
    const [bx, bz] = outline[next];
    positions.push(ax, y1, az, bx, y1, bz, bx, y0, bz, ax, y0, az);
    indices.push(start, start + 2, start + 1, start, start + 3, start + 2);
  }
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  const normals = [];
  VertexData.ComputeNormals(positions, indices, normals);
  data.normals = normals;
  // Planar UVs so the carbon weave tiles evenly across every plate.
  data.uvs = [];
  for (let index = 0; index < positions.length; index += 3) {
    data.uvs.push(positions[index] * 4, positions[index + 2] * 4);
  }
  data.applyToMesh(mesh);
  mesh.convertToFlatShadedMesh();
  return mesh;
}

function roundedRectOutline(width, depth, radius, segments = 5) {
  const halfWidth = width / 2;
  const halfDepth = depth / 2;
  const r = Math.min(radius, halfWidth, halfDepth);
  const corners = [
    [halfWidth - r, halfDepth - r, 0],
    [-halfWidth + r, halfDepth - r, Math.PI / 2],
    [-halfWidth + r, -halfDepth + r, Math.PI],
    [halfWidth - r, -halfDepth + r, Math.PI * 1.5],
  ];
  const outline = [];
  corners.forEach(([cx, cz, start]) => {
    for (let step = 0; step <= segments; step += 1) {
      const angle = start + (step / segments) * (Math.PI / 2);
      outline.push([cx + Math.cos(angle) * r, cz + Math.sin(angle) * r]);
    }
  });
  return outline;
}

function cylinder(name, { diameterMm, heightMm, bottomMm = 0, x = 0, z = 0, tessellation = 32 }, scene, parent, material) {
  const mesh = CreateCylinder(name, {
    diameter: mm(diameterMm),
    height: mm(heightMm),
    tessellation,
  }, scene);
  mesh.parent = parent;
  mesh.position = new Vector3(mm(x), mm(bottomMm + heightMm / 2), mm(z));
  mesh.material = material;
  return mesh;
}

function box(name, { widthMm, heightMm, depthMm, bottomMm = 0, x = 0, z = 0 }, scene, parent, material) {
  const mesh = CreateBox(name, {
    width: mm(widthMm),
    height: mm(heightMm),
    depth: mm(depthMm),
  }, scene);
  mesh.parent = parent;
  mesh.position = new Vector3(mm(x), mm(bottomMm + heightMm / 2), mm(z));
  mesh.material = material;
  return mesh;
}

/**
 * Multirotor frame: arms from the centre to every motor pad, a centre plate,
 * round motor pads, standoffs, a top plate and a camera cage at the front (-Z).
 * `deck` comes from getFrameDeckMm so motors, stack and battery agree with it.
 */
export function createFrameGeometry(scene, { mounts, deck, frame = {} }) {
  const root = new TransformNode("frame_fallback_root", scene);
  const carbon = getMaterial(scene, "carbon", "#ffffff", {
    roughness: 0.42,
    metallic: 0.05,
    albedoTexture: getCarbonTexture(scene),
  });
  const standoffMaterial = getMaterial(scene, "standoff", PART_COLORS.standoff, {
    metallic: 0.85,
    roughness: 0.32,
  });
  const span = Math.max(...mounts.map(([x, , z]) => Math.hypot(x, z)), 40);
  const armWidthRoot = Math.max(span * 0.16, 9);
  const armWidthTip = Math.max(span * 0.11, 7);
  const padDiameter = Math.max(Number(frame.motorPadDiameterMm) || span * 0.26, 14);
  const { armBottom, armThickness, topPlateBottom } = deck;

  mounts.forEach(([x, , z], index) => {
    const length = Math.hypot(x, z);
    const ux = x / length;
    const uz = z / length;
    const px = -uz;
    const pz = ux;
    const rootDistance = length * 0.12;
    const outline = [
      [ux * rootDistance + px * armWidthRoot / 2, uz * rootDistance + pz * armWidthRoot / 2],
      [x + px * armWidthTip / 2, z + pz * armWidthTip / 2],
      [x - px * armWidthTip / 2, z - pz * armWidthTip / 2],
      [ux * rootDistance - px * armWidthRoot / 2, uz * rootDistance - pz * armWidthRoot / 2],
    ];
    const arm = createConvexPlate(`frame_fallback_arm_${index}`, outline, armBottom, armThickness, scene);
    arm.parent = root;
    arm.material = carbon;
    const pad = cylinder(`frame_fallback_pad_${index}`, {
      diameterMm: padDiameter,
      heightMm: armThickness,
      bottomMm: armBottom,
      x,
      z,
      tessellation: 40,
    }, scene, root, carbon);
    pad.isPickable = true;
  });

  // Centre plate under the stack.
  const coreWidth = Math.max(span * 0.42, 38);
  const coreDepth = Math.max(span * 0.62, 50);
  const core = createConvexPlate(
    "frame_fallback_core",
    roundedRectOutline(coreWidth, coreDepth, 6),
    armBottom,
    armThickness,
    scene,
  );
  core.parent = root;
  core.material = carbon;

  // Standoffs and top plate.
  const standoffSpacingX = coreWidth * 0.36;
  const standoffSpacingZ = coreDepth * 0.38;
  const standoffHeight = topPlateBottom - (armBottom + armThickness);
  if (standoffHeight > 2) {
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz], index) => {
      cylinder(`frame_fallback_standoff_${index}`, {
        diameterMm: 5,
        heightMm: standoffHeight,
        bottomMm: armBottom + armThickness,
        x: sx * standoffSpacingX,
        z: sz * standoffSpacingZ,
        tessellation: 6,
      }, scene, root, standoffMaterial);
    });
    const topPlate = createConvexPlate(
      "frame_fallback_top_plate",
      roundedRectOutline(coreWidth * 0.86, coreDepth * 0.96, 5),
      topPlateBottom,
      deck.topPlateTop - topPlateBottom,
      scene,
    );
    topPlate.parent = root;
    topPlate.material = carbon;

    // Camera cage side plates at the front of the aircraft (-Z).
    [-1, 1].forEach((side) => {
      const cage = CreateBox(`frame_fallback_cage_${side < 0 ? "left" : "right"}`, {
        width: mm(2),
        height: mm(standoffHeight * 0.9),
        depth: mm(22),
      }, scene);
      cage.parent = root;
      cage.position = new Vector3(
        mm(side * coreWidth * 0.32),
        mm(armBottom + armThickness + standoffHeight * 0.45),
        mm(-coreDepth / 2 + 8),
      );
      cage.material = carbon;
    });
  }

  return tag(root, "frame");
}

/**
 * Brushless outrunner: stator base, anodized bell with a magnet band, top cap,
 * shaft and prop nut. Root origin is the base centre (sits on the arm pad).
 * Returns the root with metadata.seatHeightMm — where a prop hub seats.
 */
export function createMotorGeometry(scene, motor = {}, dimensionsMm, index = 0) {
  const [diameter, height] = dimensionsMm;
  const root = new TransformNode(`motor_${index}_root`, scene);
  const baseMaterial = getMaterial(scene, "motor_base", PART_COLORS.motorBase, { metallic: 0.6, roughness: 0.4 });
  const bellMaterial = getMaterial(scene, "motor_bell", PART_COLORS.motorBell, { metallic: 0.9, roughness: 0.28 });
  const magnetMaterial = getMaterial(scene, "motor_magnet", PART_COLORS.magnet, { metallic: 0.7, roughness: 0.5 });
  const shaftMaterial = getMaterial(scene, "motor_shaft", PART_COLORS.shaft, { metallic: 1, roughness: 0.2 });
  const nutMaterial = getMaterial(scene, "motor_nut", PART_COLORS.nut, { metallic: 0.9, roughness: 0.3 });

  const baseHeight = height * 0.12;
  const bellHeight = height * 0.44;
  const capHeight = height * 0.06;
  const seat = baseHeight + bellHeight + capHeight;
  const shaftHeight = Math.max(height - seat - height * 0.08, 3);

  cylinder(`motor_${index}_base`, { diameterMm: diameter * 0.92, heightMm: baseHeight }, scene, root, baseMaterial);
  cylinder(`motor_${index}_magnets`, {
    diameterMm: diameter,
    heightMm: bellHeight * 0.38,
    bottomMm: baseHeight,
    tessellation: 14,
  }, scene, root, magnetMaterial);
  cylinder(`motor_${index}_bell`, {
    diameterMm: diameter,
    heightMm: bellHeight * 0.62,
    bottomMm: baseHeight + bellHeight * 0.38,
    tessellation: 40,
  }, scene, root, bellMaterial);
  cylinder(`motor_${index}_cap`, {
    diameterMm: diameter * 0.7,
    heightMm: capHeight,
    bottomMm: baseHeight + bellHeight,
    tessellation: 40,
  }, scene, root, bellMaterial);
  cylinder(`motor_${index}_shaft`, {
    diameterMm: Number(motor.propShaftMm) || 5,
    heightMm: shaftHeight,
    bottomMm: seat,
    tessellation: 16,
  }, scene, root, shaftMaterial);
  cylinder(`motor_${index}_nut`, {
    diameterMm: (Number(motor.propShaftMm) || 5) * 1.9,
    heightMm: height * 0.08,
    bottomMm: seat + shaftHeight * 0.45,
    tessellation: 6,
  }, scene, root, nutMaterial);

  tag(root, "motor");
  root.metadata.seatHeightMm = seat;
  return root;
}

// One blade as a lofted, twisted, tapered ribbon. Handedness mirrors the twist.
function createBlade(name, scene, { radiusMm, hubRadiusMm, pitchMm, chordMm, angle, handedness }) {
  const sections = 14;
  const paths = [];
  const direction = handedness === "CW" ? 1 : -1;
  for (let step = 0; step <= sections; step += 1) {
    const t = step / sections;
    const r = hubRadiusMm + (radiusMm - hubRadiusMm) * t;
    // Chord: wide shoulder near the root, rounded tip.
    const chord = chordMm * (0.75 + 0.55 * Math.sin(Math.PI * Math.min(t * 1.4, 1)))
      * (t > 0.86 ? Math.sqrt(Math.max(1 - (t - 0.86) / 0.14, 0.05)) : 1);
    // Geometric pitch angle, clamped where the hub radius would stand it on end.
    const pitchAngle = Math.min(Math.atan(pitchMm / (2 * Math.PI * Math.max(r, 1))), 0.5);
    const thickness = Math.max(chord * 0.09, 0.6);
    const section = [
      [-chord * 0.5, 0],
      [-chord * 0.2, thickness],
      [chord * 0.25, thickness * 0.8],
      [chord * 0.5, 0],
      [chord * 0.25, -thickness * 0.25],
      [-chord * 0.2, -thickness * 0.3],
    ];
    paths.push(section.map(([c, h]) => {
      // Chord runs tangentially; pitch tilts it out of the disc plane.
      const tangential = c * Math.cos(pitchAngle) * direction;
      const vertical = c * Math.sin(pitchAngle) + h;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const x = r * cosA - tangential * sinA;
      const z = r * sinA + tangential * cosA;
      return new Vector3(mm(x), mm(vertical), mm(z));
    }));
  }
  return CreateRibbon(name, {
    pathArray: paths.map((_, sectionIndex) => paths[sectionIndex]),
    closePath: true,
    closeArray: false,
  }, scene);
}

/**
 * Propeller: hub plus N twisted blades sized from the catalogue diameter and
 * pitch. Root origin is the hub's bottom face centre (seats on the motor bell).
 */
export function createPropellerGeometry(scene, propeller = {}, { diameterMm, hubDiameterMm, hubHeightMm }, index, variant) {
  const root = new TransformNode(`prop_${index}_root`, scene);
  const bladeMaterial = getMaterial(
    scene,
    `prop_blade_${variant}`,
    variant === "CW" ? PART_COLORS.propCw : PART_COLORS.propCcw,
    { metallic: 0, roughness: 0.45, alpha: 0.96 },
  );
  bladeMaterial.backFaceCulling = false;
  const hubMaterial = getMaterial(scene, "prop_hub", "#16181b", { metallic: 0.1, roughness: 0.5 });
  const radius = diameterMm / 2;
  const hubRadius = hubDiameterMm / 2;
  const sizeInches = diameterMm / 25.4;
  const pitchMm = (Number(propeller.pitch) || Math.max(sizeInches * 0.78, 2)) * 25.4;
  const bladeCount = Math.max(Number(propeller.bladeCount) || 3, 2);
  const chordMm = Math.max(diameterMm * 0.095, 6);

  cylinder(`prop_${index}_hub`, {
    diameterMm: hubDiameterMm,
    heightMm: hubHeightMm,
    tessellation: 28,
  }, scene, root, hubMaterial);
  for (let blade = 0; blade < bladeCount; blade += 1) {
    const mesh = createBlade(`prop_${index}_blade_${blade}`, scene, {
      radiusMm: radius,
      hubRadiusMm: hubRadius * 0.8,
      pitchMm,
      chordMm,
      angle: (Math.PI * 2 * blade) / bladeCount,
      handedness: variant,
    });
    mesh.parent = root;
    mesh.position.y = mm(hubHeightMm * 0.55);
    mesh.material = bladeMaterial;
  }
  return tag(root, "propeller", variant);
}

/**
 * Stack board (ESC, flight controller, receiver): a PCB with its mounting
 * holes, a main IC and a component field. Origin is the board's bottom face.
 */
export function createBoardGeometry(scene, type, part = {}, dimensionsMm, key) {
  const root = new TransformNode(`${type}_fallback_root`, scene);
  const [width, height, depth] = dimensionsMm;
  const pcbHex = type === "esc" ? PART_COLORS.pcbEsc : type === "receiver" ? PART_COLORS.pcbRx : PART_COLORS.pcbFc;
  const pcb = getMaterial(scene, `pcb_${type}`, pcbHex, { metallic: 0.05, roughness: 0.6 });
  const chip = getMaterial(scene, "chip", PART_COLORS.chip, { metallic: 0.2, roughness: 0.35 });
  const copper = getMaterial(scene, "copper", PART_COLORS.copper, { metallic: 1, roughness: 0.35 });
  const boardThickness = Math.min(Math.max(height * 0.25, 1.2), 1.8);
  const plate = createConvexPlate(`${type}_${key}_pcb`, roundedRectOutline(width, depth, 2.5), 0, boardThickness, scene);
  plate.parent = root;
  plate.material = pcb;

  const pattern = Array.isArray(part.mountingPatternMm) ? part.mountingPatternMm : null;
  const holeX = pattern ? pattern[0] / 2 : width * 0.38;
  const holeZ = pattern ? pattern[1] / 2 : depth * 0.38;
  if (type !== "receiver") {
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz], index) => {
      cylinder(`${type}_${key}_grommet_${index}`, {
        diameterMm: 4.2,
        heightMm: boardThickness + 0.4,
        x: sx * holeX,
        z: sz * holeZ,
        tessellation: 12,
      }, scene, root, copper);
    });
  }
  if (type === "esc") {
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz], index) => {
      box(`${type}_${key}_fet_${index}`, {
        widthMm: width * 0.18,
        heightMm: Math.max(height - boardThickness, 0.8),
        depthMm: depth * 0.14,
        bottomMm: boardThickness,
        x: sx * width * 0.28,
        z: sz * depth * 0.12,
      }, scene, root, chip);
    });
  } else {
    box(`${type}_${key}_mcu`, {
      widthMm: Math.min(width, depth) * (type === "receiver" ? 0.42 : 0.3),
      heightMm: Math.max(Math.min(height - boardThickness, 1.4), 0.6),
      depthMm: Math.min(width, depth) * (type === "receiver" ? 0.42 : 0.3),
      bottomMm: boardThickness,
    }, scene, root, chip);
  }
  return tag(root, type);
}

/**
 * LiPo pack: wrapped cell block lying along the aircraft (Z), label band,
 * battery strap and the lead exiting the rear. Origin is the pack's bottom.
 */
export function createBatteryGeometry(scene, dimensionsMm) {
  const root = new TransformNode("battery_fallback_root", scene);
  // Catalogue packs mix L x W x H orders. A pack lies flat on its widest
  // face along the aircraft: longest side is length, shortest is height.
  const [length, width, height] = [...dimensionsMm].map(Number).sort((left, right) => right - left);
  const wrap = getMaterial(scene, "battery_wrap", PART_COLORS.batteryWrap, { metallic: 0.05, roughness: 0.4 });
  const label = getMaterial(scene, "battery_label", PART_COLORS.batteryLabel, { metallic: 0.05, roughness: 0.45 });
  const strap = getMaterial(scene, "battery_strap", PART_COLORS.strap, { metallic: 0, roughness: 0.8 });
  const lead = getMaterial(scene, "battery_lead", PART_COLORS.lead, { metallic: 0.1, roughness: 0.5 });
  const body = createConvexPlate("battery_body", roundedRectOutline(width, length, 3), 0, height, scene);
  body.parent = root;
  body.material = wrap;
  box("battery_label_band", {
    widthMm: width + 0.4,
    heightMm: height * 0.55,
    depthMm: length * 0.42,
    bottomMm: height * 0.22,
  }, scene, root, label);
  box("battery_strap", {
    widthMm: width + 1.2,
    heightMm: height + 1.2,
    depthMm: 16,
    bottomMm: -0.6,
    z: length * 0.18,
  }, scene, root, strap);
  box("battery_lead", {
    widthMm: 15,
    heightMm: 8,
    depthMm: 16,
    bottomMm: height * 0.3,
    z: length / 2 + 9,
  }, scene, root, lead);
  return tag(root, "battery");
}
