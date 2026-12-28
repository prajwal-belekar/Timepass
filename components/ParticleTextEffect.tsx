"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import gsap from "gsap";

/* ------------------------------------------------------------------ */
/* Cinematic Particle Disintegration + Digital Text Projection.        */
/* Thousands of glowing points (sampled from real text rendered on an  */
/* offscreen canvas) form readable text, shimmer/glitch, then scatter  */
/* and disintegrate into darkness. Three.js + custom shaders render    */
/* the particles; GSAP sequences the phases. Looping showcase — type a */
/* phrase below and hit Replay to project any text.                    */
/* ------------------------------------------------------------------ */

const VERT = /* glsl */ `
attribute vec3 aTarget;
attribute vec4 aRandom;
attribute vec3 aColor;
uniform float uTime;
uniform float uProgress;
uniform float uDisintegrate;
uniform float uGlitch;
uniform float uGlobalAlpha;
uniform float uScale;
varying vec3 vColor;
varying float vAlpha;

float hash(float n) {
  return fract(sin(n) * 43758.5453123);
}

void main() {
  float delay = aRandom.x;
  float speed = aRandom.y;
  float psize = aRandom.z;
  float seed = aRandom.w;

  // Formation: each particle eases start -> target on its own clock (quintic smootherstep).
  float lp = clamp((uProgress * 1.15 - delay) / (0.5 * speed), 0.0, 1.0);
  lp = lp * lp * lp * (lp * (lp * 6.0 - 15.0) + 10.0);

  float d = uDisintegrate * uDisintegrate;

  vec3 pos = mix(position, aTarget, lp);

  // Organic drift/shimmer, large while scattered, tiny once formed.
  vec3 wobble = vec3(
    sin(uTime * 0.7 * speed + seed * 17.0),
    cos(uTime * 0.6 * speed + seed * 23.0),
    sin(uTime * 0.5 * speed + seed * 7.0)
  );
  pos += wobble * mix(0.35, 0.03, lp) * (0.4 + 0.6 * speed);

  // Disintegration: scatter outward from the text centre + drift up,
  // each particle on its own seed-driven direction and distance.
  vec3 rndir = vec3(
    hash(seed * 1.13) - 0.5,
    hash(seed * 2.29) - 0.5,
    hash(seed * 3.71) - 0.5
  );
  vec3 outward = normalize(vec3(aTarget.x, aTarget.y, 0.0) + vec3(0.001, 0.001, 0.0));
  vec3 sdir = normalize(mix(rndir, outward, 0.55) + vec3(0.0001));
  pos += sdir * d * (1.6 + hash(seed * 5.7) * 7.5);
  pos.y += d * (0.5 + hash(seed * 6.3) * 1.9);
  pos.x += d * sin(uTime * 2.0 + seed * 40.0) * 0.18;

  // Digital glitch: row-band slice offsets + per-particle spikes,
  // driven by uGlitch bursts from the GSAP timeline.
  float ft = floor(uTime * 18.0);
  float band = floor((aTarget.y + 12.0) * 5.0);
  float rowSpike = step(0.962, hash(band * 7.31 + ft * 13.7)) * uGlitch;
  pos.x += rowSpike * (hash(seed * 3.3 + floor(uTime * 24.0)) - 0.5) * 1.5;
  float slice = step(0.93, hash(floor(aTarget.y * 3.0) + ft * 3.7)) * uGlitch;
  pos.x += slice * 0.4 * step(0.5, hash(floor(aTarget.y * 3.0) * 11.1 + ft));

  // Flicker / shimmer.
  float flick = 0.78 + 0.22 * sin(uTime * (2.0 + speed * 3.0) + seed * 80.0);
  float sparkle = hash(floor(uTime * 9.0) * 3.1 + seed * 101.0);
  flick *= mix(1.0, 0.55, step(0.985, sparkle) * 0.7);

  float alpha = mix(0.05, 1.0, lp) * flick;
  alpha *= (1.0 - uDisintegrate * 0.92) * uGlobalAlpha;

  // Chromatic glitch tint: parts flare red/cyan during bursts.
  vec3 col = aColor * (0.8 + 0.35 * flick);
  float chrom = max(rowSpike, slice * 0.7);
  vec3 glitchCol = mix(col, vec3(1.0, 0.12, 0.28), chrom * 0.65);
  if (hash(seed * 9.7) < 0.3) {
    glitchCol = mix(glitchCol, vec3(0.1, 0.95, 1.0), chrom * 0.5);
  }
  vColor = glitchCol;
  vAlpha = alpha;

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  float size = psize * (0.75 + 0.45 * sin(uTime * 3.0 + seed * 90.0)) * (1.0 + uGlitch * 0.5);
  gl_PointSize = clamp(size * uScale / max(0.1, -mv.z), 1.0, 64.0);
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float dist = length(uv);
  float core = smoothstep(0.5, 0.05, dist);
  float glow = smoothstep(0.5, 0.0, dist);
  glow *= glow;
  vec3 col = vColor * (core * 1.5 + glow * 0.8);
  float a = (core * 0.95 + glow * 0.4) * vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
}
`;

const NOISE_BG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E")`;

interface Props {
  initialText?: string;
}

const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));


/** Canvas-2D twin of the WebGL effect, used automatically when WebGL is
 * unavailable/blocked (some in-app browsers & low-end devices): identical
 * sampled particles, phases and GSAP sequencing, drawn with glow sprites. */
function runCanvas2DFallback(
  host: HTMLElement,
  committedRef: { current: string },
  restartRef: { current: (() => void) | null },
  setPhase: (label: string) => void
): () => void {
  const canvas = document.createElement("canvas");
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  host.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return () => {};
  }
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  const hash1 = (n: number) => {
    const x = Math.sin(n) * 43758.5453;
    return x - Math.floor(x);
  };
  const makeSprite = (rgb: string) => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,0.95)");
    gr.addColorStop(0.25, `rgba(${rgb},0.9)`);
    gr.addColorStop(0.6, `rgba(${rgb},0.28)`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return c;
  };
  const sprites = [
    makeSprite("26,230,255"),
    makeSprite("13,242,204"),
    makeSprite("64,140,255"),
    makeSprite("255,41,61"),
  ];

  const state = { progress: 0, disintegrate: 0, glitch: 0, alpha: 1 };
  interface P2 {
    tx: number; ty: number; sx: number; sy: number;
    delay: number; speed: number; size: number; seed: number;
    bucket: number; dirx: number; diry: number; dist: number;
  }
  let particles: P2[] = [];
  let W = host.clientWidth || window.innerWidth;
  let H = host.clientHeight || window.innerHeight;
  let raf = 0;
  let timeline: gsap.core.Timeline | null = null;
  let resizeTimer: ReturnType<typeof setTimeout> | null = null;

  const resizeCanvas = () => {
    W = host.clientWidth || window.innerWidth;
    H = host.clientHeight || window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  };

  const buildParticles = (raw: string) => {
    particles = [];
    const text = raw.trim().toUpperCase() || "I LOVE YOU";
    const target = W < 640 ? 9000 : W < 1024 ? 13000 : 18000;
    const SW = 1200;
    const SH = Math.max(260, Math.min(2400, Math.round((1200 * H) / Math.max(1, W))));
    const cv = document.createElement("canvas");
    cv.width = SW;
    cv.height = SH;
    const c = cv.getContext("2d", { willReadFrequently: true });
    if (!c) return;
    c.fillStyle = "#ffffff";
    c.textAlign = "center";
    c.textBaseline = "middle";
    let fs = SH * 0.42;
    const setF = () => {
      c.font = `900 ${fs}px Arial, Helvetica, sans-serif`;
    };
    setF();
    while (c.measureText(text).width > SW * 0.88 && fs > 12) {
      fs *= 0.94;
      setF();
    }
    c.fillText(text, SW / 2, SH / 2);
    const data = c.getImageData(0, 0, SW, SH).data;
    const sample = (gap: number) => {
      const pts: [number, number][] = [];
      for (let y = gap / 2; y < SH; y += gap) {
        const row = Math.floor(y) * SW;
        for (let x = gap / 2; x < SW; x += gap) {
          if (data[(row + Math.floor(x)) * 4 + 3] > 128) pts.push([x, y]);
        }
      }
      return pts;
    };
    let pts = sample(4);
    const gap = clampN(Math.round(4 * Math.sqrt(Math.max(1, pts.length) / target)), 2, 9);
    if (pts.length) pts = sample(gap);
    if (pts.length > target * 1.7) pts = sample(gap + 2);
    const base = Math.min(W, H);
    particles = pts.map(([x, y]) => {
      const r = Math.random();
      const bucket = r < 0.028 ? 3 : r < 0.45 ? 0 : r < 0.8 ? 1 : 2;
      const ang = Math.random() * Math.PI * 2;
      return {
        tx: (x / SW) * W,
        ty: (y / SH) * H,
        sx: (Math.random() - 0.5) * W * 1.7,
        sy: (Math.random() - 0.5) * H * 1.7,
        delay: Math.random() * 0.45,
        speed: 0.75 + Math.random() * 0.5,
        size: (1.7 + Math.pow(Math.random(), 2) * 3.4) * (bucket === 3 ? 1.3 : 1),
        seed: Math.random() * 100,
        bucket,
        dirx: Math.cos(ang),
        diry: Math.sin(ang),
        dist: base * (0.3 + Math.random() * 0.9),
      };
    });
  };

  const draw = (nowMs: number) => {
    const t = nowMs / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";
    const dis = state.disintegrate;
    const d2 = dis * dis;
    for (const pt of particles) {
      let lp = clampN((state.progress * 1.15 - pt.delay) / (0.5 * pt.speed), 0, 1);
      lp = lp * lp * lp * (lp * (lp * 6 - 15) + 10);
      let x = pt.sx + (pt.tx - pt.sx) * lp;
      let y = pt.sy + (pt.ty - pt.sy) * lp;
      const wob = (1 - lp) * 16 + 1.2;
      x += Math.sin(t * 0.7 * pt.speed + pt.seed * 17) * wob;
      y += Math.cos(t * 0.6 * pt.speed + pt.seed * 23) * wob;
      x += pt.dirx * pt.dist * d2;
      y += pt.diry * pt.dist * d2 * 0.7 - d2 * (14 + (pt.seed % 40)) * (H / 800);
      let sprite = sprites[pt.bucket];
      if (state.glitch > 0.05) {
        const row = Math.floor(pt.ty / 16);
        if (hash1(pt.seed * 1.7 + row * 7.31 + Math.floor(t * 18) * 13.7) > 0.93) {
          x += (hash1(pt.seed * 3 + Math.floor(t * 24)) - 0.5) * 70 * state.glitch;
          sprite = hash1(pt.seed * 9.7) < 0.5 ? sprites[3] : sprites[0];
        }
      }
      const flick = 0.78 + 0.22 * Math.sin(t * (2 + pt.speed * 3) + pt.seed * 80);
      const alpha = (0.05 + 0.95 * lp) * flick * (1 - dis * 0.92) * state.alpha;
      if (alpha < 0.015) continue;
      const sz = pt.size * 3.2 * (0.75 + 0.25 * Math.sin(t * 3 + pt.seed * 90)) * (1 + state.glitch * 0.4);
      ctx.globalAlpha = clampN(alpha, 0, 1);
      ctx.drawImage(sprite, x - sz / 2, y - sz / 2, sz, sz);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  };

  const startTimeline = () => {
    if (timeline) timeline.kill();
    if (reduced) {
      state.progress = 1;
      state.disintegrate = 0;
      state.glitch = 0;
      state.alpha = 1;
      setPhase("Formed");
      draw(performance.now());
      return;
    }
    timeline = gsap.timeline({
      repeat: -1,
      onRepeat: () => {
        for (const pt of particles) {
          pt.sx = (Math.random() - 0.5) * W * 1.7;
          pt.sy = (Math.random() - 0.5) * H * 1.7;
        }
      },
    });
    const call = (label: string, at: number) => {
      timeline!.call(() => setPhase(label), [], at);
    };
    const burst = (at: number, peak = 1) => {
      timeline!
        .to(state, { glitch: peak, duration: 0.055, ease: "power2.out" }, at)
        .to(state, { glitch: 0, duration: 0.22, ease: "power2.out" }, at + 0.055);
    };
    timeline.set(state, { progress: 0, disintegrate: 0, glitch: 0, alpha: 1 }, 0);
    call("Almost invisible", 0);
    timeline.to({}, { duration: 0.9, ease: "none" }, 0);
    call("Particles converging", 0.9);
    timeline.to(state, { progress: 1, duration: 3.6, ease: "power3.inOut" }, 0.9);
    burst(1.7); burst(2.9, 0.8); burst(4.0);
    call("Stable \u2014 readable", 4.5);
    timeline.to({}, { duration: 2.2, ease: "none" }, 4.5);
    burst(5.4, 0.55);
    call("Disintegrating", 6.7);
    timeline.to(state, { disintegrate: 1, duration: 3.2, ease: "power2.inOut" }, 6.7);
    burst(7.5, 0.9); burst(8.7, 0.7);
    timeline.to(state, { alpha: 0, duration: 1.1, ease: "power2.out" }, 9.9);
    call("Fade to darkness", 9.9);
    timeline.to({}, { duration: 0.7, ease: "none" }, 11.0);
  };

  const rebuild = () => {
    resizeCanvas();
    buildParticles(committedRef.current);
    startTimeline();
    if (reduced) draw(performance.now());
  };
  restartRef.current = rebuild;

  resizeCanvas();
  buildParticles(committedRef.current);
  startTimeline();
  const loop = (now: number) => {
    draw(now);
    if (!reduced) raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  const ro = new ResizeObserver(() => {
    resizeCanvas();
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(rebuild, 280);
  });
  ro.observe(host);

  return () => {
    cancelAnimationFrame(raf);
    if (timeline) timeline.kill();
    if (resizeTimer) clearTimeout(resizeTimer);
    ro.disconnect();
    restartRef.current = null;
    canvas.remove();
  };
}

export default function ParticleTextEffect({ initialText = "I LOVE YOU" }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const committedRef = useRef(initialText);
  const restartRef = useRef<(() => void) | null>(null);
  const [draft, setDraft] = useState(initialText);
  const [phase, setPhase] = useState("Almost invisible");

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // No WebGL (blocked in some in-app browsers / old devices)? Use the
    // Canvas-2D twin so the effect is always visible.
    const webglOk = (() => {
      try {
        const probe = document.createElement("canvas");
        return !!(probe.getContext("webgl2") || probe.getContext("webgl"));
      } catch {
        return false;
      }
    })();
    if (!webglOk) {
      return runCanvas2DFallback(host, committedRef, restartRef, setPhase);
    }

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
    camera.position.set(0, 0, 14);

    const material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uDisintegrate: { value: 0 },
        uGlitch: { value: 0 },
        uGlobalAlpha: { value: 1 },
        uScale: { value: 600 },
      },
    });

    const mouse = { x: 0, y: 0 };
    const onPointerMove = (e: PointerEvent) => {
      mouse.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      mouse.y = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    let vis = { w: 22, h: 13 };

    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const halfFovTan = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
      const vh = 2 * halfFovTan * camera.position.z;
      vis = { w: vh * camera.aspect, h: vh };
      material.uniforms.uScale.value = (renderer.domElement.height * 0.5) / halfFovTan;
    };

    /* ---- text -> particle positions (offscreen canvas sampling) ------ */
    const buildGeometry = (rawText: string) => {
      const text = rawText.trim().toUpperCase() || "I LOVE YOU";
      const pxW = host.clientWidth || window.innerWidth;
      const targetCount = pxW < 640 ? 13000 : pxW < 1024 ? 21000 : 30000;

      const SW = 1600;
      const SH = Math.max(280, Math.min(3600, Math.round((1600 * vis.h) / Math.max(1, vis.w))));
      const cv = document.createElement("canvas");
      cv.width = SW;
      cv.height = SH;
      const ctx = cv.getContext("2d", { willReadFrequently: true })!;
      ctx.clearRect(0, 0, SW, SH);
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      let fontSize = SH * 0.42;
      const setFont = () => {
        ctx.font = `900 ${fontSize}px Arial, Helvetica, sans-serif`;
      };
      setFont();
      while (ctx.measureText(text).width > SW * 0.88 && fontSize > 12) {
        fontSize *= 0.94;
        setFont();
      }
      ctx.fillText(text, SW / 2, SH / 2);

      const data = ctx.getImageData(0, 0, SW, SH).data;
      const sample = (gap: number) => {
        const xs: number[] = [];
        const ys: number[] = [];
        for (let y = gap / 2; y < SH; y += gap) {
          const row = Math.floor(y) * SW;
          for (let x = gap / 2; x < SW; x += gap) {
            if (data[(row + Math.floor(x)) * 4 + 3] > 128) {
              xs.push(x);
              ys.push(y);
            }
          }
        }
        return { xs, ys };
      };

      let pts = sample(4);
      let gap = clampN(Math.round(4 * Math.sqrt(Math.max(1, pts.xs.length) / targetCount)), 2, 9);
      if (pts.xs.length > 0) pts = sample(gap);
      if (pts.xs.length > targetCount * 1.7) {
        gap += 2;
        pts = sample(gap);
      }

      const count = pts.xs.length;
      const starts = new Float32Array(count * 3);
      const targets = new Float32Array(count * 3);
      const colours = new Float32Array(count * 3);
      const randoms = new Float32Array(count * 4);

      for (let i = 0; i < count; i++) {
        const wx = (pts.xs[i] / SW - 0.5) * vis.w;
        const wy = -(pts.ys[i] / SH - 0.5) * vis.h;
        targets[i * 3] = wx;
        targets[i * 3 + 1] = wy;
        targets[i * 3 + 2] = (Math.random() - 0.5) * 1.4;

        starts[i * 3] = (Math.random() - 0.5) * vis.w * 1.7;
        starts[i * 3 + 1] = (Math.random() - 0.5) * vis.h * 1.7;
        starts[i * 3 + 2] = -7 + Math.random() * 9;

        const r = Math.random();
        let cr = 0.1, cg = 0.9, cb = 1.0;
        let size = 0.028 + Math.pow(Math.random(), 2) * 0.05;
        if (r < 0.028) {
          cr = 1.0; cg = 0.16; cb = 0.24; size *= 1.3;
        } else if (r < 0.45) {
          cr = 0.1; cg = 0.9; cb = 1.0;
        } else if (r < 0.8) {
          cr = 0.05; cg = 0.95; cb = 0.8;
        } else {
          cr = 0.25; cg = 0.55; cb = 1.0;
        }
        const jitter = 0.75 + Math.random() * 0.4;
        colours[i * 3] = cr * jitter;
        colours[i * 3 + 1] = cg * jitter;
        colours[i * 3 + 2] = cb * jitter;

        randoms[i * 4] = Math.random() * 0.45;
        randoms[i * 4 + 1] = 0.75 + Math.random() * 0.5;
        randoms[i * 4 + 2] = size;
        randoms[i * 4 + 3] = Math.random() * 100;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(starts, 3));
      geo.setAttribute("aTarget", new THREE.BufferAttribute(targets, 3));
      geo.setAttribute("aColor", new THREE.BufferAttribute(colours, 3));
      geo.setAttribute("aRandom", new THREE.BufferAttribute(randoms, 4));
      return geo;
    };

    /* ---- ambient dust for depth --------------------------------------- */
    const makeDust = () => {
      const spriteCv = document.createElement("canvas");
      spriteCv.width = spriteCv.height = 64;
      const sctx = spriteCv.getContext("2d")!;
      const grad = sctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, "rgba(255,255,255,1)");
      grad.addColorStop(0.4, "rgba(255,255,255,0.4)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(spriteCv);

      const n = 450;
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        pos[i * 3] = (Math.random() - 0.5) * vis.w * 1.6;
        pos[i * 3 + 1] = (Math.random() - 0.5) * vis.h * 1.6;
        pos[i * 3 + 2] = -9 + Math.random() * 12;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        size: 0.06,
        map: tex,
        color: 0x2e7f8f,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      return pts;
    };
    const dust = makeDust();
    scene.add(dust);

    let points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
    let timeline: gsap.core.Timeline | null = null;

    const randomizeStarts = () => {
      const geo = points?.geometry;
      if (!geo) return;
      const arr = geo.getAttribute("position") as THREE.BufferAttribute;
      const a = arr.array as Float32Array;
      for (let i = 0; i < a.length; i += 3) {
        a[i] = (Math.random() - 0.5) * vis.w * 1.7;
        a[i + 1] = (Math.random() - 0.5) * vis.h * 1.7;
        a[i + 2] = -7 + Math.random() * 9;
      }
      arr.needsUpdate = true;
    };

    const startTimeline = () => {
      const u = material.uniforms;
      if (reduced) {
        u.uProgress.value = 1;
        u.uDisintegrate.value = 0;
        u.uGlitch.value = 0;
        u.uGlobalAlpha.value = 1;
        setPhase("Formed");
        return;
      }
      if (timeline) timeline.kill();
      timeline = gsap.timeline({
        repeat: -1,
        onRepeat: () => randomizeStarts(),
      });
      const call = (label: string, at: number) => {
        timeline!.call(() => setPhase(label), [], at);
      };
      const burst = (at: number, peak = 1) => {
        timeline!
          .to(u.uGlitch, { value: peak, duration: 0.055, ease: "power2.out" }, at)
          .to(u.uGlitch, { value: 0, duration: 0.22, ease: "power2.out" }, at + 0.055);
      };

      timeline
        .set(u.uProgress, { value: 0 }, 0)
        .set(u.uDisintegrate, { value: 0 }, 0)
        .set(u.uGlitch, { value: 0 }, 0)
        .set(u.uGlobalAlpha, { value: 1 }, 0);

      call("Almost invisible", 0);
      timeline.to({}, { duration: 0.9, ease: "none" }, 0);

      call("Particles converging", 0.9);
      timeline.to(u.uProgress, { value: 1, duration: 3.6, ease: "power3.inOut" }, 0.9);
      burst(1.7); burst(2.9, 0.8); burst(4.0);

      call("Stable — readable", 4.5);
      timeline.to({}, { duration: 2.2, ease: "none" }, 4.5);
      burst(5.4, 0.55);

      call("Disintegrating", 6.7);
      timeline.to(u.uDisintegrate, { value: 1, duration: 3.2, ease: "power2.inOut" }, 6.7);
      burst(7.5, 0.9); burst(8.7, 0.7);

      timeline.to(u.uGlobalAlpha, { value: 0, duration: 1.1, ease: "power2.out" }, 9.9);
      call("Fade to darkness", 9.9);
      timeline.to({}, { duration: 0.7, ease: "none" }, 11.0);
    };

    const rebuild = () => {
      const geo = buildGeometry(committedRef.current);
      if (points) {
        points.geometry.dispose();
        points.geometry = geo;
      } else {
        points = new THREE.Points(geo, material);
        points.frustumCulled = false;
        scene.add(points);
      }
      startTimeline();
    };
    restartRef.current = rebuild;

    resize();
    rebuild();

    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    let firstResize = true;
    const ro = new ResizeObserver(() => {
      resize();
      if (firstResize) {
        firstResize = false;
        return;
      }
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => rebuild(), 280);
    });
    ro.observe(host);

    const clock = new THREE.Clock();
    let elapsed = 0;
    renderer.setAnimationLoop(() => {
      const dt = Math.min(clock.getDelta(), 0.05);
      elapsed += dt;
      material.uniforms.uTime.value = elapsed;
      if (!reduced) {
        // Frame-rate-independent exponential smoothing for camera parallax.
        const damp = 1 - Math.exp(-dt * 3.2);
        camera.position.x += (mouse.x * 0.9 - camera.position.x) * damp;
        camera.position.y += (-mouse.y * 0.55 - camera.position.y) * damp;
        camera.position.z = 14 + Math.sin(elapsed * 0.12) * 0.35;
      }
      dust.rotation.z = elapsed * 0.008;
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
    });

    return () => {
      restartRef.current = null;
      if (timeline) timeline.kill();
      if (resizeTimer) clearTimeout(resizeTimer);
      ro.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      renderer.setAnimationLoop(null);
      points?.geometry.dispose();
      dust.geometry.dispose();
      (dust.material as THREE.Material).dispose();
      material.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === host) {
        host.removeChild(renderer.domElement);
      }
    };
    // Initialise once; text changes go through restartRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const replay = (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    committedRef.current = text;
    setPhase("Almost invisible");
    restartRef.current?.();
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-black"
      style={{
        background:
          "radial-gradient(ellipse at 50% 45%, #07222e 0%, #020a12 48%, #000000 100%)",
      }}
    >
      <div ref={hostRef} className="absolute inset-0 cursor-crosshair [&>canvas]:block [&>canvas]:h-full [&>canvas]:w-full" />

      {/* subtle film grain + scanlines + vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.05] mix-blend-overlay"
        style={{ backgroundImage: NOISE_BG }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            "repeating-linear-gradient(0deg, rgba(255,255,255,0.018) 0px, rgba(255,255,255,0.018) 1px, transparent 1px, transparent 3px)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ boxShadow: "inset 0 0 190px 40px rgba(0,0,0,0.92)" }}
      />

      <a
        href="/"
        className="absolute left-4 top-4 z-20 rounded-full border border-cyan-200/25 bg-black/50 px-3.5 py-1.5 text-xs font-bold tracking-wide text-cyan-100/90 backdrop-blur transition hover:bg-cyan-400/15 hover:text-white sm:left-6 sm:top-5"
      >
        ← Studio
      </a>

      <div
        className="absolute bottom-[4.6rem] left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.3em] text-cyan-200/70 sm:bottom-5 sm:left-6 sm:translate-x-0"
        aria-live="polite"
      >
        <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-300" />
        {phase}
      </div>

      <form
        className="absolute inset-x-0 bottom-4 z-20 flex items-center justify-center gap-2 px-4 sm:bottom-5"
        onSubmit={(e) => {
          e.preventDefault();
          replay(draft);
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={30}
          aria-label="Text to project as particles"
          placeholder="Type a phrase…"
          className="w-[min(320px,54vw)] rounded-full border border-cyan-200/25 bg-black/60 px-4 py-2 text-center text-sm font-semibold tracking-widest text-cyan-50 outline-none backdrop-blur transition placeholder:text-cyan-100/35 focus:border-cyan-200/70"
        />
        <button
          type="submit"
          className="rounded-full border border-cyan-200/40 bg-cyan-400/10 px-4 py-2 text-sm font-bold text-cyan-50 backdrop-blur transition hover:bg-cyan-400/25 active:scale-95"
        >
          Replay
        </button>
      </form>

      <p className="pointer-events-none absolute bottom-5 right-6 z-20 hidden font-mono text-[11px] uppercase tracking-[0.25em] text-cyan-100/35 md:block">
        Move pointer for parallax
      </p>
    </div>
  );
}
