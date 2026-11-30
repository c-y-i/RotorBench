import {
  detectUnitScale,
  getRotorFitScale,
  measureFrameMounts,
  measureRotorAnchor,
  minimumEnclosingCircle,
} from "./modelAnchors";

// A three-blade rotor whose file origin is far from its hub.
function triBlade({ hub = [0.09, 0.003], radius = 0.0635, base = -0.003 }) {
  const points = [];
  for (let blade = 0; blade < 3; blade += 1) {
    const angle = (Math.PI * 2 * blade) / 3 + 0.4;
    for (let step = 0; step <= 20; step += 1) {
      const r = (radius * step) / 20;
      points.push([hub[0] + Math.cos(angle) * r, base + (step % 2) * 0.006, hub[1] + Math.sin(angle) * r]);
    }
  }
  return points;
}

test("rotor anchors find the hub axis, not the bounding-box centre", () => {
  const anchor = measureRotorAnchor(triBlade({}));
  expect(anchor.axis[0]).toBeCloseTo(0.09, 4);
  expect(anchor.axis[1]).toBeCloseTo(0.003, 4);
  expect(anchor.diameter).toBeCloseTo(0.127, 3);
  expect(anchor.baseY).toBeCloseTo(-0.003, 6);
});

test("motor anchors report the bell seat below the shaft", () => {
  const points = [];
  for (let step = 0; step < 72; step += 1) {
    const angle = (step / 72) * Math.PI * 2;
    for (let y = 0; y <= 0.02; y += 0.002) {
      points.push([Math.cos(angle) * 0.014, y, Math.sin(angle) * 0.014]);
    }
    for (let y = 0.02; y <= 0.033; y += 0.002) {
      points.push([Math.cos(angle) * 0.0025, y, Math.sin(angle) * 0.0025]);
    }
  }
  const anchor = measureRotorAnchor(points);
  expect(anchor.axis[0]).toBeCloseTo(0, 5);
  expect(anchor.seatY).toBeGreaterThan(0.017);
  expect(anchor.seatY).toBeLessThan(0.024);
});

test("frame mounts come from the arm-tip pads and their top face", () => {
  const points = [];
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => {
    for (let step = 0; step <= 30; step += 1) {
      const t = step / 30;
      [0.00475, 0.00975].forEach((y) => points.push([sx * 0.088 * t, y, sz * 0.072 * t]));
    }
    for (let step = 0; step < 24; step += 1) {
      const angle = (step / 24) * Math.PI * 2;
      [0.00475, 0.00975].forEach((y) => points.push([
        sx * 0.088 + Math.cos(angle) * 0.011,
        y,
        sz * 0.072 + Math.sin(angle) * 0.011,
      ]));
    }
  });
  // Camera cage skews the bounding box towards -Z and adds height.
  points.push([0, 0.032, -0.095], [0, 0, 0]);
  const frame = measureFrameMounts(points);
  expect(frame.center[0]).toBeCloseTo(0, 3);
  expect(frame.center[1]).toBeCloseTo(0, 3);
  frame.mounts.forEach(([x, y, z]) => {
    expect(Math.abs(x)).toBeCloseTo(0.088, 2);
    expect(Math.abs(z)).toBeCloseTo(0.072, 2);
    expect(y).toBeCloseTo(0.00975, 5);
  });
});

test("unit detection keeps real-scale metre files and rescues millimetre files", () => {
  expect(detectUnitScale([0.218, 0.032, 0.182], [220, 30, 220])).toBe(1);
  expect(detectUnitScale([218, 32, 182], [220, 30, 220])).toBe(0.001);
  expect(detectUnitScale([218, 32, 182], null)).toBe(0.001);
  expect(getRotorFitScale(0.1318, 129.54)).toBe(1);
  expect(getRotorFitScale(0.1318, 178)).toBeCloseTo(178 / 131.8, 3);
  expect(minimumEnclosingCircle([[0, 0], [2, 0], [1, 1]]).r).toBeCloseTo(1, 6);
});
