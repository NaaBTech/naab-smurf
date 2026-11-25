# Brand and hero design

## 1. Brand

- **Brand:** NaaB Smurf
- **Product:** NaaB Smurf Draft Lab
- **Tagline:** Read the draft. Make the pick.
- **Descriptor under the wordmark:** `DOTA 2 DRAFT LAB`
- **Folder:** `naab-smurf` is retained only as the local/repository folder name. It is not shown in the product.

All brand copy, social destinations, the NaaB Tech attribution and the header/footer navigation live in one module, `src/config/site.ts`. Components read from it; nothing hardcodes the brand string or an outbound URL. The browser title, Open Graph title, application name, homepage, footer, data dialog, favicon and docs all use **NaaB Smurf**, and the automated suite guards it.

The NaaB Smurf N crest is the **site brand mark** in the header, footer and favicon. It is not used as the central hero visual and is not part of the Dota 2 emblem.

## 2. The ember emblem

The hero's central visual is the recognizable **Dota 2 emblem** — the ragged red tile with three lane cutouts — constructed from embers. There is no solid logo behind or in front of the field.

### Geometry

The path lives in `src/components/dotaLogo.ts` (24 × 24 viewBox, also used by the solid `DotaMark` reference component). `HeroScene` renders it only as a hidden sampling reference in SVG `<defs>`:

1. A jittered grid is tested against the actual SVG fill with `SVGGeometryElement.isPointInFill`, including the lane cutouts.
2. Boundary points are sampled along the complete path with `getPointAtLength`, so the ragged silhouette and the cutout edges stay defined.
3. Targets are mapped from the 24 × 24 path into the scene and stored per ember.
4. Each ember receives a size, length, tone, depth, phase, drift, spring constant and turbulence value from a deterministic seed.

The geometry stays vector-based and reproducible; only the particles are rasterized.

### Why Canvas 2D

The previous build animated one SVG circle per particle. That capped density, made every frame a thousand DOM transform writes, and produced the round "glowing bubble" look the brand outgrew. The field is now drawn on a single **Canvas 2D** surface (`src/components/HeroScene.tsx`), with the physics in a headless module (`src/components/emberField.ts`) that is unit-tested without a browser.

- One composited surface instead of ~1,000 SVG nodes.
- Ember length depends on velocity, which is only convenient when you control the draw call.
- No WebGL: the field is a few hundred draws at 60 Hz on the low end, so a shader pipeline would add bundle weight, context-loss handling and a fallback path for no visual gain.
- No animation library: the loop mutates the canvas and a handful of CSS variables inside `requestAnimationFrame`; React never re-renders per particle.

### The look

Each particle is an ember, not a ball:

- a short **tapered streak** drawn along its own velocity, so fast embers become sparks and slow ones become glowing fragments;
- a hot amber-white core with a crimson-orange body, at varying brightness;
- a soft **bloom** sprite drawn only for the brightest few percent, never a canvas `shadowBlur` per particle;
- variation in length, width, phase and lifetime, so the field never reads as a stipple;
- a palette weighted to deep crimson and red with restrained amber highlights — molten metal and embers, not a campfire.

The three lane cutouts stay open and the outline is denser than the fill, so the silhouette reads first even at small sizes.

### Composition

1. **Centre:** the ember emblem, denser on the outline, with a warm core glow behind it.
2. **Frame:** three fine orbital rings, four orbit nodes, the dashed reticle and a heat haze at the scene edges (SVG/CSS, not per-particle).
3. **Field:** free-floating dust embers drifting upward with depth parallax, denser near the emblem.
4. **Anchors:** `RADIANT` and `DIRE` at the horizontal edges; `PICK WINDOW` and `BAN PHASE` above and below.
5. **Wordmark:** `NaaB Smurf / DOTA 2 DRAFT LAB` directly under the emblem, at 73.4% of the scene height so it overlaps the lower edge of the field without covering the mark. The N crest stays outside the hero.
6. **Caption:** `AMBIENT EMBER EMBLEM` and the interaction hint, both low-emphasis.

## 3. Motion, interaction and states

### Idle

- A low-frequency flow field plus a slow rising draft moves every ember; a damped spring pulls each one back to its sampled home.
- Embers brighten and dim on their own phases, and a few rise out of the shell as sparks.
- The silhouette stays stable: motion is bounded around the target, not a random walk.

### Pointer

- Embers near the cursor are pushed tangentially, with a wake along a moving pointer and a small ripple.
- A reticle ring and a warm haze follow the pointer; the scene reports `data-energy="pointer"`.
- Moving away lets the field settle back into the emblem.

### Click

- One radial shell burst throws the affected embers outward, with a short flash and two expanding shockwave rings.
- The shell thins and loses part of its shape, then reforms within about a second.
- Bursts have a cooldown and never fire on their own. `data-energy` moves from `burst` back to `idle`.
- Clicking the hero never navigates and never blocks the CTAs.

### Reduced motion

One static frame of 1,000 embers is drawn once. No rAF loop, no pointer listeners, no burst, no parallax. The copy and CTAs are untouched, and the caption says the motion is reduced.

## 4. Adaptive density and performance

| View | Emblem embers (edge / fill) | Dust | Total | Interaction |
|---|---:|---:|---:|---|
| Desktop | 1,000 (320 / 680) | 90 | 1,090 | pointer + click burst |
| Tablet | 780 (265 / 515) | 48 | 828 | pointer + click burst |
| Mobile, high capability | 600 (220 / 380) | 26 | 626 | ambient only |
| Mobile, mid capability | 500 (190 / 310) | 20 | 520 | ambient only |
| Mobile, weak device | 420 (160 / 260) | 14 | 434 | ambient only |
| Reduced motion | 1,000 | 0 | 1,000 | none |

Capability comes from `navigator.deviceMemory` and `navigator.hardwareConcurrency` before the field is built, so no expensive rebuild happens mid-animation. A runtime guard watches the first frames: if the frame budget is blown, it sheds dust and bloom and marks the scene `data-quality="reduced"`. The emblem itself is never removed.

Measured on the production build in this machine's preview panel:

- desktop scene 621² CSS px at DPR 1, **1,090 embers**, ~**764 canvas calls** per frame;
- **≈2.9 ms** of canvas API time per frame;
- the panel throttles `requestAnimationFrame` (an empty page measured ~32 fps), and the field measured ~41 fps against that ceiling, so the frame rate there says more about the panel than about the field.

No canvas `shadowBlur`, no per-particle filters, one bloom sprite per bright ember, DPR capped, the loop pauses when the document is hidden, and a reduced-motion visitor never starts a loop.

## 5. Visual verification

Captured from the `/draft/` production build:

- `screenshots/naab-home-desktop-1280.png` — idle ember emblem, wordmark, headline, CTAs and stats at 1280 × 800.
- `screenshots/naab-home-mobile-390.png` — the 390 × 844 composition, scene above the copy.
- `screenshots/naab-hero-pointer-1280.png` — reticle visible and a cavity forming around the cursor.
- `screenshots/naab-hero-burst-1280.png` — shockwave plus embers thrown outward.
- `screenshots/naab-home-footer-1280.png` — footer identity, social buttons, navigation columns and legal line.

The desktop captures are downscaled by the preview panel (759 px bitmap from a 1280 px layout), so they are evidence of composition and colour rather than pixel-level detail. The pointer and burst stills are single frames; reformation is asserted by the automated tests and the field's state, not recorded on video. Reduced motion was verified through the tests and the component's rendered state, not captured as a still.

## 6. Artwork and authorization

The vector path is the Dota 2 emblem shape from [Simple Icons](https://github.com/simple-icons/simple-icons/blob/develop/icons/dota2.svg), published under **CC0-1.0**. No remote logo URL is loaded at runtime.

**Dota 2 and the Dota 2 logo are trademarks of Valve Corporation.** This repository does not include a Valve-issued license and does not claim endorsement. The mark is used for identification in an unofficial, non-commercial fan project, with the non-affiliation notice in the footer and README. If formally licensed artwork is required, replace the path in `dotaLogo.ts` with the licensed SVG and keep the same 24 × 24 viewBox; the sampler will rebuild the emblem from the new geometry. This document is a design/engineering record, not legal advice.

Hero portraits and icons remain Valve imagery used for hero identification, with attribution and a non-affiliation notice.

## 7. Replacing the geometry later

1. Replace the path in `src/components/dotaLogo.ts`; keep the 24 × 24 viewBox.
2. The sampler rebuilds the fill and boundary targets automatically; do not add a solid logo back into the hero.
3. Leave `BrandMark.tsx` and `public/favicon.svg` as the NaaB Smurf identity.
4. Keep the `NaaB Smurf / DOTA 2 DRAFT LAB` wordmark unless the brand changes.
5. Re-check silhouette readability at 390 px mobile width and on a short laptop viewport (the hero must not push the CTAs below the fold).
6. Do not imply Valve endorsement unless written permission exists.
