import { useRef, useState } from "react";
import { Download } from "lucide-react";
import {
  MOTOR_CORNER_ORDER,
  getBatteryPlacementMm,
  getFallbackDimensionsMm,
  getFrameMountPointsMm,
  getPropellerOriginsMm,
  getPropellerSweepDiameterMm,
} from "../assembly/assemblyTransforms";
import { estimateAssemblyCenterOfGravity } from "../utils/assemblyCenterOfGravity";

const SAMPLE_SPEC = {
  frame: {
    id: "sample-frame",
    name: "Sample 5-inch frame",
    size: 220,
    weight: 100,
    motorCount: 4,
    dimensionsMm: [220, 30, 190],
  },
  motor: {
    id: "sample-motor",
    name: "Sample 2207 motor",
    size: "2207",
    weight: 10,
    mountingPatternMm: [16, 16],
  },
  propeller: {
    id: "sample-propeller",
    name: "Sample 5.1-inch tri-blade",
    size: 5.1,
    weight: 2,
    bladeCount: 3,
    hubThicknessMm: 7,
  },
  battery: {
    id: "sample-battery",
    name: "Sample 6S pack",
    weight: 100,
    dimensionsMm: [75, 32, 36],
    mounting_point: [0, 16, -4],
  },
  esc: {
    id: "sample-esc",
    name: "Sample ESC",
    dimensionsMm: [45, 8, 40],
    mounting_point: [0, 0, 0],
  },
  flightController: {
    id: "sample-fc",
    name: "Sample flight controller",
    dimensionsMm: [36, 8, 36],
    mounting_point: [0, 0, 0],
  },
  receiver: {
    id: "sample-receiver",
    name: "Sample receiver",
    dimensionsMm: [24, 7, 18],
    mounting_point: [0, 0, 4],
  },
};

function partDimensions(type, part) {
  return getFallbackDimensionsMm(type, part).map(Number);
}

function propBladePath(radius, bladeCount, index) {
  const angle = (360 / bladeCount) * index;
  return (
    <path
      key={index}
      d={`M 0 0 Q ${radius * 0.42} ${-radius * 0.18} ${radius} 0 Q ${
        radius * 0.46
      } ${radius * 0.13} 0 0`}
      transform={`rotate(${angle})`}
    />
  );
}

function mountCoordinateSource(frame) {
  if (Array.isArray(frame?.motorPositionsMm)) return "frame.motorPositionsMm";
  if (
    Array.isArray(frame?.upper_left_motor_position)
    && Array.isArray(frame?.upper_right_motor_position)
    && Array.isArray(frame?.lower_right_motor_position)
    && Array.isArray(frame?.lower_left_motor_position)
  ) {
    return "named frame motor positions";
  }
  return "derived from catalogued frame layout";
}

function formatMillimeters(value) {
  const rounded = Math.round(Number(value) * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function buildSchematicModel({
  assemblySpec = {},
  propellerDirection = "props-out",
  clearedComponents = [],
  measuredCg = null,
  motorOutputs = [],
  motorOutputByCorner = null,
} = {}) {
  const hasSelectedAssembly = Boolean(assemblySpec?.frame?.id);
  const spec = hasSelectedAssembly ? assemblySpec : SAMPLE_SPEC;
  const frame = spec.frame;
  const motor = spec.motor;
  const propeller = spec.propeller;
  const battery = spec.battery;
  const hidden = new Set(clearedComponents);
  const batteryVisible = Boolean(battery) && !hidden.has("battery");
  const propellersVisible = Boolean(propeller) && !hidden.has("propeller");
  const mounts = getFrameMountPointsMm(frame);
  const propellerOrigins = propellersVisible
    ? getPropellerOriginsMm(frame, motor, propeller, propellerDirection)
    : [];
  const motorOutputLabels = mounts.map((_, index) => (
    motorOutputByCorner?.[MOTOR_CORNER_ORDER[index]]
    || motorOutputs[index]
    || null
  ));
  const frameDims = partDimensions("frame", frame);
  const motorDims = partDimensions("motor", motor || {});
  const propellerDiameter = propellersVisible
    ? getPropellerSweepDiameterMm(propeller)
    : 0;
  const bladeCount = Math.min(
    Math.max(Number(propeller?.bladeCount) || 3, 2),
    6,
  );
  const batteryPlacement = batteryVisible
    ? getBatteryPlacementMm(frame, battery, spec)
    : null;
  const electronics = [
    ["esc", "ESC", spec.esc, "esc"],
    ["flightController", "FC", spec.flightController, "flight_controller"],
    ["receiver", "RX", spec.receiver, "receiver"],
  ]
    .filter(([, , part, key]) => part?.id && !hidden.has(key))
    .map(([key, label, part, type]) => ({
      key,
      label,
      part,
      dims: partDimensions(type, part),
    }));
  const electronicsDims = electronics.reduce((largest, entry) => [
    Math.max(largest[0], entry.dims[0]),
    Math.max(largest[1], entry.dims[1]),
    Math.max(largest[2], entry.dims[2]),
  ], [0, 0, 0]);
  const centerOfGravity = estimateAssemblyCenterOfGravity(spec);

  const xValues = [
    -frameDims[0] / 2,
    frameDims[0] / 2,
    ...mounts.map((point) => point[0]),
    ...propellerOrigins.flatMap((point) => [
      point[0] - propellerDiameter / 2,
      point[0] + propellerDiameter / 2,
    ]),
  ];
  const zValues = [
    -frameDims[2] / 2,
    frameDims[2] / 2,
    ...mounts.map((point) => point[2]),
    ...propellerOrigins.flatMap((point) => [
      point[2] - propellerDiameter / 2,
      point[2] + propellerDiameter / 2,
    ]),
  ];
  if (batteryPlacement) {
    xValues.push(
      batteryPlacement.origin[0] - batteryPlacement.size[0] / 2,
      batteryPlacement.origin[0] + batteryPlacement.size[0] / 2,
    );
    zValues.push(
      batteryPlacement.origin[2] - batteryPlacement.size[2] / 2,
      batteryPlacement.origin[2] + batteryPlacement.size[2] / 2,
    );
  }
  const minX = Math.min(...xValues);
  const maxX = Math.max(...xValues);
  const minZ = Math.min(...zValues);
  const maxZ = Math.max(...zValues);
  const span = Math.max(maxX - minX, maxZ - minZ, 40);
  const padding = span * 0.09;
  const viewMinX = (minX + maxX) / 2 - span / 2 - padding;
  const viewMinZ = (minZ + maxZ) / 2 - span / 2 - padding;
  const viewSize = span + padding * 2;
  const motorRadius = Math.max(motorDims[0] / 2, 4);
  const labelSize = Math.max(viewSize * 0.021, 5.5);
  const stackLabelY = maxZ + labelSize * 1.5;
  const mountXValues = mounts.map((point) => point[0]);
  const mountZValues = mounts.map((point) => point[2]);
  const mountMinX = mountXValues.length ? Math.min(...mountXValues) : 0;
  const mountMaxX = mountXValues.length ? Math.max(...mountXValues) : 0;
  const mountMinZ = mountZValues.length ? Math.min(...mountZValues) : 0;
  const mountMaxZ = mountZValues.length ? Math.max(...mountZValues) : 0;
  const motorSpanXMm = mounts.length > 1 ? mountMaxX - mountMinX : 0;
  const motorSpanZMm = mounts.length > 1 ? mountMaxZ - mountMinZ : 0;
  const dimensionSummary = [
    motorSpanXMm > 0.05
      ? `left-to-right motor span ${formatMillimeters(motorSpanXMm)} millimetres`
      : null,
    motorSpanZMm > 0.05
      ? `front-to-rear motor span ${formatMillimeters(motorSpanZMm)} millimetres`
      : null,
  ].filter(Boolean).join("; ");
  const labelParts = [
    frame?.name || "frame",
    motor?.name || "motors",
    propellersVisible ? propeller?.name : null,
    batteryVisible ? battery?.name : null,
    ...electronics.map((entry) => entry.part.name),
  ].filter(Boolean);
  const label = `${
    hasSelectedAssembly ? "Top view of selected assembly" : "Top view of sample assembly"
  }. ${mounts.length} motor${mounts.length === 1 ? "" : "s"}, ${
    propellersVisible ? `${bladeCount}-blade propellers, ` : "no propellers visible, "
  }${propellerDirection}.${
    motorOutputLabels.some(Boolean)
      ? ` Saved outputs: ${motorOutputLabels
        .map((mapping, index) => mapping
          ? `M${index + 1} output ${mapping.output} ${mapping.label || ""} ${mapping.spin || ""}`.trimEnd()
          : null)
        .filter(Boolean)
        .join("; ")}.`
      : ""
  } ${dimensionSummary}${
    dimensionSummary ? ". " : ""
  }${labelParts.join("; ")}.${
    centerOfGravity.planarOffsetMm
      ? ` Estimated center of gravity X ${formatMillimeters(centerOfGravity.planarOffsetMm.lateral)} millimetres, Z ${formatMillimeters(centerOfGravity.planarOffsetMm.longitudinal)} millimetres; not measured.`
      : ""
  }${
    Array.isArray(measuredCg) && measuredCg.length === 2
      ? ` Measured balance point X ${formatMillimeters(measuredCg[0])} millimetres, Z ${formatMillimeters(measuredCg[1])} millimetres; build-local measurement.`
      : ""
  }`;

  return {
    battery,
    batteryPlacement,
    batteryVisible,
    bladeCount,
    centerOfGravity,
    electronics,
    electronicsDims,
    frame,
    frameDims,
    hasSelectedAssembly,
    hidden,
    label,
    labelSize,
    maxX,
    maxZ,
    minX,
    minZ,
    motor,
    motorDims,
    motorRadius,
    motorOutputLabels,
    motorSpanXMm,
    motorSpanZMm,
    measuredCenterOfGravity: Array.isArray(measuredCg) && measuredCg.length === 2
      ? measuredCg.map(Number)
      : null,
    mounts,
    mountMaxX,
    mountMaxZ,
    mountMinX,
    mountMinZ,
    padding,
    propeller,
    propellerDiameter,
    propellerDirection,
    propellerOrigins,
    propellersVisible,
    spec,
    stackLabelY,
    viewMinX,
    viewMinZ,
    viewSize,
  };
}

export function buildSchematicExportMetadata(
  model,
  exportedAt = new Date().toISOString(),
) {
  const visibleComponents = {
    frame: !model.hidden.has("frame"),
    motors: !model.hidden.has("motor"),
    propellers: model.propellersVisible,
    battery: model.batteryVisible,
    esc: model.electronics.some((entry) => entry.key === "esc"),
    flightController: model.electronics.some(
      (entry) => entry.key === "flightController",
    ),
    receiver: model.electronics.some((entry) => entry.key === "receiver"),
  };

  return {
    schema: "rotorbench.assembly-schematic.v1",
    exportedAt,
    title: model.label,
    source: model.hasSelectedAssembly ? "selected-build" : "sample-assembly",
    parts: {
      frame: model.frame?.id || null,
      motor: model.motor?.id || null,
      propeller: model.propeller?.id || null,
      battery: model.battery?.id || null,
      esc: model.electronics.find((entry) => entry.key === "esc")?.part.id || null,
      flightController:
        model.electronics.find((entry) => entry.key === "flightController")?.part.id
        || null,
      receiver:
        model.electronics.find((entry) => entry.key === "receiver")?.part.id || null,
    },
    coordinateSystem: {
      units: "mm",
      plane: "XZ",
      view: "top-down",
      up: "+Y",
      front: "-Z",
    },
    propellerDirection: model.propellerDirection,
    motorStationSource: mountCoordinateSource(model.frame),
    motorStationSpansMm: {
      leftToRight: Number(model.motorSpanXMm.toFixed(1)),
      frontToRear: Number(model.motorSpanZMm.toFixed(1)),
    },
    motorStations: model.mounts.map((point, index) => ({
      label: `M${index + 1}`,
      output: model.motorOutputLabels[index]?.output ?? null,
      outputLabel: model.motorOutputLabels[index]?.label ?? null,
      spin: model.motorOutputLabels[index]?.spin ?? null,
      positionMm: {
        x: point[0],
        y: point[1],
        z: point[2],
      },
      propellerHandedness: model.propellersVisible
        ? model.propellerOrigins[index]?.[3] || null
        : null,
    })),
    batteryCenterMm: model.batteryPlacement
      ? {
        x: model.batteryPlacement.origin[0],
        y: model.batteryPlacement.origin[1],
        z: model.batteryPlacement.origin[2],
      }
      : null,
    centerOfGravity: model.centerOfGravity.planarOffsetMm
      ? {
          scope: "catalog mass at resolved assembly origins; not measured",
          status: model.centerOfGravity.status,
          massG: model.centerOfGravity.massG,
          lateralMm: model.centerOfGravity.planarOffsetMm.lateral,
          longitudinalMm: model.centerOfGravity.planarOffsetMm.longitudinal,
          magnitudeMm: model.centerOfGravity.planarOffsetMm.magnitude,
        }
      : {
          status: "unavailable",
          reason: model.centerOfGravity.reason,
        },
    measuredCenterOfGravity: model.measuredCenterOfGravity
      ? {
          scope: "build-local physical balance measurement; not independently verified",
          lateralMm: model.measuredCenterOfGravity[0],
          longitudinalMm: model.measuredCenterOfGravity[1],
        }
      : null,
    visibleComponents,
    boundaries: {
      planningSchematic: true,
      productExact: false,
      hardwareReady: false,
      hardwareVerified: false,
      flightReady: false,
    },
  };
}

const STANDALONE_SCHEMATIC_STYLES = `
  .assembly-plan-view { background: #0f1114; }
  .assembly-plan-grid { fill: url(#assembly-grid-major); }
  #assembly-grid-minor path { stroke: #1a1d22; stroke-width: 0.35; fill: none; }
  #assembly-grid-major > path { stroke: #262a30; stroke-width: 0.65; fill: none; }
  .assembly-plan-frame line { stroke: #c2c1bb; stroke-width: 3; stroke-linecap: round; }
  .assembly-plan-frame > rect:first-of-type {
    fill: rgba(236, 235, 230, 0.05); stroke: #c2c1bb; stroke-width: 1.4;
  }
  .assembly-plan-frame .assembly-plan-deck {
    fill: #16191d; stroke: #94948f; stroke-width: 1.1;
  }
  .assembly-plan-battery {
    fill: #d9813f; fill-opacity: 0.88; stroke: #ffc792; stroke-width: 1.4;
  }
  .assembly-plan-battery-label {
    fill: #2c160b; font-family: "Martian Mono", ui-monospace, monospace; font-weight: 700;
    letter-spacing: 0.05em;
  }
  .assembly-plan-electronics rect {
    fill: rgba(143, 123, 255, 0.08); stroke: #8f7bff; stroke-width: 1;
    stroke-dasharray: 3 2;
  }
  .assembly-plan-electronics text, .assembly-plan-motor text,
  .assembly-plan-propeller text, .assembly-plan-axes text {
    fill: #ecebe6; font-family: "Martian Mono", ui-monospace, monospace; font-weight: 600;
    letter-spacing: 0.03em;
  }
  .assembly-plan-axes line { stroke: #3fcdc1; stroke-width: 1; }
  .assembly-plan-front { fill: #5b95ff !important; letter-spacing: 0.08em !important; }
  .assembly-plan-propeller path {
    fill: #c2c1bb; fill-opacity: 0.82; stroke: #ecebe6; stroke-width: 0.8;
  }
  .assembly-plan-propeller.is-ccw path {
    fill: #5b95ff; fill-opacity: 0.82; stroke: #a9c6ff;
  }
  .assembly-plan-propeller > circle {
    fill: #0a0b0d; stroke: #ecebe6; stroke-width: 1;
  }
  .assembly-plan-propeller text { fill: #94948f; }
  .assembly-plan-motor > circle:first-child {
    fill: #1d2126; stroke: #c2c1bb; stroke-width: 2;
  }
  .assembly-plan-motor > circle:first-child.is-hidden {
    fill-opacity: 0.18; stroke-opacity: 0.28;
  }
  .assembly-plan-hub { fill: #5b95ff; }
  .assembly-plan-hub.is-hidden { fill-opacity: 0.18; }
  .assembly-plan-motor.is-hidden text { fill-opacity: 0.35; }
  .assembly-plan-dimensions line {
    fill: none; stroke: #3fcdc1; stroke-width: 0.65; stroke-linecap: round;
  }
  .assembly-plan-dimensions text {
    fill: #ecebe6; stroke: #0f1114; stroke-width: 0.75px;
    paint-order: stroke fill; font-family: "Martian Mono", ui-monospace, monospace;
    font-weight: 600; letter-spacing: 0.04em;
  }
  .assembly-plan-cg-ring {
    fill: none; stroke: #5b95ff; stroke-width: 1.3;
  }
  .assembly-plan-cg line {
    stroke: #5b95ff; stroke-width: 0.65; stroke-linecap: round;
  }
  .assembly-plan-cg-point { fill: #5b95ff; stroke: #0a0b0d; stroke-width: 0.8; }
  .assembly-plan-cg text {
    fill: #5b95ff; stroke: #0f1114; stroke-width: 0.7px; paint-order: stroke fill;
    font-family: "Martian Mono", ui-monospace, monospace; font-weight: 700;
    letter-spacing: 0.04em;
  }
  .assembly-plan-measured-cg-ring { fill: #0a0b0d; stroke: #ffffff; stroke-width: 1.4; }
  .assembly-plan-measured-cg-dot { fill: #3fcdc1; stroke: #0a0b0d; stroke-width: 0.8; }
  .assembly-plan-measured-cg line { stroke: #3fcdc1; stroke-width: 0.7; }
  .assembly-plan-measured-cg text {
    fill: #ffffff; stroke: #0f1114; stroke-width: 0.7px; paint-order: stroke fill;
    font-family: "Martian Mono", ui-monospace, monospace; font-weight: 700;
    letter-spacing: 0.04em;
  }
  .assembly-plan-export-title {
    fill: #5b95ff; font-family: "Martian Mono", ui-monospace, monospace; font-weight: 700;
    letter-spacing: 0.08em;
  }
  .assembly-plan-export-boundary {
    fill: #c2c1bb; font-family: "Martian Mono", ui-monospace, monospace; font-weight: 600;
    letter-spacing: 0.035em;
  }
`;

export function createStandaloneSchematicSvg(svgElement, metadata, serialize) {
  if (!svgElement) throw new Error("No schematic SVG is available to export.");

  const clone = svgElement.cloneNode(true);
  const ownerDocument = svgElement.ownerDocument;
  const namespace = "http://www.w3.org/2000/svg";
  const title = clone.querySelector("title")?.textContent || metadata.title;
  const description = [
    title,
    "Planning schematic generated from RotorBench assembly coordinates.",
    "Not a product-exact render, hardware verification, or flight authorization.",
  ].join(" ");

  const createSvgElement = (name) => ownerDocument.createElementNS(namespace, name);
  clone.setAttribute("xmlns", namespace);
  clone.setAttribute("role", "img");
  clone.setAttribute("aria-label", description);

  let descriptionElement = clone.querySelector("desc");
  if (!descriptionElement) {
    descriptionElement = createSvgElement("desc");
    clone.insertBefore(descriptionElement, clone.querySelector("defs"));
  }
  descriptionElement.textContent = description;

  const metadataElement = createSvgElement("metadata");
  metadataElement.textContent = JSON.stringify(metadata, null, 2);
  clone.insertBefore(metadataElement, clone.querySelector("defs"));

  const styleElement = createSvgElement("style");
  styleElement.textContent = STANDALONE_SCHEMATIC_STYLES;
  clone.insertBefore(styleElement, clone.querySelector("defs"));

  const viewBox = (clone.getAttribute("viewBox") || "0 0 100 100")
    .trim()
    .split(/\s+/)
    .map(Number);
  const [x, y, width, height] = viewBox;
  const band = height * 0.08;
  const exportY = y - band;
  const exportHeight = height + band * 2;
  const fontSize = band * 0.23;
  clone.setAttribute("viewBox", `${x} ${exportY} ${width} ${exportHeight}`);
  clone.setAttribute("width", "100%");
  clone.setAttribute("height", "100%");
  clone.setAttribute("style", "display:block;width:100%;height:100%;background:#0a0b0d");

  const background = createSvgElement("rect");
  background.setAttribute("x", String(x));
  background.setAttribute("y", String(exportY));
  background.setAttribute("width", String(width));
  background.setAttribute("height", String(exportHeight));
  background.setAttribute("fill", "#0a0b0d");
  clone.insertBefore(background, clone.querySelector("defs"));

  const exportTitle = createSvgElement("text");
  exportTitle.setAttribute("class", "assembly-plan-export-title");
  exportTitle.setAttribute("x", String(x + band * 0.5));
  exportTitle.setAttribute("y", String(y - band * 0.43));
  exportTitle.setAttribute("font-size", String(fontSize));
  exportTitle.textContent = `ROTORBENCH · ${
    metadata.source === "selected-build" ? "SELECTED BUILD" : "SAMPLE"
  } · TOP VIEW`;

  const boundary = createSvgElement("text");
  boundary.setAttribute("class", "assembly-plan-export-boundary");
  boundary.setAttribute("x", String(x + band * 0.5));
  boundary.setAttribute("y", String(y + height + band * 0.57));
  boundary.setAttribute("font-size", String(fontSize * 0.88));
  boundary.textContent =
    "PLANNING SCHEMATIC · MOTOR COORDINATES IN mm · NOT PRODUCT-EXACT OR HARDWARE-READY";

  clone.append(exportTitle, boundary);
  const serializer = serialize
    || (typeof XMLSerializer !== "undefined" ? new XMLSerializer() : null);
  if (!serializer) throw new Error("SVG serialization is unavailable.");
  return `<?xml version="1.0" encoding="UTF-8"?>\n${serializer.serializeToString(clone)}`;
}

export default function TwoDViewer({
  assemblySpec = {},
  propellerDirection = "props-out",
  clearedComponents = [],
  measuredCg = null,
  motorOutputs = [],
  motorOutputByCorner = null,
}) {
  const svgRef = useRef(null);
  const [exportStatus, setExportStatus] = useState("");
  const model = buildSchematicModel({
    assemblySpec,
    propellerDirection,
    clearedComponents,
    measuredCg,
    motorOutputs,
    motorOutputByCorner,
  });
  const {
    batteryPlacement,
    bladeCount,
    centerOfGravity,
    electronics,
    electronicsDims,
    hidden,
    label,
    labelSize,
    maxX,
    maxZ,
    minX,
    measuredCenterOfGravity,
    motorRadius,
    motorOutputLabels,
    motorSpanXMm,
    motorSpanZMm,
    mounts,
    mountMaxX,
    mountMaxZ,
    mountMinX,
    mountMinZ,
    padding,
    propellerDiameter,
    propellerOrigins,
    stackLabelY,
    viewMinX,
    viewMinZ,
    viewSize,
  } = model;
  const frameDims = model.frameDims;
  const dimensionTick = Math.max(labelSize * 0.62, 2);
  const xDimensionY = maxZ + padding * 0.52;
  const zDimensionX = minX - padding * 0.48;
  const batteryLabel = batteryPlacement?.size[0] >= labelSize * 5
    ? "BATTERY"
    : "BATT";

  const downloadSchematic = () => {
    try {
      const metadata = buildSchematicExportMetadata(model);
      const svg = createStandaloneSchematicSvg(svgRef.current, metadata);
      const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `rotorbench-assembly-schematic-${Date.now()}.svg`;
      link.click();
      URL.revokeObjectURL(url);
      setExportStatus(
        "Schematic SVG downloaded. Planning view only; not hardware verification.",
      );
    } catch {
      setExportStatus("Could not download the schematic. Try again.");
    }
  };

  return (
    <div className="drone-wrapper assembly-plan-view">
      <div className="assembly-plan-toolbar">
        <div className="assembly-plan-toolbar-copy">
          <strong>Top view</strong>
          <span>
            {mounts.length} motor station{mounts.length === 1 ? "" : "s"} ·
            schematic, not product-exact
            {centerOfGravity.planarOffsetMm
              ? ` · CG X ${formatMillimeters(centerOfGravity.planarOffsetMm.lateral)} / Z ${formatMillimeters(centerOfGravity.planarOffsetMm.longitudinal)} mm`
              : ""}
            {measuredCenterOfGravity
              ? ` · measured X ${formatMillimeters(measuredCenterOfGravity[0])} / Z ${formatMillimeters(measuredCenterOfGravity[1])} mm`
              : ""}
          </span>
        </div>
        <button
          type="button"
          className="assembly-plan-download"
          onClick={downloadSchematic}
        >
          <Download size={15} aria-hidden="true" />
          Download SVG
        </button>
      </div>
      {exportStatus && (
        <span className="visually-hidden" role="status" aria-live="polite">
          {exportStatus}
        </span>
      )}
      <svg
        ref={svgRef}
        viewBox={`${viewMinX} ${viewMinZ} ${viewSize} ${viewSize}`}
        role="img"
        aria-label={label}
        preserveAspectRatio="xMidYMid meet"
      >
        <title>{label}</title>
        <desc>
          Planning schematic from shared assembly coordinates. Not a product-exact
          render or hardware verification.
        </desc>
        <defs>
          <pattern id="assembly-grid-minor" width="10" height="10" patternUnits="userSpaceOnUse">
            <path d="M 10 0 L 0 0 0 10" fill="none" />
          </pattern>
          <pattern id="assembly-grid-major" width="50" height="50" patternUnits="userSpaceOnUse">
            <rect width="50" height="50" fill="url(#assembly-grid-minor)" />
            <path d="M 50 0 L 0 0 0 50" fill="none" />
          </pattern>
        </defs>
        <rect
          x={viewMinX}
          y={viewMinZ}
          width={viewSize}
          height={viewSize}
          className="assembly-plan-grid"
        />

        <g className="assembly-plan-axes" aria-hidden="true">
          <line x1={viewMinX + padding} y1={0} x2={viewMinX + padding + 30} y2={0} />
          <line x1={0} y1={viewMinZ + padding} x2={0} y2={viewMinZ + padding + 30} />
          <text x={viewMinX + padding + 34} y={4} fontSize={labelSize}>X</text>
          <text x={4} y={viewMinZ + padding + 34} fontSize={labelSize}>Z</text>
          <text
            x={(minX + maxX) / 2}
            y={viewMinZ + padding * 0.9}
            textAnchor="middle"
            className="assembly-plan-front"
            fontSize={labelSize * 1.1}
          >
            FRONT ↑
          </text>
        </g>

        {!hidden.has("frame") && (
          <g className="assembly-plan-frame">
            {mounts.map((point, index) => (
              <line
                key={`arm-${index}`}
                x1={0}
                y1={0}
                x2={point[0]}
                y2={point[2]}
              />
            ))}
            <rect
              x={-frameDims[0] / 2}
              y={-frameDims[2] / 2}
              width={frameDims[0]}
              height={frameDims[2]}
              rx={Math.min(frameDims[0], frameDims[2]) * 0.08}
            />
            <rect
              x={-Math.min(frameDims[0] * 0.18, 46)}
              y={-Math.min(frameDims[2] * 0.2, 50)}
              width={Math.min(frameDims[0] * 0.36, 92)}
              height={Math.min(frameDims[2] * 0.4, 100)}
              className="assembly-plan-deck"
            />
          </g>
        )}

        {batteryPlacement && (
          <>
            <rect
              className="assembly-plan-battery"
              x={batteryPlacement.origin[0] - batteryPlacement.size[0] / 2}
              y={batteryPlacement.origin[2] - batteryPlacement.size[2] / 2}
              width={batteryPlacement.size[0]}
              height={batteryPlacement.size[2]}
              rx={Math.min(batteryPlacement.size[0], batteryPlacement.size[2]) * 0.09}
            />
            <text
              className="assembly-plan-battery-label"
              x={batteryPlacement.origin[0]}
              y={batteryPlacement.origin[2] + labelSize * 0.35}
              textAnchor="middle"
              fontSize={labelSize * 0.9}
            >
              {batteryLabel}
            </text>
          </>
        )}

        {electronics.length > 0 && (
          <g className="assembly-plan-electronics" aria-hidden="true">
            <rect
              x={-electronicsDims[0] / 2}
              y={-electronicsDims[2] / 2}
              width={electronicsDims[0]}
              height={electronicsDims[2]}
              rx="2"
            />
            <text
              x={0}
              y={stackLabelY}
              textAnchor="middle"
              fontSize={labelSize}
            >
              {electronics.map((entry) => entry.label).join(" / ")} stack
            </text>
          </g>
        )}

        {propellerOrigins.map((point, index) => {
          const handedness = point[3];
          return (
            <g
              key={`propeller-${index}`}
              className={`assembly-plan-propeller is-${handedness.toLowerCase()}`}
              transform={`translate(${point[0]} ${point[2]})`}
              aria-hidden="true"
            >
              {Array.from({ length: bladeCount }, (_, bladeIndex) => (
                propBladePath(propellerDiameter / 2, bladeCount, bladeIndex)
              ))}
              <circle r={Math.max(propellerDiameter * 0.055, 3)} />
              <text
                x={propellerDiameter * 0.54}
                y={-3}
                fontSize={labelSize * 0.9}
              >
                {handedness}
              </text>
            </g>
          );
        })}

        {mounts.map((point, index) => (
          <g
            key={`motor-${index}`}
            className={`assembly-plan-motor ${
              hidden.has("motor") ? "is-hidden" : ""
            }`}
            transform={`translate(${point[0]} ${point[2]})`}
            aria-hidden="true"
          >
            <circle r={motorRadius} className={hidden.has("motor") ? "is-hidden" : ""} />
            <circle
              r={Math.max(motorRadius * 0.34, 2)}
              className={`assembly-plan-hub ${hidden.has("motor") ? "is-hidden" : ""}`}
            />
            {!hidden.has("motor") && (
              <text y={motorRadius + 7} textAnchor="middle" fontSize={labelSize}>
                {motorOutputLabels[index]
                  ? `OUT ${motorOutputLabels[index].output} ${motorOutputLabels[index].label || ""}`.trimEnd()
                  : `M${index + 1} ${propellerOrigins[index]?.[3] || ""}`}
              </text>
            )}
          </g>
        ))}

        {!hidden.has("motor") && mounts.length > 1 && (
          <g className="assembly-plan-dimensions" aria-hidden="true">
            {motorSpanXMm > 0.05 && (
              <>
                <line
                  x1={mountMinX}
                  y1={xDimensionY}
                  x2={mountMaxX}
                  y2={xDimensionY}
                />
                <line
                  x1={mountMinX}
                  y1={xDimensionY - dimensionTick}
                  x2={mountMinX}
                  y2={xDimensionY + dimensionTick}
                />
                <line
                  x1={mountMaxX}
                  y1={xDimensionY - dimensionTick}
                  x2={mountMaxX}
                  y2={xDimensionY + dimensionTick}
                />
                <text
                  x={(mountMinX + mountMaxX) / 2}
                  y={xDimensionY + labelSize * 1.25}
                  textAnchor="middle"
                  fontSize={labelSize * 0.92}
                >
                  {`X ${formatMillimeters(motorSpanXMm)} mm`}
                </text>
              </>
            )}
            {motorSpanZMm > 0.05 && (
              <>
                <line
                  x1={zDimensionX}
                  y1={mountMinZ}
                  x2={zDimensionX}
                  y2={mountMaxZ}
                />
                <line
                  x1={zDimensionX - dimensionTick}
                  y1={mountMinZ}
                  x2={zDimensionX + dimensionTick}
                  y2={mountMinZ}
                />
                <line
                  x1={zDimensionX - dimensionTick}
                  y1={mountMaxZ}
                  x2={zDimensionX + dimensionTick}
                  y2={mountMaxZ}
                />
                <text
                  x={zDimensionX - labelSize * 0.42}
                  y={(mountMinZ + mountMaxZ) / 2}
                  textAnchor="middle"
                  fontSize={labelSize * 0.92}
                  transform={`rotate(-90 ${zDimensionX - labelSize * 0.42} ${
                    (mountMinZ + mountMaxZ) / 2
                  })`}
                >
                  {`Z ${formatMillimeters(motorSpanZMm)} mm`}
                </text>
              </>
            )}
          </g>
        )}

        {centerOfGravity.planarOffsetMm && (
          <g
            className="assembly-plan-cg"
            transform={`translate(${centerOfGravity.planarOffsetMm.lateral} ${centerOfGravity.planarOffsetMm.longitudinal})`}
            aria-label={`Estimated center of gravity: X ${formatMillimeters(centerOfGravity.planarOffsetMm.lateral)} millimetres, Z ${formatMillimeters(centerOfGravity.planarOffsetMm.longitudinal)} millimetres. Not measured.`}
          >
            <circle className="assembly-plan-cg-ring" r={labelSize * 2.1} />
            <line x1={-labelSize * 2.8} y1="0" x2={labelSize * 2.8} y2="0" />
            <line x1="0" y1={-labelSize * 2.8} x2="0" y2={labelSize * 2.8} />
            <line
              x1={-labelSize * 2.1}
              y1={labelSize * 2.1}
              x2={-labelSize * 7}
              y2={labelSize * 4}
            />
            <circle className="assembly-plan-cg-point" r={labelSize * 0.8} />
            <text
              x={-labelSize * 7.2}
              y={labelSize * 4.3}
              textAnchor="end"
              fontSize={labelSize * 0.92}
            >
              CG EST.
            </text>
          </g>
        )}

        {measuredCenterOfGravity && (
          <g
            className="assembly-plan-measured-cg"
            transform={`translate(${measuredCenterOfGravity[0]} ${measuredCenterOfGravity[1]})`}
            aria-label={`Measured center of gravity: X ${formatMillimeters(measuredCenterOfGravity[0])} millimetres, Z ${formatMillimeters(measuredCenterOfGravity[1])} millimetres. Build-local measurement.`}
          >
            <circle className="assembly-plan-measured-cg-ring" r={labelSize * 2} />
            <line x1={-labelSize * 2.6} y1="0" x2={labelSize * 2.6} y2="0" />
            <line x1="0" y1={-labelSize * 2.6} x2="0" y2={labelSize * 2.6} />
            <circle className="assembly-plan-measured-cg-dot" r={labelSize * 0.8} />
            <text x={labelSize * 3.2} y={labelSize * 2.8} fontSize={labelSize * 0.9}>
              MEASURED CG
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
