import {
  Camera,
  CanvasTexture,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
} from "three";

// RICH weight: one multiply canvas over the finished LIGHT sheet. It can only darken (12% at most) and never repaints
// content, so removing it restores LIGHT exactly.
const SILK = "cubic-bezier(0.22, 1, 0.36, 1)";
const RENDER_SCALE = 0.5;
const REFERENCE_WIDTH = 1376; // the sheet at 1440px, where the branch was composed
const DRIFT_MS = 1600;
const SETTLED = 0.002;

// Olive twig shadow in reference px from the sheet's top-left (y down). Stems: [ax, ay, bx, by]. Leaves: [base x, base y, angle deg, length].
const STEMS = [
  [-18, 50, 182, 60],
  [182, 60, 402, 88],
  [402, 88, 662, 146],
  [402, 88, 492, 152],
  [492, 152, 567, 248],
];
const LEAVES = [
  [86, 56, 44, 80],
  [218, 64, 38, 88],
  [284, 72, -26, 74],
  [358, 83, 50, 94],
  [492, 114, 40, 86],
  [644, 142, 16, 72],
  [452, 124, 74, 82],
  [526, 196, 16, 84],
  [562, 240, 62, 72],
];

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uMask;
  uniform vec2 uSize;
  uniform vec2 uTexel;
  uniform float uScale;
  uniform vec2 uDrift;
  uniform vec3 uLamp;
  uniform float uThrow;
  uniform float uPass;
  uniform vec4 uStem[5];
  uniform vec4 uLeaf[9];
  varying vec2 vUv;

  const float AMPLITUDE = 0.12;
  const float RELIEF = 1.0;
  const vec3 WARM = vec3(0.78, 0.9, 1.0);

  float sdVesica(vec2 p, float r, float d) {
    p = abs(p);
    float b = sqrt(r * r - d * d);
    return (p.y - b) * d > p.x * b ? length(p - vec2(0.0, b)) : length(p - vec2(-d, 0.0)) - r;
  }

  float sdSegment(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
  }

  void main() {
    vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uSize;
    vec2 drifted = px - uDrift;
    vec2 q = drifted / uScale;

    // a. Olive branch from the upper-left window: lanceolate leaves, penumbra widening away from the glass.
    float branch = 0.0;
    for (int i = 0; i < 5; i++) {
      float soft = 1.2 + 0.005 * uStem[i].x;
      branch = max(branch, 0.55 * (1.0 - smoothstep(-soft, soft, sdSegment(q, uStem[i].xy, uStem[i].zw) - 1.3)));
    }
    for (int i = 0; i < 9; i++) {
      vec4 leaf = uLeaf[i];
      vec2 dir = vec2(cos(leaf.z), sin(leaf.z));
      vec2 d = q - leaf.xy - dir * leaf.w * 0.5;
      float halfLength = leaf.w * 0.5;
      float halfWidth = leaf.w * 0.11;
      float r = 0.5 * (halfWidth + halfLength * halfLength / halfWidth);
      float soft = 1.2 + 0.006 * leaf.x;
      float sd = sdVesica(vec2(dot(d, vec2(-dir.y, dir.x)), dot(d, dir)), r, r - halfWidth);
      branch = max(branch, 0.9 * (1.0 - smoothstep(-soft, soft, sd)));
    }

    // Sun shafts: MonarchReliefCanvas's dapple and raking-sun terms. The gaps between shafts carry the shade, strongest
    // at the window and thinning out along the light's diagonal; a faint room falloff deepens away from the glass.
    vec2 uv = drifted / uSize;
    float along = (uv.x + uv.y) * 0.5;
    float beamCross = (uv.x * 0.58 + (1.0 - uv.y) * 0.81) * 10.5;
    float rakingSunlight = smoothstep(-0.35, 0.78, sin(beamCross) * cos(beamCross * 0.67));
    float shafts = (1.0 - rakingSunlight) * 0.34 * (1.0 - smoothstep(0.02, 1.1, along));
    float ambient = 0.1 * smoothstep(0.12, 0.85, along);

    // White margins: narrow on the window side so the branch still enters there, wide on the far sides.
    float edge = smoothstep(14.0, 64.0, min(px.x, px.y) / uScale) * smoothstep(22.0, 230.0, min(uSize.x - px.x, uSize.y - px.y) / uScale);
    float windowShade = (1.0 - (1.0 - branch) * (1.0 - shafts) * (1.0 - ambient)) * edge;

    // b. Pointer lamp and d. the throw light-pass, a band parallel to the sun that sweeps lower-left to upper-right.
    float lamp = uLamp.z * 0.8 * (1.0 - smoothstep(0.0, 210.0 * uScale, distance(px, uLamp.xy)));
    float diagonal = (px.x + uSize.y - px.y) / (uSize.x + uSize.y);
    float band = 0.85 * (1.0 - smoothstep(0.0, 0.15, abs(diagonal - mix(-0.25, 1.25, uPass))));
    windowShade *= 1.0 - max(lamp, band);

    // c. Intaglio relief: the wall facing the light darkens, the far wall lifts the room light. r static, g spur route, b main route.
    vec3 lines = vec3(1.0, 1.0 - uThrow, uThrow);
    float gx = dot(texture2D(uMask, vUv + vec2(uTexel.x * 0.5, 0.0)).rgb - texture2D(uMask, vUv - vec2(uTexel.x * 0.5, 0.0)).rgb, lines);
    float gy = dot(texture2D(uMask, vUv - vec2(0.0, uTexel.y * 0.5)).rgb - texture2D(uMask, vUv + vec2(0.0, uTexel.y * 0.5)).rgb, lines);
    float relief = clamp((gx + gy) * 0.7071 * 2.6, -1.0, 1.0);
    float shade = relief > 0.0 ? windowShade + relief * RELIEF * (1.0 - windowShade) : windowShade * (1.0 + relief * 0.9);

    // Half-level dither keeps the soft gradients from banding in 8 bits.
    float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    gl_FragColor = vec4(clamp(1.0 - AMPLITUDE * shade * WARM + dither, 1.0 - AMPLITUDE, 1.0), 1.0);
  }
`;

export async function initRichLayer(sheet: HTMLElement): Promise<void> {
  // Let the LIGHT arrival finish drawing first, so no pressed groove appears before its ink.
  await Promise.race([
    Promise.allSettled(document.getAnimations().map((animation) => animation.finished)),
    new Promise((resolve) => window.setTimeout(resolve, 3000)),
  ]);
  const root = document.documentElement;
  const go = sheet.querySelector<HTMLElement>(".yard-go");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cleanups: Array<() => void> = [];
  const off = () => {
    for (const undo of cleanups.splice(0).reverse()) {
      try {
        undo();
      } catch {
        // keep tearing down: LIGHT must come back whatever failed
      }
    }
    root.dataset.rich = "off";
  };
  const on = (target: EventTarget, type: string, listener: (event: Event) => void, options?: AddEventListenerOptions) => {
    target.addEventListener(type, listener, options);
    cleanups.push(() => target.removeEventListener(type, listener, options));
  };

  // Forced colours keep the system palette exact.
  if (matchMedia("(forced-colors: active)").matches) return off();

  try {
    const canvas = document.createElement("canvas");
    canvas.className = "yard-rich";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:multiply;opacity:0";
    sheet.append(canvas);
    cleanups.push(() => canvas.remove());

    const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: "low-power" });
    cleanups.push(() => {
      // Release the GPU context now rather than at garbage collection.
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
      renderer.dispose();
    });
    let shaderFailed = false;
    renderer.debug.onShaderError = () => {
      shaderFailed = true;
    };
    renderer.setPixelRatio(RENDER_SCALE);

    const mask = document.createElement("canvas");
    const pen = mask.getContext("2d");
    if (!pen) throw new Error("2D canvas unavailable");

    const uniforms = {
      uMask: { value: new CanvasTexture(mask) },
      uSize: { value: new Vector2(1, 1) },
      uTexel: { value: new Vector2(1, 1) },
      uScale: { value: 1 },
      uDrift: { value: new Vector2() },
      uLamp: { value: new Vector3() },
      uThrow: { value: 0 },
      uPass: { value: 1 },
      uStem: { value: STEMS.map(([ax, ay, bx, by]) => new Vector4(ax, ay, bx, by)) },
      uLeaf: { value: LEAVES.map(([x, y, deg, length]) => new Vector4(x, y, (deg * Math.PI) / 180, length)) },
    };
    const geometry = new PlaneGeometry(2, 2);
    const material = new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, depthTest: false, depthWrite: false });
    cleanups.push(() => {
      geometry.dispose();
      material.dispose();
      uniforms.uMask.value.dispose();
    });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    const scene = new Scene().add(mesh);
    const camera = new Camera();

    // The sheet's viewport box, cached for the lamp; refreshed on resize and scroll, never per pointer move.
    let sheetBox = sheet.getBoundingClientRect();
    let fitted = "";
    const fit = (): boolean => {
      const box = (sheetBox = sheet.getBoundingClientRect());
      const art = Array.from(sheet.querySelectorAll<SVGSVGElement>(".yard-art")).find(
        (svg) => getComputedStyle(svg).display !== "none",
      );
      const key = `${box.width}x${box.height} ${art?.getAttribute("class")}`;
      if (key === fitted || box.width < 2 || box.height < 2) return false;
      fitted = key;
      renderer.setSize(box.width, box.height, false);
      const { width, height } = canvas;
      uniforms.uSize.value.set(box.width, box.height);
      uniforms.uTexel.value.set(1 / width, 1 / height);
      uniforms.uScale.value = Math.min(1, Math.max(0.6, box.width / REFERENCE_WIDTH));

      // Rasterise the visible plan once, through each element's own matrix, into sheet-aligned mask pixels.
      mask.width = width;
      mask.height = height;
      pen.fillStyle = "#000";
      pen.fillRect(0, 0, width, height);
      if (art) {
        const sx = width / box.width;
        const sy = height / box.height;
        const place = (m: DOMMatrix) => {
          pen.setTransform(sx, 0, 0, sy, -box.left * sx, -box.top * sy);
          pen.transform(m.a, m.b, m.c, m.d, m.e, m.f);
        };
        pen.globalCompositeOperation = "lighter";
        const channels: Array<[string, string]> = [
          [".ya-rail, .ya-stop, .ya-route--common", "#f00"],
          [".ya-route--spur", "#0f0"],
          [".ya-route--main, .ya-route-head", "#00f"],
        ];
        for (const [selector, colour] of channels) {
          for (const el of art.querySelectorAll<SVGGraphicsElement>(selector)) {
            const m = el.getScreenCTM();
            const d = el.getAttribute("d");
            if (!m || !d) continue;
            place(m);
            const path = new Path2D(d);
            // The pressed groove is wider than its inked line, so the bevel lands on paper rather than under ink.
            pen.fillStyle = colour;
            pen.strokeStyle = colour;
            if (el.classList.contains("ya-stop")) {
              pen.fill(path);
              pen.lineWidth = 1; // stop glyphs carry scale(1.6..2) in their own matrix
            } else {
              pen.lineWidth = (parseFloat(getComputedStyle(el).strokeWidth) || 1.4) * 2.5;
            }
            pen.stroke(path);
          }
        }
        // The car is printed over its rails, so no plate mark shows through it. The svg's matrix ignores a mid-arrival car transform.
        const car = art.querySelector<SVGRectElement>(".ya-car rect");
        const m = art.getScreenCTM();
        if (car && m) {
          place(m);
          pen.globalCompositeOperation = "source-over";
          pen.fillStyle = "#000";
          pen.fillRect(car.x.baseVal.value, car.y.baseVal.value, car.width.baseVal.value, car.height.baseVal.value);
        }
      }
      // A resized mask needs fresh texture storage.
      uniforms.uMask.value.dispose();
      const texture = new CanvasTexture(mask);
      texture.minFilter = LinearFilter;
      texture.generateMipmaps = false;
      uniforms.uMask.value = texture;
      return true;
    };

    let hovered = go?.matches(":hover") ?? false;
    const focusSelector = CSS.supports("selector(:focus-visible)") ? ":focus-visible" : ":focus";
    let focused = go?.matches(focusSelector) ?? false;
    const thrown = () => (sheet.hasAttribute("data-thrown") || hovered || focused ? 1 : 0);

    const start = performance.now();
    const lampAt = new Vector2();
    const lampTo = new Vector2();
    let pointerX = 0;
    let pointerY = 0;
    let lampLevel = 0;
    let lampTarget = 0;
    let throwTarget = thrown();
    uniforms.uThrow.value = throwTarget;
    let raf = 0;
    let last = start;
    let drawn = -Infinity;
    let stopped = false;
    let resizeTimer = 0;
    cleanups.push(() => {
      stopped = true;
      cancelAnimationFrame(raf);
      clearTimeout(resizeTimer);
    });

    // Advances every eased value to `now`; returns true while anything is still moving.
    const step = (now: number): boolean => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      let moving = false;

      const arrival = Math.min(1, (now - start) / DRIFT_MS);
      const drift = reduced ? 0 : (12 * (1 - arrival) ** 4) / Math.SQRT2;
      uniforms.uDrift.value.set(-drift, -drift);
      if (!reduced && arrival < 1) moving = true;

      const swing = uniforms.uThrow;
      swing.value += (throwTarget - swing.value) * (reduced ? 1 : 1 - Math.exp(-dt * 7));
      const gap = Math.abs(throwTarget - swing.value);
      if (gap < SETTLED) swing.value = throwTarget;
      else moving = true;
      // The light-pass runs on the ease's elapsed time (log of the remaining gap), so the band crosses at an even speed.
      uniforms.uPass.value = Math.min(1, Math.log(Math.max(gap, SETTLED)) / Math.log(SETTLED));

      lampTo.set(pointerX - sheetBox.left, pointerY - sheetBox.top);
      if (lampLevel < 0.01) lampAt.copy(lampTo);
      const ease = 1 - (1 - 0.065) ** (dt * 60);
      lampAt.lerp(lampTo, ease);
      lampLevel += (lampTarget - lampLevel) * ease;
      if (lampAt.distanceTo(lampTo) < 0.5 && Math.abs(lampTarget - lampLevel) < 0.003) {
        lampAt.copy(lampTo);
        lampLevel = lampTarget;
      } else {
        moving = true;
      }
      uniforms.uLamp.value.set(lampAt.x, lampAt.y, lampLevel);
      return moving;
    };

    const draw = () => {
      if (!stopped && canvas.width > 1) renderer.render(scene, camera);
    };

    // Render on demand: rAF runs only while something eases, capped at 30fps.
    const frame = (now: number) => {
      raf = 0;
      if (stopped || document.hidden) return;
      if (now - drawn < 30) {
        raf = requestAnimationFrame(frame);
        return;
      }
      drawn = now;
      const moving = step(now);
      draw();
      if (moving) raf = requestAnimationFrame(frame);
    };
    const wake = () => {
      if (stopped || raf || document.hidden) return;
      if (reduced) {
        step(performance.now());
        draw();
        return;
      }
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const sync = () => {
      const target = thrown();
      if (target === throwTarget) return;
      throwTarget = target;
      wake();
    };
    if (go) {
      on(go, "pointerenter", () => {
        hovered = true;
        sync();
      });
      on(go, "pointerleave", () => {
        hovered = false;
        sync();
      });
      on(go, "focus", () => {
        focused = go.matches(focusSelector);
        sync();
      });
      on(go, "blur", () => {
        focused = false;
        sync();
      });
      on(window, "pageshow", () => {
        hovered = go.matches(":hover");
        focused = go.matches(focusSelector);
        sync();
      });
    }
    const observer = new MutationObserver(sync);
    observer.observe(sheet, { attributes: true, attributeFilter: ["data-thrown"] });
    cleanups.push(() => observer.disconnect());

    if (!reduced) {
      on(
        window,
        "pointermove",
        (event) => {
          ({ clientX: pointerX, clientY: pointerY } = event as PointerEvent);
          lampTarget = 1;
          wake();
        },
        { passive: true },
      );
      on(document, "pointerout", (event) => {
        if ((event as PointerEvent).relatedTarget) return;
        lampTarget = 0;
        wake();
      });
      on(
        window,
        "scroll",
        () => {
          sheetBox = sheet.getBoundingClientRect();
          if (lampTarget || lampLevel) wake();
        },
        { passive: true },
      );
    }

    on(document, "visibilitychange", () => {
      if (!document.hidden) return wake();
      cancelAnimationFrame(raf);
      raf = 0;
    });

    // The root is observed too: a viewport resize can move the sheet without resizing it.
    const resizeObserver = new ResizeObserver(() => {
      sheetBox = sheet.getBoundingClientRect();
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        try {
          if (fit()) wake();
        } catch {
          off();
        }
      }, 150);
    });
    resizeObserver.observe(sheet);
    resizeObserver.observe(root);
    cleanups.push(() => resizeObserver.disconnect());

    on(canvas, "webglcontextlost", (event) => {
      event.preventDefault();
      stopped = true;
      cancelAnimationFrame(raf);
      canvas.style.transition = `opacity 400ms ${SILK}`;
      canvas.style.opacity = "0";
      window.setTimeout(off, reduced ? 0 : 420);
    });

    fit();
    step(start);
    draw();
    if (shaderFailed) throw new Error("RICH shader failed to compile");

    // Fade in from the committed opacity 0 after the first frame.
    void getComputedStyle(canvas).opacity;
    if (!reduced) canvas.style.transition = `opacity 900ms ${SILK}`;
    canvas.style.opacity = "1";
    root.dataset.rich = "on";
    if (!reduced) wake();
  } catch {
    off();
  }
}
