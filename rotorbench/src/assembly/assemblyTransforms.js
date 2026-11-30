export const MM_TO_SCENE = 0.001;

export const COMPONENT_FALLBACK_DIMENSIONS_MM = {
  frame: [220, 30, 190],
  motor: [27, 30, 27],
  propeller: [127, 7, 127],
  battery: [76, 35, 38],
  esc: [45, 8, 40],
  flight_controller: [36, 8, 36],
  receiver: [24, 7, 18],
};

export const MOTOR_CORNER_ORDER = ["upperLeft", "upperRight", "lowerRight", "lowerLeft"];

// A conventional quad-X layout alternates handedness diagonally. The matching
// CW/CCW GLBs share the same hub coordinate system.
export const PROPELLER_HANDEDNESS_BY_PROFILE = Object.freeze({
  "props-out": Object.freeze({
    upperLeft: "CCW",
    upperRight: "CW",
    lowerRight: "CCW",
    lowerLeft: "CW",
  }),
  "props-in": Object.freeze({
    upperLeft: "CW",
    upperRight: "CCW",
    lowerRight: "CW",
    lowerLeft: "CCW",
  }),
});

export const PROPELLER_HANDEDNESS_BY_CORNER =
  PROPELLER_HANDEDNESS_BY_PROFILE["props-out"];

export function normalizePropellerDirection(direction) {
  return direction === "props-in" ? "props-in" : "props-out";
}

export function getPropellerHandedness(corner, direction = "props-out") {
  return PROPELLER_HANDEDNESS_BY_PROFILE[normalizePropellerDirection(direction)][corner]
    || "CCW";
}

// Exploded inspection keeps every X/Z mounting coordinate unchanged. Each
// layer moves upward along the same Y axis; zero restores the assembled pose.
export const EXPLODED_LAYER_OFFSETS_MM = Object.freeze({
  frame: 0,
  motor: 0,
  esc: 60,
  flight_controller: 90,
  receiver: 120,
  propeller: 75,
  battery: 170,
});

const numericVector = (value) =>
  Array.isArray(value) && value.length === 3 && value.every(Number.isFinite) ? value : null;
const numericPattern = (value) => (
  Array.isArray(value)
  && value.length === 2
  && value.every(Number.isFinite)
  && value.every((axis) => axis > 0)
    ? value
    : null
);

function patternKey(pattern) {
  return pattern ? `${pattern[0]}x${pattern[1]}` : null;
}

const GEOMETRY_CONFIDENCE = Object.freeze({
  verified: 0,
  measured: 1,
  estimated: 2,
  fallback: 3,
  awaiting: 4,
});

function weakestGeometryStatus(...statuses) {
  return statuses.reduce((weakest, status) => (
    GEOMETRY_CONFIDENCE[status] > GEOMETRY_CONFIDENCE[weakest]
      ? status
      : weakest
  ), "verified");
}

function metadataConfidence(part, fields = []) {
  if (!part?.id) return "awaiting";
  const measuredFields = Array.isArray(part.measuredFields)
    ? part.measuredFields
    : [];
  if (fields.some((field) => measuredFields.includes(field))) {
    return "measured";
  }
  const estimatedFields = Array.isArray(part.estimatedFields)
    ? part.estimatedFields
    : [];
  if (fields.some((field) => estimatedFields.includes(field))) {
    return "estimated";
  }
  if (!part.sourceUrl && !part.dataStatus) return "estimated";
  return "verified";
}

function dimensionsConfidence(part) {
  if (!part?.id) return "awaiting";
  if (part.measuredFields?.includes("dimensionsMm")) return "measured";
  if (!numericVector(part.dimensionsMm)) return "fallback";
  return metadataConfidence(part, ["dimensionsMm"]);
}

export function toSceneVectorMm(value, fallback = [0, 0, 0]) {
  const source = numericVector(value) || fallback;
  return source.map((axis) => Number(axis) * MM_TO_SCENE);
}

export function getFallbackDimensionsMm(type, part = {}) {
  const explicit = numericVector(part.dimensionsMm);
  if (explicit) return explicit;

  const planform = numericPattern(part.planformMm);
  if (planform) {
    const fallback = COMPONENT_FALLBACK_DIMENSIONS_MM[type] || [36, 6, 36];
    return [planform[0], fallback[1], planform[1]];
  }

  if (type === "frame") {
    const wheelbase = Number(part.size);
    if (Number.isFinite(wheelbase) && wheelbase > 0) {
      const span = wheelbase * 0.86;
      return [span, 30, span];
    }
  }

  if (type === "motor") {
    const match = String(part.size || "").match(/^(\d{2})(\d{2})/);
    if (match) {
      const statorDiameter = Number(match[1]) || 22;
      const statorHeight = Number(match[2]) || 7;
      return [statorDiameter + 5, statorHeight + 19, statorDiameter + 5];
    }
  }

  if (type === "propeller" && Number.isFinite(Number(part.size))) {
    const diameter = Number(part.size) * 25.4;
    return [diameter, Number(part.hubThicknessMm) || 7, diameter];
  }

  return [...COMPONENT_FALLBACK_DIMENSIONS_MM[type]];
}

// Uniform scale that brings a model's extents to the catalogue envelope:
// target / actual, using the median axis so one odd axis cannot dominate.
export function getUniformModelScale(actualExtents, targetDimensionsMm, unitScale = MM_TO_SCENE) {
  const actual = numericVector(actualExtents);
  const target = numericVector(targetDimensionsMm);
  if (!actual || !target || !Number.isFinite(unitScale) || unitScale <= 0) return 1;
  const ratios = actual
    .map((value, index) => (target[index] * unitScale) / value)
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((left, right) => left - right);
  if (ratios.length !== 3) return 1;
  const scale = ratios[1];
  return scale >= 0.05 && scale <= 20 ? scale : 1;
}

export function getPropellerHubDiameterMm(propeller = {}) {
  const explicit = Number(propeller.hubDiameterMm);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  const diameter = getFallbackDimensionsMm("propeller", propeller)[0];
  return Math.min(Math.max(diameter * 0.12, 6), 16);
}

export function getPropellerSweepDiameterMm(propeller = {}) {
  return getFallbackDimensionsMm("propeller", propeller)[0];
}

export function getMotorMountOutlineMm(motor = {}) {
  const pattern = numericPattern(motor.mountingPatternMm);
  if (!pattern) return null;
  const halfWidth = pattern[0] / 2;
  const halfDepth = pattern[1] / 2;
  return [
    [-halfWidth, 0, -halfDepth],
    [halfWidth, 0, -halfDepth],
    [halfWidth, 0, halfDepth],
    [-halfWidth, 0, halfDepth],
    [-halfWidth, 0, -halfDepth],
  ];
}

export function getFrameMountPointsMm(frame = {}) {
  const motorCount = Number(frame.motorCount);
  const explicitPositions = Array.isArray(frame.motorPositionsMm)
    && frame.motorPositionsMm.every((position) => numericVector(position))
    && (!Number.isInteger(motorCount) || frame.motorPositionsMm.length === motorCount)
      ? frame.motorPositionsMm.map((position) => position.map(Number))
      : null;
  if (explicitPositions?.length) return explicitPositions;

  const named = [
    numericVector(frame.upper_left_motor_position),
    numericVector(frame.upper_right_motor_position),
    numericVector(frame.lower_right_motor_position),
    numericVector(frame.lower_left_motor_position),
  ];
  if ((!Number.isInteger(motorCount) || motorCount === 4) && named.every(Boolean)) {
    return named;
  }

  const wheelbase = Number(frame.size) || COMPONENT_FALLBACK_DIMENSIONS_MM.frame[0];
  const y = Number(frame.deckOffsetMm) || 4.75;
  if (Number.isInteger(motorCount) && motorCount > 0 && motorCount !== 4) {
    if (motorCount === 2) {
      const motorOffset = wheelbase * 0.315;
      return [
        [-motorOffset, y, 0],
        [motorOffset, y, 0],
      ];
    }
    const radius = wheelbase * 0.36;
    return Array.from({ length: motorCount }, (_, index) => {
      const angle = (Math.PI * 2 * index) / motorCount;
      return [
        Math.sin(angle) * radius,
        y,
        -Math.cos(angle) * radius,
      ];
    });
  }
  const motorOffset = wheelbase / (2 * Math.sqrt(2));
  return [
    [-motorOffset, y, -motorOffset],
    [motorOffset, y, -motorOffset],
    [motorOffset, y, motorOffset],
    [-motorOffset, y, motorOffset],
  ];
}

// Vertical layout of a multirotor frame. Catalogue motor coordinates give the
// arm plate's underside (the pad centre at the bottom of the carbon); motors
// bolt onto the top of that plate, the stack stands on the centre plate
// between the standoffs, and the battery straps onto the top plate.
export function getFrameDeckMm(frame = {}) {
  const mounts = getFrameMountPointsMm(frame);
  const armBottom = mounts.length
    ? Math.min(...mounts.map((mount) => mount[1]))
    : 0;
  const wheelbase = Number(frame.size) || COMPONENT_FALLBACK_DIMENSIONS_MM.frame[0];
  const armThickness = Number(frame.armThicknessMm) > 0
    ? Number(frame.armThicknessMm)
    : frame.airframeShape === "wing" ? 2 : wheelbase >= 180 ? 5 : wheelbase >= 120 ? 4 : 3;
  const armTop = armBottom + armThickness;
  const declaredStandoff = Number(frame.standoffHeightMm);
  const stackHeight = Number(frame.stackHeight);
  const standoffHeight = declaredStandoff > 0
    ? declaredStandoff
    : stackHeight > 0
      ? Math.min(Math.max(stackHeight - armThickness, 16), 36)
      : Math.min(Math.max(wheelbase * 0.11, 14), 30);
  const topPlateThickness = Number(frame.topPlateThicknessMm) > 0
    ? Number(frame.topPlateThicknessMm)
    : 2;
  const topPlateBottom = armTop + standoffHeight;
  return {
    armBottom,
    armThickness,
    armTop,
    deckTop: armTop,
    standoffHeight,
    topPlateBottom,
    topPlateTop: topPlateBottom + topPlateThickness,
  };
}

export function getMotorOriginsMm(frame, motor) {
  // Motor roots sit on the top face of the arm pad, directly above the frame's
  // mounting centre. Models are anchored at their base centre in the viewer.
  const { armThickness } = getFrameDeckMm(frame);
  return getFrameMountPointsMm(frame, motor).map(([x, y, z]) => [x, y + armThickness, z]);
}

// A prop hub seats on the bell, below the shaft and nut.
export function getMotorSeatHeightMm(motor = {}) {
  const seat = Number(motor.seatHeightMm);
  if (Number.isFinite(seat) && seat > 0) return seat;
  return getFallbackDimensionsMm("motor", motor)[1] * 0.62;
}

export function getPropellerOriginsMm(
  frame,
  motor,
  propeller,
  direction = "props-out",
) {
  // The hub anchor is measured from the prop geometry (its spin axis), so a
  // prop always shares its motor's X/Z axis and seats on the bell.
  const motorOrigins = getMotorOriginsMm(frame, motor);
  const seatHeightMm = getMotorSeatHeightMm(motor);
  const seatClearanceMm = 0.5;

  return motorOrigins.map((origin, index) => [
    origin[0],
    origin[1] + seatHeightMm + seatClearanceMm,
    origin[2],
    getPropellerHandedness(MOTOR_CORNER_ORDER[index], direction),
  ]);
}

// Electronics stand on the centre plate on soft-mount grommets and stack
// upwards between the standoffs.
export const STACK_GROMMET_MM = 3;

export function getStackLevelsMm(frame = {}, parts = {}) {
  const startY = getFrameDeckMm(frame).deckTop + STACK_GROMMET_MM;
  const gap = 3;
  let top = startY;

  return ["esc", "flightController", "receiver"].reduce((levels, type) => {
    const part = parts[type];
    if (!part) return levels;
    const height = getFallbackDimensionsMm(
      type === "flightController" ? "flight_controller" : type,
      part,
    )[1];
    levels[type] = top;
    top += height + gap;
    return levels;
  }, {});
}

export function getStackTopMm(frame = {}, parts = {}) {
  const levels = getStackLevelsMm(frame, parts);
  return Object.entries(levels).reduce((top, [type, level]) => {
    const height = getFallbackDimensionsMm(
      type === "flightController" ? "flight_controller" : type,
      parts[type],
    )[1];
    return Math.max(top, level + height);
  }, getFrameDeckMm(frame).deckTop);
}

// The pack straps onto the top plate (or onto a stack tall enough to poke
// through it), lying along the aircraft. X/Z keep the catalogue strap offset
// and the usual slight forward bias, so the CG estimate and the 3D agree.
export function getBatteryPlacementMm(frame = {}, battery = {}, parts = {}) {
  const frameDims = getFallbackDimensionsMm("frame", frame);
  const batteryDims = getFallbackDimensionsMm("battery", battery);
  const deck = getFrameDeckMm(frame);
  const support = Math.max(deck.topPlateTop, getStackTopMm(frame, parts));
  const mount = numericVector(battery.mounting_point) || [0, 0, 0];
  return {
    origin: [
      mount[0],
      support + 0.5,
      mount[2] - Math.min(frameDims[2] * 0.15, 18),
    ],
    size: batteryDims,
  };
}

export function getPropellerVariant(index, direction = "props-out") {
  return getPropellerHandedness(MOTOR_CORNER_ORDER[index], direction);
}

export function getExplodedOffsetMm(componentType, exploded = false) {
  if (!exploded) return 0;
  return EXPLODED_LAYER_OFFSETS_MM[componentType] || 0;
}

export function buildViewerPlacementAudit(frame = null, parts = {}) {
  const hasFrame = Boolean(frame?.id);
  const mounts = hasFrame ? getFrameMountPointsMm(frame) : [];
  const explicitMounts = hasFrame
    && Array.isArray(frame.motorPositionsMm)
    && frame.motorPositionsMm.length > 0
    && frame.motorPositionsMm.every((position) => numericVector(position));
  const namedMounts = hasFrame && (
    explicitMounts
    || [
      frame.upper_left_motor_position,
      frame.upper_right_motor_position,
      frame.lower_right_motor_position,
      frame.lower_left_motor_position,
    ].every((position) => numericVector(position))
  );
  const mountCount = mounts.length;
  const mountCountLabel = mountCount === 1
    ? "one"
    : mountCount === 2 ? "two" : String(mountCount);
  const frameMountStatus = !hasFrame
    ? "awaiting"
    : namedMounts
      ? metadataConfidence(frame, ["motor positions", "motorPositions"])
      : "fallback";
  const checks = [{
    id: "frame-mounts",
    label: "Frame motor mounts",
    status: frameMountStatus,
    detail: !hasFrame
      ? "Select a frame to resolve its motor mounting centers."
      : frameMountStatus === "verified"
        ? `${mountCount} named, source-backed frame coordinates resolve to motor mounting centers.`
        : frameMountStatus === "estimated"
          ? "Explicit mount coordinates are present, but the catalog marks their source as estimated."
          : "Mounting centers are generated from wheelbase because explicit coordinates are unavailable.",
  }];

  const motorOrigins = hasFrame && parts.motor
    ? getMotorOriginsMm(frame, parts.motor)
    : [];
  const motorsAligned = motorOrigins.length === mountCount
    && motorOrigins.length > 0
    && motorOrigins.every((origin, index) => (
      Math.abs(origin[0] - mounts[index][0]) < 1e-9
      && Math.abs(origin[2] - mounts[index][2]) < 1e-9
      && origin[1] >= mounts[index][1]
    ));
  checks.push({
    id: "motor-roots",
    label: `${mountCount || 0} motor roots`,
    status: motorsAligned ? frameMountStatus : "awaiting",
    detail: motorsAligned
      ? frameMountStatus === "verified"
        ? `All ${mountCountLabel} source-backed motor root origins use the frame mount coordinates.`
        : `All ${mountCountLabel} motor roots use the available frame coordinates, whose source is estimated or fallback geometry.`
      : !parts.motor
        ? "Select motors to place motor roots."
        : "Select a frame to resolve motor mount coordinates.",
  });

  const propellerOrigins = motorsAligned && parts.propeller
    ? getPropellerOriginsMm(frame, parts.motor, parts.propeller)
    : [];
  const motorHeight = getMotorSeatHeightMm(parts.motor || {});
  const propellersAligned = propellerOrigins.length === mountCount
    && propellerOrigins.length > 0
    && propellerOrigins.every((origin, index) => (
      Math.abs(origin[0] - motorOrigins[index][0]) < 1e-9
      && Math.abs(origin[2] - motorOrigins[index][2]) < 1e-9
      && origin[1] > motorOrigins[index][1] + motorHeight
    ));
  checks.push({
    id: "propeller-shafts",
    label: "Propeller-to-shaft alignment",
    status: propellersAligned
      ? weakestGeometryStatus(
          frameMountStatus,
          metadataConfidence(parts.motor, ["mounting_point"]),
          metadataConfidence(parts.propeller, ["mounting_point"]),
        )
      : "awaiting",
    detail: propellersAligned
      ? `${mountCount} propeller origins share each motor's X/Z axis and sit above the motor top at the available source confidence.`
      : !parts.propeller
        ? "Select propellers to check hub placement above the motor shafts."
        : !parts.motor
          ? "Select motors to resolve four propeller shaft positions."
          : "Select a frame to resolve propeller placement.",
  });

  const stackParts = {
    esc: parts.esc || null,
    flightController: parts.flightController || null,
    receiver: parts.receiver || null,
  };
  const levels = hasFrame ? getStackLevelsMm(frame, stackParts) : {};
  const selectedStackTypes = Object.keys(stackParts).filter((type) => stackParts[type]);
  const electronicsComplete = selectedStackTypes.length === 3;
  const escHeight = getFallbackDimensionsMm("esc", stackParts.esc || {})[1];
  const fcHeight = getFallbackDimensionsMm(
    "flight_controller",
    stackParts.flightController || {},
  )[1];
  const electronicsOrdered = electronicsComplete
    && levels.esc < levels.flightController
    && levels.esc + escHeight <= levels.flightController
    && levels.flightController < levels.receiver
    && levels.flightController + fcHeight <= levels.receiver;
  checks.push({
    id: "electronics-stack",
    label: "Electronics stack order",
    status: electronicsOrdered
      ? weakestGeometryStatus(
          metadataConfidence(frame, ["stackHeight", "dimensionsMm"]),
          dimensionsConfidence(stackParts.esc),
          dimensionsConfidence(stackParts.flightController),
          dimensionsConfidence(stackParts.receiver),
        )
      : "awaiting",
    detail: electronicsOrdered
      ? "ESC, flight controller, and receiver occupy separated ascending levels at the available source confidence."
      : !hasFrame
        ? "Select a frame to resolve the electronics stack base."
        : "Select ESC, flight controller, and receiver to verify stack order.",
  });

  const hasElectronics = selectedStackTypes.length > 0;
  const batteryPlacement = hasFrame && parts.battery && hasElectronics
    ? getBatteryPlacementMm(frame, parts.battery, stackParts)
    : null;
  const batteryClearsStack = Boolean(
    batteryPlacement && batteryPlacement.origin[1] > getStackTopMm(frame, stackParts),
  );
  checks.push({
    id: "battery-clearance",
    label: "Battery above electronics",
    status: batteryClearsStack
      ? weakestGeometryStatus(
          metadataConfidence(frame, ["stackHeight", "dimensionsMm"]),
          dimensionsConfidence(parts.battery),
          dimensionsConfidence(stackParts.esc),
          dimensionsConfidence(stackParts.flightController),
          dimensionsConfidence(stackParts.receiver),
        )
      : "awaiting",
    detail: batteryClearsStack
      ? "The battery origin clears the highest selected electronics component."
      : !hasFrame
        ? "Select a frame to resolve battery placement."
        : !parts.battery
          ? "Select a battery to check clearance above the electronics."
          : "Select electronics to establish the stack height.",
  });

  const motorPattern = numericPattern(parts.motor?.mountingPatternMm);
  const frameMotorPatterns = Array.isArray(parts.motor ? frame?.motorMountPatternsMm : null)
    ? frame.motorMountPatternsMm.map(numericPattern).filter(Boolean)
    : [];
  const motorInterfaceKnown = Boolean(motorPattern && frameMotorPatterns.length);
  const motorInterfaceMatches = motorInterfaceKnown
    && frameMotorPatterns.some(
      (pattern) => patternKey(pattern) === patternKey(motorPattern),
    );
  checks.push({
    id: "motor-interface",
    label: "Motor mount interface",
    status: motorInterfaceKnown
      ? motorInterfaceMatches
        ? weakestGeometryStatus(
            metadataConfidence(frame, ["motorMountPatternsMm"]),
            metadataConfidence(parts.motor, ["mountingPatternMm"]),
          )
        : "conflict"
      : "awaiting",
    detail: motorInterfaceKnown
      ? motorInterfaceMatches
        ? `The motor's ${patternKey(motorPattern)} mm pattern is listed by the frame.`
        : `The motor's ${patternKey(motorPattern)} mm pattern is not among the frame's listed patterns.`
      : !parts.motor
        ? "Select motors to compare mounting patterns."
        : "Frame or motor mounting-pattern metadata is incomplete.",
  });

  const propShaft = Number(parts.motor?.propShaftMm);
  const propBore = Number(parts.propeller?.shaftMm);
  const propHubKnown = Number.isFinite(propShaft)
    && propShaft > 0
    && Number.isFinite(propBore)
    && propBore > 0;
  const propHubMatches = propHubKnown && propShaft === propBore;
  checks.push({
    id: "propeller-hub",
    label: "Propeller hub interface",
    status: propHubKnown
      ? propHubMatches
        ? weakestGeometryStatus(
            metadataConfidence(parts.motor, ["propShaftMm"]),
            metadataConfidence(parts.propeller, ["shaftMm"]),
          )
        : "conflict"
      : "awaiting",
    detail: propHubKnown
      ? propHubMatches
        ? `The propeller's ${propBore} mm bore matches the motor's ${propShaft} mm shaft.`
        : `The propeller's ${propBore} mm bore does not match the motor's ${propShaft} mm shaft.`
      : !parts.propeller
        ? "Select propellers to compare shaft and bore."
        : "Motor shaft or propeller bore metadata is incomplete.",
  });

  const propellerDiameter = parts.propeller
    ? getFallbackDimensionsMm("propeller", parts.propeller)[0]
    : null;
  let minimumSweepClearance = null;
  if (propellersAligned && propellerDiameter) {
    for (let left = 0; left < propellerOrigins.length; left += 1) {
      for (let right = left + 1; right < propellerOrigins.length; right += 1) {
        const dx = propellerOrigins[left][0] - propellerOrigins[right][0];
        const dz = propellerOrigins[left][2] - propellerOrigins[right][2];
        const clearance = Math.hypot(dx, dz) - propellerDiameter;
        minimumSweepClearance = minimumSweepClearance == null
          ? clearance
          : Math.min(minimumSweepClearance, clearance);
      }
    }
  }
  checks.push({
    id: "propeller-sweep",
    label: "Propeller sweep separation",
    status: minimumSweepClearance == null
      ? "awaiting"
      : minimumSweepClearance >= 0
        ? weakestGeometryStatus(
            frameMountStatus,
            dimensionsConfidence(parts.propeller),
          )
        : "conflict",
    detail: minimumSweepClearance == null
      ? "Select motors and propellers to resolve sweep separation."
      : minimumSweepClearance >= 0
        ? `The closest propeller discs leave ${minimumSweepClearance.toFixed(1)} mm between tips.`
        : `The closest propeller discs overlap by ${Math.abs(minimumSweepClearance).toFixed(1)} mm.`,
  });

  return {
    checks,
    verifiedCount: checks.filter((check) => check.status === "verified").length,
    measuredCount: checks.filter((check) => check.status === "measured").length,
    estimatedCount: checks.filter((check) => check.status === "estimated").length,
    fallbackCount: checks.filter((check) => check.status === "fallback").length,
    awaitingCount: checks.filter((check) => check.status === "awaiting").length,
    conflictCount: checks.filter((check) => check.status === "conflict").length,
    assembledCount: checks.filter((check) => (
      ["verified", "measured", "estimated", "fallback"].includes(check.status)
    )).length,
    complete: checks.every((check) => check.status === "verified"),
    scope: "viewer-placement",
  };
}
