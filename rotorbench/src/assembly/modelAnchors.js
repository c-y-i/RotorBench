// Geometry anchors measured from a model's own vertices.
//
// Imported CAD exports rarely place their origin where a part physically
// attaches: a propeller hub can sit 90 mm from the file origin, a frame's
// bounding box is skewed by a camera cage, and a tri-blade bounding box is not
// centred on the hub. Placing parts by bounding-box centre therefore drifts
// props off their shafts and motors off their pads. These helpers read the
// vertex cloud (in model units) and return the physical attachment points.

const EPSILON = 1e-9;

function toPoints(positions) {
  if (!positions) return [];
  if (Array.isArray(positions) && Array.isArray(positions[0])) {
    return positions.filter((point) => point.every(Number.isFinite));
  }
  const points = [];
  for (let index = 0; index + 2 < positions.length; index += 3) {
    const x = positions[index];
    const y = positions[index + 1];
    const z = positions[index + 2];
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      points.push([x, y, z]);
    }
  }
  return points;
}

export function getPointBounds(positions) {
  const points = toPoints(positions);
  if (!points.length) return null;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  points.forEach((point) => {
    for (let axis = 0; axis < 3; axis += 1) {
      if (point[axis] < min[axis]) min[axis] = point[axis];
      if (point[axis] > max[axis]) max[axis] = point[axis];
    }
  });
  return { min, max, size: max.map((value, axis) => value - min[axis]) };
}

// Deterministic sub-sample so very dense meshes stay cheap to analyse.
function samplePoints(points, limit = 6000) {
  if (points.length <= limit) return points;
  const step = points.length / limit;
  const sampled = [];
  for (let index = 0; index < limit; index += 1) {
    sampled.push(points[Math.floor(index * step)]);
  }
  return sampled;
}

function circleFromTwo(a, b) {
  return {
    x: (a[0] + b[0]) / 2,
    z: (a[1] + b[1]) / 2,
    r: Math.hypot(a[0] - b[0], a[1] - b[1]) / 2,
  };
}

function circleFromThree(a, b, c) {
  const d = 2 * (
    a[0] * (b[1] - c[1])
    + b[0] * (c[1] - a[1])
    + c[0] * (a[1] - b[1])
  );
  if (Math.abs(d) < EPSILON) return null;
  const aa = a[0] ** 2 + a[1] ** 2;
  const bb = b[0] ** 2 + b[1] ** 2;
  const cc = c[0] ** 2 + c[1] ** 2;
  const x = (aa * (b[1] - c[1]) + bb * (c[1] - a[1]) + cc * (a[1] - b[1])) / d;
  const z = (aa * (c[0] - b[0]) + bb * (a[0] - c[0]) + cc * (b[0] - a[0])) / d;
  return { x, z, r: Math.hypot(a[0] - x, a[1] - z) };
}

function inCircle(circle, point) {
  return Boolean(circle)
    && Math.hypot(point[0] - circle.x, point[1] - circle.z) <= circle.r * (1 + 1e-7) + EPSILON;
}

// Minimum enclosing circle of 2D points (Welzl, iterative). For a rotor that
// is rotationally symmetric — a propeller or a motor bell — its centre is the
// spin axis, independent of where the file origin sits.
export function minimumEnclosingCircle(points2d) {
  const points = points2d.slice();
  // Deterministic shuffle keeps results reproducible across runs.
  let seed = 2166136261;
  for (let index = points.length - 1; index > 0; index -= 1) {
    seed = (seed * 16777619) >>> 0;
    const swap = seed % (index + 1);
    [points[index], points[swap]] = [points[swap], points[index]];
  }
  let circle = null;
  for (let i = 0; i < points.length; i += 1) {
    if (inCircle(circle, points[i])) continue;
    circle = { x: points[i][0], z: points[i][1], r: 0 };
    for (let j = 0; j < i; j += 1) {
      if (inCircle(circle, points[j])) continue;
      circle = circleFromTwo(points[i], points[j]);
      for (let k = 0; k < j; k += 1) {
        if (inCircle(circle, points[k])) continue;
        circle = circleFromThree(points[i], points[j], points[k]) || circle;
      }
    }
  }
  return circle;
}

// Most part files are exported in metres (glTF) but some arrive in
// millimetres, centimetres or inches. Pick the unit that brings the model
// closest to the catalogue envelope, without stretching the real geometry.
const UNIT_CANDIDATES = [1, 0.001, 0.01, 0.0254];

export function detectUnitScale(extentsModelUnits, targetDimensionsMm, sceneUnitsPerMm = 0.001) {
  const extents = Array.isArray(extentsModelUnits) ? extentsModelUnits : [];
  const largest = Math.max(...extents.filter(Number.isFinite), 0);
  if (!(largest > 0)) return 1;
  const target = Array.isArray(targetDimensionsMm)
    ? Math.max(...targetDimensionsMm.filter(Number.isFinite), 0)
    : 0;
  if (target > 0) {
    const targetScene = target * sceneUnitsPerMm;
    return UNIT_CANDIDATES.reduce((best, unit) => (
      Math.abs(Math.log((largest * unit) / targetScene))
        < Math.abs(Math.log((largest * best) / targetScene))
        ? unit
        : best
    ), 1);
  }
  // No catalogue envelope: an FPV part larger than 3 m is a millimetre file.
  return largest > 3 ? 0.001 : 1;
}

// After unit correction, rotors may still be a stand-in model of a different
// size (a 5.1" catalogue prop drawn with a 5.0" file). Scale uniformly about
// the anchor so the visible sweep matches the catalogue, but never by more than
// a plausible stand-in factor.
export function getRotorFitScale(actualDiameterScene, targetDiameterMm, sceneUnitsPerMm = 0.001) {
  const target = Number(targetDiameterMm) * sceneUnitsPerMm;
  if (!(actualDiameterScene > 0) || !(target > 0)) return 1;
  const ratio = target / actualDiameterScene;
  if (Math.abs(ratio - 1) < 0.03) return 1;
  return ratio >= 0.5 && ratio <= 2 ? ratio : 1;
}

// Rotor anchor: the spin axis in X/Z (minimum enclosing circle) and the base
// plane in Y. Also reports the bell top for motors: the highest slice whose
// radius is still a substantial share of the outer radius, i.e. the top of
// the bell below the thin shaft that a propeller hub seats on.
export function measureRotorAnchor(positions) {
  const points = toPoints(positions);
  if (!points.length) return null;
  const bounds = getPointBounds(points);
  const sample = samplePoints(points);
  const circle = minimumEnclosingCircle(sample.map((point) => [point[0], point[2]]));
  if (!circle) return null;
  const height = bounds.size[1];
  const slices = 40;
  let seatY = bounds.max[1];
  if (height > EPSILON) {
    const radii = new Array(slices).fill(0);
    points.forEach((point) => {
      const slice = Math.min(
        slices - 1,
        Math.floor(((point[1] - bounds.min[1]) / height) * slices),
      );
      const radius = Math.hypot(point[0] - circle.x, point[2] - circle.z);
      if (radius > radii[slice]) radii[slice] = radius;
    });
    for (let slice = slices - 1; slice >= 0; slice -= 1) {
      if (radii[slice] >= circle.r * 0.45) {
        seatY = bounds.min[1] + ((slice + 1) / slices) * height;
        break;
      }
    }
  }
  return {
    axis: [circle.x, circle.z],
    radius: circle.r,
    diameter: circle.r * 2,
    baseY: bounds.min[1],
    topY: bounds.max[1],
    seatY,
    height,
    bounds,
  };
}

// Frame motor pads: for each corner direction take the outermost arm tip, then
// walk a centroid towards the pad so it settles on the motor mount centre. The
// pad's top face is the highest vertex near that centre within the arm band.
export function measureFrameMounts(positions, {
  motorCount = 4,
  padRadius = null,
} = {}) {
  const points = toPoints(positions);
  if (!points.length || motorCount !== 4) return null;
  const bounds = getPointBounds(points);
  const span = Math.max(bounds.size[0], bounds.size[2]);
  const radius = padRadius || span * 0.065;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const mounts = corners.map(([sx, sz]) => {
    const quadrant = points.filter((point) => (
      Math.sign(point[0]) === sx && Math.sign(point[2]) === sz
    ));
    if (!quadrant.length) return null;
    let far = quadrant[0];
    let farDistance = -1;
    quadrant.forEach((point) => {
      const distance = Math.hypot(point[0], point[2]);
      if (distance > farDistance) {
        far = point;
        farDistance = distance;
      }
    });
    let center = [far[0], far[2]];
    for (let iteration = 0; iteration < 10; iteration += 1) {
      const near = quadrant.filter((point) => (
        Math.hypot(point[0] - center[0], point[2] - center[1]) < radius
      ));
      if (!near.length) break;
      center = [
        near.reduce((sum, point) => sum + point[0], 0) / near.length,
        near.reduce((sum, point) => sum + point[2], 0) / near.length,
      ];
    }
    const pad = quadrant.filter((point) => (
      Math.hypot(point[0] - center[0], point[2] - center[1]) < radius * 0.8
    ));
    if (!pad.length) return null;
    const padBottom = Math.min(...pad.map((point) => point[1]));
    // Only the arm plate counts: ignore anything stacked high above it.
    const padTop = Math.max(...pad
      .map((point) => point[1])
      .filter((y) => y <= padBottom + bounds.size[1] * 0.45));
    return [center[0], padTop, center[1], padBottom];
  });
  if (mounts.some((mount) => !mount)) return null;

  // Use the pad symmetry as the frame's true centre; a bounding box skewed by
  // a camera cage or antenna mount would otherwise offset everything.
  const centerX = mounts.reduce((sum, mount) => sum + mount[0], 0) / mounts.length;
  const centerZ = mounts.reduce((sum, mount) => sum + mount[2], 0) / mounts.length;

  // The deck the electronics stack stands on: the top of the bottom plate in
  // the middle of the frame, and the top plate the battery sits on.
  const coreRadius = span * 0.05;
  const core = points.filter((point) => (
    Math.hypot(point[0] - centerX, point[2] - centerZ) < coreRadius
  ));
  const coreYs = core.map((point) => point[1]).sort((a, b) => a - b);
  const armTop = Math.max(...mounts.map((mount) => mount[1]));
  let deckTop = armTop;
  let topPlateTop = bounds.max[1];
  if (coreYs.length) {
    const lowerHalf = coreYs.filter((y) => y <= bounds.min[1] + bounds.size[1] * 0.5);
    if (lowerHalf.length) deckTop = Math.max(armTop, lowerHalf[lowerHalf.length - 1]);
    topPlateTop = coreYs[coreYs.length - 1];
  }

  return {
    center: [centerX, centerZ],
    mounts: mounts.map(([x, y, z]) => [x - centerX, y, z - centerZ]),
    armBottom: Math.min(...mounts.map((mount) => mount[3])),
    armTop,
    deckTop,
    topPlateTop,
    baseY: bounds.min[1],
    bounds,
  };
}
