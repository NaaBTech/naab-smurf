import { useEffect, useRef, useState } from 'react';
import { DOTA_LOGO_PATH, sampleLogoParticles } from './dotaLogo';
import { EMBER_TONES, EmberField, type EmberQuality } from './emberField';

type Tier = 'desktop' | 'tablet' | 'mobile' | 'reduced';

interface Environment {
  tier: Tier;
  quality: EmberQuality;
  logoCount: number;
  dustCount: number;
  edgeCount: number;
  fillCount: number;
  logoSize: number;
  total: number;
  animate: boolean;
  interactive: boolean;
  reduced: boolean;
  trails: boolean;
}

const CENTER_X = 500;
const CENTER_Y = 486;
const SPRITE_SIZE = 64;
const TAU = Math.PI * 2;

const MOBILE_COUNTS: Record<EmberQuality, { logo: number; edge: number; fill: number; dust: number }> = {
  // The tile needs a dense fill to read as a solid flame mass; phones get the
  // same silhouette with fewer texture embers rather than a hollow outline.
  high: { logo: 600, edge: 220, fill: 380, dust: 26 },
  mid: { logo: 500, edge: 190, fill: 310, dust: 20 },
  low: { logo: 420, edge: 160, fill: 260, dust: 14 },
};

const COUNTS = {
  desktop: { logo: 1000, edge: 320, fill: 680, dust: 90 },
  tablet: { logo: 780, edge: 265, fill: 515, dust: 48 },
  reduced: { logo: 1000, edge: 320, fill: 680, dust: 0 },
};

function readMotionPreference() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function readWidthPreference() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return { mobile: false, tablet: false };
  }
  return {
    mobile: window.matchMedia('(max-width: 760px)').matches,
    tablet: window.matchMedia('(max-width: 1100px)').matches,
  };
}

function readQuality(): EmberQuality {
  if (typeof navigator === 'undefined') return 'mid';
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency;
  if (typeof memory === 'number' && memory <= 3) return 'low';
  if (typeof cores === 'number' && cores <= 3) return 'low';
  if (typeof memory === 'number' && memory <= 5) return 'mid';
  if (typeof cores === 'number' && cores <= 6) return 'mid';
  return 'high';
}

function getEnvironment(): Environment {
  const reduced = readMotionPreference();
  const { mobile, tablet } = readWidthPreference();
  const tier: Tier = reduced ? 'reduced' : mobile ? 'mobile' : tablet ? 'tablet' : 'desktop';
  const quality = readQuality();
  const counts = tier === 'mobile' ? MOBILE_COUNTS[quality] : COUNTS[tier];
  return {
    tier,
    quality,
    logoCount: counts.logo,
    dustCount: counts.dust,
    edgeCount: counts.edge,
    fillCount: counts.fill,
    // A slightly larger emblem than the SVG version: the canvas field reads
    // further because the embers carry their own glow.
    logoSize: tier === 'mobile' ? 500 : 420,
    total: counts.logo + counts.dust,
    animate: !reduced,
    interactive: !reduced && !mobile,
    reduced,
    trails: !reduced && tier !== 'mobile',
  };
}

/** Pre-rendered soft glow. One texture per tone, drawn per ember: far cheaper
 *  than a per-particle shadowBlur or SVG filter. */
function createGlowSprite(tone: string): HTMLCanvasElement | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = SPRITE_SIZE;
    canvas.height = SPRITE_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const half = SPRITE_SIZE / 2;
    const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, `rgba(${tone}, 0.95)`);
    gradient.addColorStop(0.26, `rgba(${tone}, 0.4)`);
    gradient.addColorStop(0.6, `rgba(${tone}, 0.1)`);
    gradient.addColorStop(1, `rgba(${tone}, 0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
    return canvas;
  } catch {
    return null;
  }
}

export function HeroScene() {
  const sceneRef = useRef<HTMLDivElement>(null);
  const frameSvgRef = useRef<SVGSVGElement>(null);
  const logoPathRef = useRef<SVGPathElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const shockARef = useRef<SVGCircleElement>(null);
  const shockBRef = useRef<SVGCircleElement>(null);
  const [env, setEnv] = useState(getEnvironment);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mobile = window.matchMedia('(max-width: 760px)');
    const tablet = window.matchMedia('(max-width: 1100px)');
    const update = () =>
      setEnv((previous) => {
        const next = getEnvironment();
        return previous.tier === next.tier &&
          previous.animate === next.animate &&
          previous.interactive === next.interactive &&
          previous.quality === next.quality
          ? previous
          : next;
      });
    reduced.addEventListener('change', update);
    mobile.addEventListener('change', update);
    tablet.addEventListener('change', update);
    window.addEventListener('resize', update);
    return () => {
      reduced.removeEventListener('change', update);
      mobile.removeEventListener('change', update);
      tablet.removeEventListener('change', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    const svg = frameSvgRef.current;
    const canvas = canvasRef.current;
    if (!scene || !svg || !canvas) return;

    scene.style.setProperty('--scene-px-2', '0px');
    scene.style.setProperty('--scene-py-2', '0px');
    scene.style.setProperty('--cursor-o', '0');
    scene.dataset.energy = 'idle';
    scene.dataset.quality = env.quality;

    const points = sampleLogoParticles(logoPathRef.current, svg, {
      size: env.logoSize,
      centerX: CENTER_X,
      centerY: CENTER_Y,
      edgeCount: env.edgeCount,
      fillCount: env.fillCount,
    }).map((point) => ({ ...point }));

    const field = new EmberField({
      points,
      dustCount: env.dustCount,
      quality: env.quality,
    });
    const sprites = EMBER_TONES.map((tone) => createGlowSprite(tone));
    // Precomputed per-tone paint strings: the draw loop runs per ember per
    // frame, so rebuilding `rgb(...)` / trail styles there is pure GC churn.
    // Trail alpha is bucketed to 1/20 steps so the cache stays tiny.
    const coreFills = EMBER_TONES.map((tone) => `rgb(${tone})`);
    const trailStyles = EMBER_TONES.map((tone) =>
      Array.from({ length: 21 }, (_, step) => `rgba(${tone}, ${((step / 20) * 0.36).toFixed(3)})`),
    );

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    // No 2d context (blocked canvas): bail to the static frame instead of
    // running the animation loop and pointer handlers for nothing.
    const animate = env.animate && ctx !== null;
    let dpr = 1;
    let culled = false;

    const resize = () => {
      if (typeof window === 'undefined') return;
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width || 1000));
      const height = Math.max(1, Math.round(rect.height || width));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    };
    resize();

    const draw = () => {
      if (!ctx || !canvas.width || !canvas.height) return;
      // Match the SVG frame's xMidYMid-meet letterboxing: uniform scale from
      // the smaller backing dimension, centered. (The scene box is square via
      // aspect-ratio + min-height on tall columns, where this reduces to the
      // plain width scale.)
      const scale = Math.min(canvas.width, canvas.height) / 1000;
      const offsetX = (canvas.width - 1000 * scale) / 2;
      const offsetY = (canvas.height - 1000 * scale) / 2;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
      // Additive blending is what turns overlapping embers into heat instead
      // of stacked flat circles.
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';

      const time = field.time;
      for (const ember of field.embers) {
        if (!ember.active) continue;
        // Each ember carries its own flicker so the field shimmers unevenly
        // instead of pulsing as one solid sheet.
        const alpha = Math.max(
          0,
          Math.min(
            0.92,
            ember.alpha * (0.66 + 0.34 * Math.sin(time * 0.0036 * ember.flicker + ember.phase)),
          ),
        );
        if (alpha < 0.02) continue;

        if (env.trails) {
          const speed = Math.hypot(ember.vx, ember.vy);
          if (speed > 0.16) {
            // Velocity-scaled streak: this is the spark trail, not a second dot.
            ctx.strokeStyle = trailStyles[ember.tone][Math.round(alpha * 20)];
            ctx.lineWidth = Math.max(0.6, ember.size * 0.52);
            ctx.beginPath();
            ctx.moveTo(ember.x, ember.y);
            ctx.lineTo(ember.x - ember.vx * 3.6, ember.y - ember.vy * 3.6);
            ctx.stroke();
          }
        }

        // Tight bloom: enough to fuse neighbouring embers into heat, small
        // enough that the lane cutouts keep their width.
        const sprite = sprites[ember.tone];
        if (sprite && ember.z > 0.3) {
          const glow = ember.size * (ember.kind === 'dust' ? 5.0 : 4.8);
          ctx.globalAlpha =
            alpha * (ember.kind === 'dust' ? 0.26 : ember.kind === 'edge' ? 0.32 : 0.24);
          ctx.drawImage(sprite, ember.x - glow / 2, ember.y - glow / 2, glow, glow);
        }

        ctx.globalAlpha = alpha * 0.85;
        ctx.fillStyle = coreFills[ember.tone];
        ctx.beginPath();
        if (ember.shard) {
          ctx.ellipse(ember.x, ember.y, ember.size * 1.45, ember.size * 0.44, ember.angle, 0, TAU);
        } else {
          ctx.ellipse(ember.x, ember.y, ember.size * 0.62, ember.size * 0.62, 0, 0, TAU);
        }
        ctx.fill();
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    };

    const shockA = shockARef.current;
    const shockB = shockBRef.current;
    const updateShock = () => {
      if (!shockA || !shockB) return;
      if (!field.bursting) {
        shockA.setAttribute('opacity', '0');
        shockB.setAttribute('opacity', '0');
        return;
      }
      const center = field.burstCenter;
      const age = field.burstAge;
      const front = Math.min(1, age / 780);
      shockA.setAttribute('cx', center.x.toFixed(1));
      shockA.setAttribute('cy', center.y.toFixed(1));
      shockA.setAttribute('r', (14 + 336 * Math.pow(front, 0.72)).toFixed(1));
      shockA.setAttribute('opacity', ((1 - front) * 0.72).toFixed(3));

      const back = Math.min(1, Math.max(0, (age - 150) / 940));
      shockB.setAttribute('cx', center.x.toFixed(1));
      shockB.setAttribute('cy', center.y.toFixed(1));
      shockB.setAttribute('r', (10 + 292 * Math.pow(back, 0.8)).toFixed(1));
      shockB.setAttribute('opacity', ((1 - back) * 0.4).toFixed(3));
    };

    let raf = 0;
    let running = true;
    let inView = true;
    let last = 0;
    let pointerWasActive = false;
    let frames = 0;
    let slowFrames = 0;
    let windowFrames = 0;
    let windowSlowFrames = 0;

    const publishParallax = () => {
      const pointerActive = field.pointer.active;
      if (!pointerActive && !pointerWasActive) return;
      const parallaxX = pointerActive ? ((field.pointer.x - CENTER_X) / 500) * 26 : 0;
      const parallaxY = pointerActive ? ((field.pointer.y - CENTER_Y) / 500) * 26 : 0;
      scene.style.setProperty('--scene-px-2', `${(parallaxX * -0.8).toFixed(2)}px`);
      scene.style.setProperty('--scene-py-2', `${(parallaxY * -0.8).toFixed(2)}px`);
      // Cursor glow is positioned in % of the full scene box; map the field
      // point through the same meet transform draw() uses.
      const boxW = canvas.clientWidth || 1000;
      const boxH = canvas.clientHeight || 1000;
      const boxScale = Math.min(boxW, boxH) / 1000;
      const cursorXPct = (((boxW - 1000 * boxScale) / 2 + field.pointer.x * boxScale) / boxW) * 100;
      const cursorYPct = (((boxH - 1000 * boxScale) / 2 + field.pointer.y * boxScale) / boxH) * 100;
      scene.style.setProperty('--cursor-x', `${cursorXPct.toFixed(2)}%`);
      scene.style.setProperty('--cursor-y', `${cursorYPct.toFixed(2)}%`);
      scene.style.setProperty('--cursor-o', pointerActive ? '1' : '0');
      pointerWasActive = pointerActive;
    };

    const frame = (now = 16) => {
      if (!running) return;
      const elapsed = last === 0 ? 16.67 : now - last;
      last = now;
      field.step(Math.min(64, Math.max(8, elapsed)));
      draw();
      publishParallax();
      updateShock();
      if (scene.dataset.energy !== field.current) scene.dataset.energy = field.current;

      if (animate && !culled) {
        frames += 1;
        windowFrames += 1;
        if (elapsed > 26) {
          slowFrames += 1;
          windowSlowFrames += 1;
        }
        // Sustained sub-40fps: keep the emblem, drop the expensive extras.
        // Checked over the first 120 frames and then over rolling 600-frame
        // windows, so a device that throttles later (thermals, background
        // load) still sheds the dust instead of only ever checking startup.
        const startupCull = frames === 120 && slowFrames > 62;
        const windowCull = windowFrames >= 600 && windowSlowFrames > 300;
        if (startupCull || windowCull) {
          culled = true;
          field.cullDust();
          scene.dataset.quality = 'reduced';
        }
        if (windowFrames >= 600) {
          windowFrames = 0;
          windowSlowFrames = 0;
        }
      }
      raf = window.requestAnimationFrame(frame);
    };

    // Client coords → field coords through the meet transform (uniform scale,
    // centered), matching both the SVG frame and draw().
    const toFieldPoint = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const width = rect.width || 1000;
      const height = rect.height || 1000;
      const scale = Math.min(width, height) / 1000;
      const offsetX = (width - 1000 * scale) / 2;
      const offsetY = (height - 1000 * scale) / 2;
      return {
        x: Math.max(0, Math.min(1000, (clientX - rect.left - offsetX) / scale)),
        y: Math.max(0, Math.min(1000, (clientY - rect.top - offsetY) / scale)),
      };
    };

    let activePointerId: number | null = null;
    const setPointer = (event: PointerEvent) => {
      if (event.isPrimary) activePointerId = event.pointerId;
      const { x, y } = toFieldPoint(event.clientX, event.clientY);
      field.setPointer(x, y, true);
    };

    const clearPointer = () => field.setPointer(CENTER_X, CENTER_Y, false);
    // Track the pointer that owns the hover: a second (touch) pointer
    // ending must not clear an active mouse/pen hover, and mouse/pen hover
    // survives pointerup (only touch has no hover to return to).
    const clearPointerOnUp = (event: PointerEvent) => {
      if (activePointerId !== null && event.pointerId !== activePointerId) return;
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') clearPointer();
      if (event.pointerId === activePointerId) activePointerId = null;
    };
    const clearPointerOnCancel = (event: PointerEvent) => {
      if (activePointerId !== null && event.pointerId !== activePointerId) return;
      clearPointer();
      activePointerId = null;
    };

    // `burst()` owns the cooldown, so a rapid second click is simply ignored.
    const onPointerDown = (event: PointerEvent) => {
      // Primary button only: right/middle clicks (and secondary touches)
      // must not scatter the embers.
      if (event.isPrimary === false || event.button !== 0) return;
      activePointerId = event.pointerId;
      const { x, y } = toFieldPoint(event.clientX, event.clientY);
      field.setPointer(x, y, true);
      if (field.burst(x, y, event.timeStamp)) {
        // Paint the burst state immediately; the CSS flash keys off it.
        scene.dataset.energy = 'burst';
      }
    };

    if (animate) {
      if (env.interactive) {
        scene.addEventListener('pointermove', setPointer, { passive: true });
        scene.addEventListener('pointerleave', clearPointer, { passive: true });
        scene.addEventListener('pointerdown', onPointerDown, { passive: true });
        // A touch press released, or any press cancelled, outside the scene
        // must not leave the reticle and turbulence stuck on; mouse/pen
        // hover stays active until pointerleave.
        scene.addEventListener('pointerup', clearPointerOnUp, { passive: true });
        scene.addEventListener('pointercancel', clearPointerOnCancel, { passive: true });
      }
      raf = window.requestAnimationFrame(frame);
    } else {
      field.settle();
      draw();
      updateShock();
    }

    // The observer catches layout changes, but not a DPR change with identical
    // CSS size (dragging the window to a different display). Re-read the
    // backing store on a window resize so the field is never left blurry, and
    // repaint immediately when the loop is paused.
    const onWindowResize = () => {
      resize();
      if (!animate) draw();
    };
    window.addEventListener('resize', onWindowResize);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(() => {
        resize();
        if (!animate) draw();
      });
      observer.observe(canvas);
    }

    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        window.cancelAnimationFrame(raf);
      } else if (animate && inView && !running) {
        running = true;
        last = 0;
        raf = window.requestAnimationFrame(frame);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onReduceChange = () => {
      if (reduceQuery.matches) {
        running = false;
        window.cancelAnimationFrame(raf);
      }
    };
    reduceQuery.addEventListener('change', onReduceChange);

    // Off-screen scenes do not step or draw (the homepage is long, and a
    // modal backdrop still leaves the canvas animating behind the blur).
    // The same signal pauses the purely CSS animations (heat blur, rotating
    // rings, pulsing tethers/nodes) via the data-inview attribute.
    scene.dataset.inview = 'true';
    let viewObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver === 'function') {
      viewObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          inView = entry.isIntersecting;
          scene.dataset.inview = String(inView);
          if (!inView) {
            running = false;
            window.cancelAnimationFrame(raf);
          } else if (animate && !document.hidden && !reduceQuery.matches && !running) {
            running = true;
            last = 0;
            raf = window.requestAnimationFrame(frame);
          }
        },
        { threshold: 0.02 },
      );
      viewObserver.observe(scene);
    }

    return () => {
      running = false;
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', onWindowResize);
      observer?.disconnect();
      scene.removeEventListener('pointermove', setPointer);
      scene.removeEventListener('pointerleave', clearPointer);
      scene.removeEventListener('pointerdown', onPointerDown);
      scene.removeEventListener('pointerup', clearPointerOnUp);
      scene.removeEventListener('pointercancel', clearPointerOnCancel);
      document.removeEventListener('visibilitychange', onVisibility);
      reduceQuery.removeEventListener('change', onReduceChange);
      viewObserver?.disconnect();
    };
  }, [env]);

  return (
    <div
      ref={sceneRef}
      className={`hero-scene${env.interactive ? ' is-interactive' : ''}${
        env.animate ? '' : ' is-static'
      }`}
      data-logo="particles"
      data-field="canvas"
      data-energy="idle"
      data-quality={env.quality}
      data-particles={env.total}
      data-logo-particles={env.logoCount}
    >
      <div className="hero-scene__aura" aria-hidden="true" />
      <div className="hero-scene__heat" aria-hidden="true" />
      <span className="hero-scene__cursor-glow" aria-hidden="true" />

      <svg
        ref={frameSvgRef}
        className="hero-scene__frame"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <path ref={logoPathRef} d={DOTA_LOGO_PATH} fillRule="nonzero" />
          <radialGradient id="scene-core" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#8c1d2b" stopOpacity="0.3" />
            <stop offset="0.55" stopColor="#4a111b" stopOpacity="0.1" />
            <stop offset="1" stopColor="#08090c" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="scene-arc" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#e8b46a" stopOpacity="0.62" />
            <stop offset="0.5" stopColor="#e23c4f" stopOpacity="0.16" />
            <stop offset="1" stopColor="#9aa6b8" stopOpacity="0.44" />
          </linearGradient>
          <radialGradient id="scene-node" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#ffe6c0" />
            <stop offset="0.45" stopColor="#e5b574" />
            <stop offset="1" stopColor="#7d3a24" stopOpacity="0.2" />
          </radialGradient>
        </defs>

        <g className="scene-layers">
          <circle cx="500" cy="486" r="390" fill="url(#scene-core)" />
          <g className="scene-rings">
            <circle cx="500" cy="486" r="212" />
            <circle cx="500" cy="486" r="292" strokeDasharray="1 14" />
            <circle cx="500" cy="486" r="374" strokeDasharray="44 26 4 26" />
            <path d="M500 100v24M500 848v24M114 486h24M862 486h24" />
            <path d="M500 194a292 292 0 0 1 206 86" stroke="url(#scene-arc)" />
            <path d="M294 714a292 292 0 0 1-38-104" stroke="url(#scene-arc)" />
            <path d="M500 112a374 374 0 0 1 264 110" stroke="url(#scene-arc)" strokeOpacity="0.5" />
          </g>

          <g className="scene-tethers" aria-hidden="true">
            {Array.from({ length: 12 }, (_, index) => {
              const angle = (index / 12) * Math.PI * 2 - Math.PI / 2;
              return (
                <line
                  key={index}
                  x1={500 + Math.cos(angle) * 218}
                  y1={486 + Math.sin(angle) * 218}
                  x2={500 + Math.cos(angle) * 292}
                  y2={486 + Math.sin(angle) * 292}
                />
              );
            })}
          </g>

          <g className="scene-nodes">
            {Array.from({ length: 12 }, (_, index) => {
              const angle = (index / 12) * Math.PI * 2 - Math.PI / 2;
              const x = 500 + Math.cos(angle) * 292;
              const y = 486 + Math.sin(angle) * 292;
              return (
                <g key={index}>
                  <circle cx={x} cy={y} r="6" fill="url(#scene-node)" opacity="0.7" />
                  <circle cx={x} cy={y} r="13" fill="none" stroke="rgba(229,181,116,.2)" strokeWidth="0.7" />
                </g>
              );
            })}
          </g>

          <g className="scene-reticle" aria-hidden="true">
            <circle cx="500" cy="486" r="244" />
            <path d="M500 242v22M500 708v22M256 486h22M722 486h22" />
          </g>

          <g className="scene-shockwaves" aria-hidden="true">
            <circle ref={shockARef} className="scene-shockwave" r="0" opacity="0" />
            <circle ref={shockBRef} className="scene-shockwave scene-shockwave--outer" r="0" opacity="0" />
          </g>
        </g>
      </svg>

      <canvas ref={canvasRef} className="hero-scene__embers" aria-hidden="true" />

      <div className="hero-scene__brand" aria-hidden="true">
        <div className="hero-scene__wordmark">
          <strong>NaaB Smurf</strong>
          <span>DOTA 2 DRAFT LAB</span>
        </div>
      </div>

      <span className="scene-tag scene-tag--top" aria-hidden="true">PICK WINDOW</span>
      <span className="scene-tag scene-tag--right" aria-hidden="true">DIRE</span>
      <span className="scene-tag scene-tag--bottom" aria-hidden="true">BAN PHASE</span>
      <span className="scene-tag scene-tag--left" aria-hidden="true">RADIANT</span>
      <span className="scene-caption" aria-hidden="true">
        {env.interactive
          ? 'MOVE THE CURSOR · CLICK TO SCATTER THE EMBERS'
          : env.animate
            ? 'AMBIENT EMBER EMBLEM'
            : 'STATIC EMBER EMBLEM — MOTION REDUCED'}
      </span>
    </div>
  );
}
