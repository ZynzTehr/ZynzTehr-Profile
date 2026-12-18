#!/usr/bin/env node
// Prints the Wrong Spur car keyframes (yard-car-in, yard-car-out and their -tall twins) for src/styles/error.css.
// Model: the car's two trucks sit 45 plan units either side of its midpoint and follow the track; the body is the
// chord between them, so it turns onto the 45 degree diagonal and straightens out again. Speeds match at every
// phase join. Arrival: constant speed through the turnout, then a quadratic brake into the buffer. Departure: a
// quadratic pull-out up the spur, constant speed back through the turnout, a brake to a stop clear of SW-1, a wait,
// then a quadratic run-out along the main. The car fades at the plan edge on the way in and out.
// Usage: node scripts/yard-car-keyframes.mjs > /tmp/cars.css, then paste over the four @keyframes blocks.
import assert from "node:assert/strict";

const HALF = 45;
const L = 72 * Math.SQRT2; // the diagonal from the switch points to the spur foot
const C = Math.SQRT1_2;
const QUAD_OUT = "cubic-bezier(0.33, 0.67, 0.67, 1)"; // starts at twice its average speed, ends at rest
const QUAD_IN = "cubic-bezier(0.33, 0, 0.67, 0.33)"; // starts at rest, ends at twice its average speed

const plans = {
  // main west to east at y 372, points at (150, 372), diagonal to (222, 444), spur east to the buffer
  "": {
    path: (s) => (s <= 0 ? [150 + s, 372] : s <= L ? [150 + s * C, 372 + s * C] : [222 + (s - L), 444]),
    rest: [539, 444],
    sRest: L + 317,
    sIn: -225,
    sStop: -90,
    runOut: { translate: [285, -72], rotate: 0 },
  },
  // main north to south at x 36, points at (36, 70), diagonal to (108, 142), spur east to the buffer
  "-tall": {
    path: (s) => (s <= 0 ? [36, 70 + s] : s <= L ? [36 + s * C, 70 + s * C] : [108 + (s - L), 142]),
    rest: [225, 142],
    sRest: L + 117,
    sIn: -170,
    sStop: -50, // the main above the points is short on the tall plan: stop just clear
    runOut: { translate: [-189, 700], rotate: 90 },
  },
};

const round = (n, d = 1) => Number(n.toFixed(d)) + 0;
const pct = (n) => `${round(n, 2)}%`;

function pose(plan, s) {
  const [ax, ay] = plan.path(s - HALF);
  const [bx, by] = plan.path(s + HALF);
  return [(ax + bx) / 2 - plan.rest[0], (ay + by) / 2 - plan.rest[1], (Math.atan2(by - ay, bx - ax) * 180) / Math.PI];
}

function frame(offset, [tx, ty, angle], { ease, opacity } = {}) {
  const extra = `${opacity === undefined ? "" : ` opacity: ${opacity};`}${ease ? ` animation-timing-function: ${ease};` : ""}`;
  return { offset, css: `  ${pct(offset)} { transform: translate(${round(tx)}px, ${round(ty)}px) rotate(${round(angle)}deg);${extra} }` };
}

// Linear stretch from s0 to s1 between two offsets, one frame per ~15 plan units (the last point is left to the caller).
function stretch(plan, s0, s1, p0, p1) {
  const n = Math.max(1, Math.round(Math.abs(s1 - s0) / 15));
  return Array.from({ length: n }, (_, i) => frame(p0 + ((p1 - p0) * i) / n, pose(plan, s0 + ((s1 - s0) * i) / n)));
}

const sClear = L + HALF; // the rear truck leaves the diagonal
const sEnter = -HALF; // the front truck reaches the points
const blocks = [];

for (const [suffix, plan] of Object.entries(plans)) {
  // Arrival, 950 ms: settles at 92% after a 4-unit overshoot into the buffer.
  const linear = sClear - plan.sIn;
  const brake = plan.sRest + 4 - sClear;
  const speed = (linear + 2 * brake) / 92; // plan units per percent, shared by the linear phase and the brake's start
  const pClear = linear / speed;
  const arrival = [
    ...stretch(plan, plan.sIn, sClear, 0, pClear),
    frame(pClear, pose(plan, sClear), { ease: QUAD_OUT }),
    frame(92, pose(plan, plan.sRest + 4), { ease: "ease-in-out" }),
    frame(100, [0, 0, 0]),
  ];
  arrival[0] = frame(0, pose(plan, plan.sIn), { opacity: 0 });
  arrival.push({ offset: 7, css: "  7% { opacity: 1; }" });
  arrival.sort((a, b) => a.offset - b.offset);
  blocks.push(`@keyframes yard-car-in${suffix} {\n${arrival.map((f) => f.css).join("\n")}\n}`);

  // Departure, 900 ms: pull-out | turnout | brake | 100 ms wait | 330 ms run-out.
  const total = 900;
  const [a, b, c] = [plan.sRest - sClear, sClear - sEnter, sEnter - plan.sStop];
  const v = (2 * a + b + 2 * c) / (total - 100 - 330); // plan units per ms through the turnout
  const [tA, tB, tC] = [(2 * a) / v, b / v, (2 * c) / v];
  const pA = (tA / total) * 100;
  const pB = ((tA + tB) / total) * 100;
  const pC = ((tA + tB + tC) / total) * 100;
  const pD = ((tA + tB + tC + 100) / total) * 100;
  const stop = pose(plan, plan.sStop);
  const departure = [
    frame(0, [0, 0, 0], { ease: QUAD_IN }),
    ...stretch(plan, sClear, sEnter, pA, pB),
    frame(pB, pose(plan, sEnter), { ease: QUAD_OUT }),
    frame(pC, stop),
    frame(pD, stop, { ease: QUAD_IN }),
    { offset: 90, css: "  90% { opacity: 1; }" },
    { offset: 100, css: `  100% { transform: translate(${plan.runOut.translate[0]}px, ${plan.runOut.translate[1]}px) rotate(${plan.runOut.rotate}deg); opacity: 0; }` },
  ];
  blocks.push(`@keyframes yard-car-out${suffix} {\n${departure.map((f) => f.css).join("\n")}\n}`);

  // Self-checks: the model's rest pose is the drawn car, and the run-out starts on the main, axis-aligned.
  assert.deepEqual(pose(plan, plan.sRest).map((n) => round(n, 6)), [0, 0, 0]);
  assert.equal(round(stop[2], 6), suffix ? 90 : 0);
}

console.log(blocks.join("\n\n"));
