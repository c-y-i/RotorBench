import {
  buildViewerPlacementAudit,
  getBatteryPlacementMm,
  getExplodedOffsetMm,
  getFallbackDimensionsMm,
  getFrameMountPointsMm,
  getMotorMountOutlineMm,
  getMotorOriginsMm,
  getPropellerHubDiameterMm,
  getPropellerHandedness,
  getPropellerOriginsMm,
  getPropellerSweepDiameterMm,
  getPropellerVariant,
  getStackLevelsMm,
  getUniformModelScale,
  getFrameDeckMm,
  getStackTopMm,
} from "./assemblyTransforms";

const frame = {
  id: "frame-test",
  size: 220,
  stackHeight: 30,
  upper_left_motor_position: [-86.01, 4.75, -70.74],
  upper_right_motor_position: [86.01, 4.75, -70.74],
  lower_right_motor_position: [86.01, 4.75, 70.74],
  lower_left_motor_position: [-86.01, 4.75, 70.74],
  motorMountPatternsMm: [[16, 16], [19, 19]],
  sourceUrl: "https://example.com/frame",
  dataStatus: "verified",
  estimatedFields: [],
};

const motor = {
  id: "motor-test",
  size: "2207",
  mounting_point: [0, 20.15, 0],
  dimensionsMm: [28, 31, 28],
  mountingPatternMm: [16, 16],
  propShaftMm: 5,
  sourceUrl: "https://example.com/motor",
  dataStatus: "verified",
  estimatedFields: [],
};

const propeller = {
  id: "propeller-test",
  size: 5,
  bladeCount: 3,
  mounting_point: [0, 0, 0],
  shaftMm: 5,
  dimensionsMm: [127, 7, 127],
  sourceUrl: "https://example.com/propeller",
  dataStatus: "verified",
  estimatedFields: [],
};

test("motor roots sit on top of the arm pads above the frame mount centers", () => {
  const deck = getFrameDeckMm(frame);
  expect(deck.armThickness).toBe(5);
  expect(getMotorOriginsMm(frame, motor)).toEqual(
    getFrameMountPointsMm(frame).map(([x, y, z]) => [x, y + deck.armThickness, z]),
  );
});

test("the frame deck stacks electronics between the plates and the battery on top", () => {
  const deck = getFrameDeckMm(frame);
  expect(deck.armTop).toBeCloseTo(9.75);
  expect(deck.topPlateBottom).toBeGreaterThan(deck.armTop + 15);
  const stack = {
    esc: { dimensionsMm: [40, 6, 40] },
    flightController: { dimensionsMm: [36, 6, 36] },
  };
  const levels = getStackLevelsMm(frame, stack);
  expect(levels.esc).toBeGreaterThan(deck.deckTop);
  expect(levels.flightController).toBeGreaterThan(levels.esc + 6);
  expect(getStackTopMm(frame, stack)).toBeLessThan(deck.topPlateBottom);
  const battery = getBatteryPlacementMm(frame, { dimensionsMm: [35, 34, 75] }, stack);
  expect(battery.origin[1]).toBeGreaterThan(deck.topPlateTop);
  expect(battery.origin[0]).toBe(0);
  expect(battery.origin[2]).toBeLessThanOrEqual(0);
});

test("explicit motor positions support a two-motor wing layout", () => {
  const wingFrame = {
    id: "wing-frame",
    size: 730,
    motorCount: 2,
    airframeShape: "wing",
    motorPositionsMm: [[-230, 4.75, -240], [230, 4.75, -240]],
    dimensionsMm: [730, 140, 645],
    estimatedFields: ["motor positions"],
    sourceUrl: "https://example.com/wing",
    dataStatus: "estimated",
  };
  const wingMotor = {
    ...motor,
    dimensionsMm: [18, 15.5, 18],
    propShaftMm: 1.5,
  };
  const wingPropeller = {
    ...propeller,
    size: 3.8,
    shaftMm: 1.5,
    dimensionsMm: [96.52, 4, 96.52],
  };

  expect(getFrameMountPointsMm(wingFrame)).toEqual(wingFrame.motorPositionsMm);
  expect(getMotorOriginsMm(wingFrame, wingMotor)).toHaveLength(2);
  expect(getPropellerOriginsMm(wingFrame, wingMotor, wingPropeller))
    .toHaveLength(2);
  const audit = buildViewerPlacementAudit(wingFrame, {
    motor: wingMotor,
    propeller: wingPropeller,
  });
  expect(audit.checks.find((check) => check.id === "motor-roots"))
    .toMatchObject({ label: "2 motor roots", status: "estimated" });
  expect(audit.checks.find((check) => check.id === "propeller-shafts").detail)
    .toMatch(/2 propeller origins/i);
});

test("published planforms drive fallback footprints without inventing thickness", () => {
  expect(getFallbackDimensionsMm("flight_controller", {
    planformMm: [34, 27],
  })).toEqual([34, 8, 27]);
  expect(getFallbackDimensionsMm("flight_controller", {
    planformMm: [34, 27],
    dimensionsMm: [35, 8, 35],
  })).toEqual([35, 8, 35]);
});

test("imported models can match a complete catalog envelope with uniform scale", () => {
  expect(getUniformModelScale(
    [0.2, 0.1, 0.2],
    [100, 50, 100],
  )).toBeCloseTo(0.5);
  expect(getUniformModelScale(
    [0.2, 0.1, 0.2],
    null,
  )).toBe(1);
  expect(getUniformModelScale(
    [0.000001, 0.000001, 0.000001],
    [100, 50, 100],
  )).toBe(1);
});

test("propellers sit above each motor shaft with alternating handedness", () => {
  const origins = getPropellerOriginsMm(frame, motor, propeller);
  const motorOrigins = getMotorOriginsMm(frame, motor);

  origins.forEach((origin, index) => {
    expect(origin[0]).toBeCloseTo(motorOrigins[index][0]);
    expect(origin[2]).toBeCloseTo(motorOrigins[index][2]);
    // Hubs seat on the bell: above the bell top, below the shaft tip.
    expect(origin[1]).toBeGreaterThan(motorOrigins[index][1] + motor.dimensionsMm[1] * 0.5);
    expect(origin[1]).toBeLessThan(motorOrigins[index][1] + motor.dimensionsMm[1]);
  });

  expect(origins.map((origin) => origin[3])).toEqual([
    getPropellerVariant(0),
    getPropellerVariant(1),
    getPropellerVariant(2),
    getPropellerVariant(3),
  ]);
});

test("props-in reverses propeller handedness without changing mount positions", () => {
  const propsOut = getPropellerOriginsMm(frame, motor, propeller, "props-out");
  const propsIn = getPropellerOriginsMm(frame, motor, propeller, "props-in");

  propsIn.forEach((origin, index) => {
    expect(origin.slice(0, 3)).toEqual(propsOut[index].slice(0, 3));
    expect(origin[3]).not.toBe(propsOut[index][3]);
  });
  expect(getPropellerHandedness("upperLeft", "props-in")).toBe("CW");
  expect(getPropellerVariant(0, "props-in")).toBe("CW");
  expect(getPropellerVariant(0, "props-out")).toBe("CCW");
});

test("electronics stack in order and battery clears the stack", () => {
  const esc = { dimensionsMm: [45.6, 8.8, 40] };
  const flightController = { dimensionsMm: [41.6, 7.8, 39.4] };
  const receiver = { dimensionsMm: [28, 8, 24] };
  const battery = { mounting_point: [0, -25, 0], dimensionsMm: [78, 39, 38] };
  const levels = getStackLevelsMm(frame, { esc, flightController, receiver });

  expect(levels.esc).toBeLessThan(levels.flightController);
  expect(levels.flightController).toBeLessThan(levels.receiver);
  expect(getBatteryPlacementMm(frame, battery, { esc, flightController, receiver }).origin[1])
    .toBeGreaterThan(levels.receiver + receiver.dimensionsMm[1]);
});

test("props without explicit hub dimensions get a finite size-derived hub", () => {
  expect(getPropellerHubDiameterMm({
    size: 3.5,
    dimensionsMm: [89.5, 5.5, 89.5],
  })).toBeCloseTo(10.74);
  expect(getPropellerHubDiameterMm({
    size: 5,
    hubDiameterMm: 13,
  })).toBe(13);
});

test("fit-overlay geometry uses catalogued sweep diameter and mount pattern", () => {
  expect(getPropellerSweepDiameterMm({
    size: 3.5,
    dimensionsMm: [89.5, 5.5, 89.5],
  })).toBe(89.5);
  expect(getPropellerSweepDiameterMm({ size: 5 })).toBe(127);
  expect(getMotorMountOutlineMm({ mountingPatternMm: [12, 9] })).toEqual([
    [-6, 0, -4.5],
    [6, 0, -4.5],
    [6, 0, 4.5],
    [-6, 0, 4.5],
    [-6, 0, -4.5],
  ]);
  expect(getMotorMountOutlineMm({})).toBeNull();
});

test("exploded inspection preserves mount axes and restores exact zero offsets", () => {
  expect(getExplodedOffsetMm("frame", true)).toBe(0);
  expect(getExplodedOffsetMm("motor", true)).toBe(0);
  expect(getExplodedOffsetMm("propeller", true)).toBeGreaterThan(0);
  expect(getExplodedOffsetMm("esc", true))
    .toBeLessThan(getExplodedOffsetMm("flight_controller", true));
  expect(getExplodedOffsetMm("flight_controller", true))
    .toBeLessThan(getExplodedOffsetMm("receiver", true));
  expect(getExplodedOffsetMm("battery", true))
    .toBeGreaterThan(getExplodedOffsetMm("receiver", true));
  expect(getExplodedOffsetMm("battery", false)).toBe(0);
  expect(getExplodedOffsetMm("propeller", false)).toBe(0);
});

test("viewer placement audit verifies mounts, shaft alignment, stack, and battery", () => {
  const audit = buildViewerPlacementAudit(frame, {
    motor,
    propeller,
    esc: {
      id: "esc",
      dimensionsMm: [45, 8, 40],
      sourceUrl: "https://example.com/esc",
      dataStatus: "verified",
      estimatedFields: [],
    },
    flightController: {
      id: "fc",
      dimensionsMm: [36, 8, 36],
      sourceUrl: "https://example.com/fc",
      dataStatus: "verified",
      estimatedFields: [],
    },
    receiver: {
      id: "rx",
      dimensionsMm: [24, 7, 18],
      sourceUrl: "https://example.com/rx",
      dataStatus: "verified",
      estimatedFields: [],
    },
    battery: {
      id: "battery",
      dimensionsMm: [78, 39, 38],
      sourceUrl: "https://example.com/battery",
      dataStatus: "verified",
      estimatedFields: [],
    },
  });

  expect(audit.scope).toBe("viewer-placement");
  expect(audit.complete).toBe(true);
  expect(audit.verifiedCount).toBe(8);
  expect(audit.estimatedCount).toBe(0);
  expect(audit.fallbackCount).toBe(0);
  expect(audit.awaitingCount).toBe(0);
  expect(audit.conflictCount).toBe(0);
  expect(audit.checks.map((check) => check.id)).toEqual([
    "frame-mounts",
    "motor-roots",
    "propeller-shafts",
    "electronics-stack",
    "battery-clearance",
    "motor-interface",
    "propeller-hub",
    "propeller-sweep",
  ]);
});

test("viewer placement audit reports missing parts without claiming a placement pass", () => {
  const audit = buildViewerPlacementAudit(frame, {
    motor,
    esc: { id: "esc", dimensionsMm: [45, 8, 40] },
  });

  expect(audit.complete).toBe(false);
  expect(audit.verifiedCount).toBe(3);
  expect(audit.checks.find((check) => check.id === "propeller-shafts")).toMatchObject({
    status: "awaiting",
  });
  expect(audit.checks.find((check) => check.id === "battery-clearance")).toMatchObject({
    status: "awaiting",
  });
});

test("viewer placement audit awaits a frame when no mounts can be resolved", () => {
  const audit = buildViewerPlacementAudit(null, { motor });

  expect(audit.complete).toBe(false);
  expect(audit.verifiedCount).toBe(0);
  expect(audit.checks.every((check) => check.status === "awaiting")).toBe(true);
});

test("viewer placement audit flags mount, hub, and sweep conflicts", () => {
  const audit = buildViewerPlacementAudit(
    { ...frame, motorMountPatternsMm: [[12, 12]] },
    {
      ...{
        motor,
        propeller: {
          ...propeller,
          shaftMm: 1.5,
          dimensionsMm: [180, 7, 180],
        },
      },
    },
  );

  expect(audit.complete).toBe(false);
  expect(audit.conflictCount).toBe(3);
  expect(audit.checks.find((check) => check.id === "motor-interface").status)
    .toBe("conflict");
  expect(audit.checks.find((check) => check.id === "propeller-hub").status)
    .toBe("conflict");
  expect(audit.checks.find((check) => check.id === "propeller-sweep").status)
    .toBe("conflict");
});

test("viewer placement audit keeps estimated and fallback geometry unverified", () => {
  const estimated = buildViewerPlacementAudit(
    { ...frame, estimatedFields: ["motor positions"] },
    { motor, propeller },
  );
  expect(estimated.complete).toBe(false);
  expect(estimated.estimatedCount).toBe(4);
  expect(estimated.checks.find((check) => check.id === "frame-mounts")).toMatchObject({
    status: "estimated",
  });
  expect(estimated.checks.find((check) => check.id === "propeller-sweep")).toMatchObject({
    status: "estimated",
  });

  const fallbackFrame = {
    ...frame,
    upper_left_motor_position: undefined,
    upper_right_motor_position: undefined,
    lower_right_motor_position: undefined,
    lower_left_motor_position: undefined,
  };
  const fallback = buildViewerPlacementAudit(fallbackFrame, { motor, propeller });
  expect(fallback.complete).toBe(false);
  expect(fallback.fallbackCount).toBe(4);
  expect(fallback.checks.find((check) => check.id === "frame-mounts")).toMatchObject({
    status: "fallback",
  });
});

test("viewer placement propagates build-local measurements without verification", () => {
  const audit = buildViewerPlacementAudit(
    frame,
    {
      motor: {
        ...motor,
        measuredFields: ["propShaftMm"],
      },
      propeller,
    },
  );

  expect(audit.complete).toBe(false);
  expect(audit.measuredCount).toBe(1);
  expect(audit.checks.find((check) => check.id === "propeller-hub"))
    .toMatchObject({ status: "measured" });
});
