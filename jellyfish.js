/*! ASCII jellyfish: no dependencies.
 *  <div data-jelly="medusa" style="height:720px"></div>   mounts itself, or:
 *  const j = mountJellyfish(el, { scene: 'medusa' });     j.setScene('bloom'); j.destroy();
 *  scenes: medusa | emerge | trio | shade | imprint | bloom | halo | negative
 */
(() => {
  const TAU = Math.PI * 2, ASPECT = 0.48; // ASPECT: cell width / cell height
  const CODE = "01O0DGRSBUCIEL1|/\\(){}<>#%@:;.,'!=0110";
  const GLYPHS = [...new Set(" .-=o0@|/\\_()'~:+\u2591\u2592\u2593\u2588" + CODE)];
  const GI = Object.fromEntries(GLYPHS.map((g, i) => [g, i]));
  const LEVELS = 20;
  const DEFAULTS = {
    scene: 'medusa',
    color: '#f4f4f2',      // glyph colour, or a CSS token such as '--ink'; brightness is done with alpha
    colors: null,          // or three shades: [bell, core / second jellyfish, blocks / third jellyfish]
    font: '"Geist Mono", ui-monospace, "SF Mono", Menlo, monospace',
    rows: 58,              // vertical resolution (kept legible on small screens)
    speed: 1,
    fps: 30,
    water: 1,              // brightness of the current behind the jellyfish, 0 = off
    interactive: true,     // cursor bends tentacles, click startles
    label: 'Animated ASCII jellyfish',
  };

  const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
  const smooth = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
  const fract = v => v - Math.floor(v);
  const hash = (a, b = 0, c = 0) => {
    let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647 - 1e6);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  // One swim stroke: quick squeeze, slow bloom open, short glide.
  const squeeze = ph => { const f = fract(ph); return f < .26 ? smooth(0, .26, f) : 1 - smooth(.26, .88, f); };
  // How far that stroke has carried the body, 0..1 per cycle.
  const thrust = ph => Math.floor(ph) + .3 * fract(ph) + .7 * smooth(.08, .7, fract(ph));

  /* World space: y runs -1 (top) to 1 (bottom), x is in the same unit. */
  function mountJellyfish(host, options = {}) {
    const o = { ...DEFAULTS, ...options };
    const cv = document.createElement('canvas');
    cv.style.cssText = 'display:block;width:100%;height:100%';
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', o.label);
    host.appendChild(cv);
    const g = cv.getContext('2d');
    const still = matchMedia('(prefers-reduced-motion: reduce)'), dark = matchMedia('(prefers-color-scheme: dark)');
    const css = c => c.startsWith('--') ? getComputedStyle(host).getPropertyValue(c).trim() || DEFAULTS.color : c;

    let W = 0, H = 0, N = 0, cw = 0, ch = 0, xs = 1, atlas = null;
    let A, C, T, TD, L, K, M, B, B2, Q; // see composite()
    let drawn = null;
    let OL, OK, OQ, OM, V;              // see assemble()
    let t = 8, t0 = 0, ph = 2.2, kick = 0, last = 0, raf = 0, seen = true, dead = false;
    const ptr = { x: 9, y: 9, tx: 9, ty: 9, s: 0, ts: 0 };

    function resize() {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      // k: the page frame is CSS-scaled to the window, so size the bitmap to its on-screen size to stay sharp
      const k = host.getBoundingClientRect().width / w || 1;
      const dpr = Math.min((devicePixelRatio || 1) * k, 3);
      const cell = clamp(h / o.rows, 8.5, 15);
      H = Math.max(8, Math.round(h / cell));
      ch = Math.round(h * dpr / H); cw = Math.max(3, Math.round(ch * ASPECT));
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      W = Math.max(8, Math.floor(cv.width / cw)); H = Math.max(8, Math.floor(cv.height / ch)); // whole cells, edge to edge
      N = W * H; xs = W * cw / (H * ch);
      [A, C, T, L, M, B, B2, OL, OM, V] = Array.from({ length: 10 }, () => new Float32Array(N));
      TD = new Uint8Array(N); K = new Uint8Array(N); Q = new Uint8Array(N); OK = new Uint8Array(N); OQ = new Uint8Array(N);
      buildAtlas();
      paint();
    }

    function buildAtlas() {
      drawn = null;
      atlas = document.createElement('canvas');
      atlas.width = cw * GLYPHS.length; atlas.height = ch * LEVELS * 3;
      const a = atlas.getContext('2d');
      a.font = `${ch * .8}px ${o.font}`;
      a.textAlign = 'center'; a.textBaseline = 'middle';
      const inks = (o.colors || [o.color, o.color, o.color]).map(css), fill = { '\u2591': 1, '\u2592': 2, '\u2593': 3, '\u2588': 4 };
      const nx = 3, ny = 6, gap = Math.max(1, Math.round(cw * .1));
      for (let q = 0; q < 3; q++) for (let l = 0; l < LEVELS; l++) {
        a.fillStyle = inks[q]; a.globalAlpha = (l + 1) / LEVELS;
        const y = (q * LEVELS + l) * ch;
        GLYPHS.forEach((c, i) => {
          const x = i * cw, f = fill[c];
          if (!f) return a.fillText(c, x + cw / 2, y + .53 * ch);
          if (f === 4) return a.fillRect(x, y, cw - gap, ch - gap);
          for (let v = 0; v < ny; v++) for (let u = 0; u < nx; u++) { // shade blocks are drawn, not typed, so they tile cleanly
            const on = f === 1 ? (u + v * 2) % 4 === 0 : f === 2 ? (u + v) % 2 === 0 : (u + v * 2) % 4 !== 0;
            if (on) a.fillRect(x + u * (cw - gap) / nx, y + v * (ch - gap) / ny, (cw - gap) / nx, (ch - gap) / ny);
          }
        });
      }
    }

    const cellAt = (x, y) => {
      const c = Math.floor((x / xs + 1) * W / 2), r = Math.floor((y + 1) * H / 2);
      return c < 0 || r < 0 || c >= W || r >= H ? -1 : r * W + c;
    };

    // Stroke glyph for a direction in world space (cells are ~2x taller than wide).
    function stroke(dx, dy) {
      const a = Math.atan2(Math.abs(dy), Math.abs(dx));
      if (a > 1.33) return GI['|'];
      if (a < .36) return GI['-'];
      return dx * dy > 0 ? GI['\\'] : GI['/'];
    }

    /* A translucent 3D bell, oral arms and tentacles, splatted into the cell grid.
       Rim light comes for free: a thin shell seen edge-on stacks more surface per cell. */
    function jelly(j) {
      const { x, y, R, lean = 0, pitch = .3, spin = 0, ph, seed = 0, tents = 26, len = 2.4, splay = 0, arms = 1, tw = t, dome = .7 } = j;
      const cp = Math.cos(pitch), sp = Math.sin(pitch), cl = Math.cos(lean), sl = Math.sin(lean);
      const cellA = (2 / H) * (2 * xs / W), step = Math.min(2 / H * .42, R * .09);
      let px = 0, py = 0, pz = 0;
      const project = (lx, ly, lz) => {
        const y1 = ly * cp - lz * sp; pz = ly * sp + lz * cp;
        const f = 1 / (1 - pz * .16);
        px = x + (lx * cl - y1 * sl) * f; py = y + (lx * sl + y1 * cl) * f;
      };
      const push = k => {
        if (ptr.s < .01) return;
        const dx = px - ptr.x, dy = py - ptr.y, d2 = dx * dx + dy * dy;
        const f = ptr.s * k * Math.exp(-d2 / .06) / Math.sqrt(d2 + .01);
        px += dx * f; py += dy * f;
      };
      const AM = 1.82; // bell wraps a little past its equator
      const prof = (u, lag = 0) => {
        const p = squeeze(ph - u * .1 - lag), a = u * AM;
        return [R * Math.sin(a) * (1 + .07 * u - .34 * p * u * u), -R * dome * (1 + .2 * p) * Math.cos(a) + R * .07 * p * u];
      };

      // bell
      const nu = Math.ceil(R * AM / step);
      let [r0, y0] = prof(0);
      for (let i = 1; i <= nu; i++) {
        const u = i / nu, [r, yy] = prof(u);
        const ds = Math.hypot(r - r0, yy - y0), np = Math.max(6, Math.ceil(TAU * r / step));
        const dA = ds * r * TAU / np / cellA, edge = smooth(.88, .97, u);
        for (let k = 0; k < np; k++) {
          const f = (k + (i & 1) * .5) / np * TAU, fs = f + spin;
          const lap = Math.cos(f * 16);
          const rr = r * (1 + edge * .035 * lap);
          project(rr * Math.cos(fs), yy + edge * R * .06 * lap, rr * Math.sin(fs));
          const c = cellAt(px, py); if (c < 0) continue;
          const canal = Math.pow(.5 + .5 * lap, 10) * smooth(.25, .6, u);
          let m = .085 + .3 * canal + 1.5 * edge;
          if (pz < 0 && !splay) m *= .4;
          A[c] += m * dA;
          // four horseshoe gonads around the crown
          const q = (fract(f / TAU * 4) - .5) * 2 * .95, w = (u - .33) / .15;
          const ring = Math.hypot(q * 1.25, w);
          if (ring > .6 && ring < 1.1 && !(w < -.35 && Math.abs(q) < .5)) C[c] += (pz < 0 && !splay ? .1 : .8) * dA;
        }
        r0 = r; y0 = yy;
      }

      // oral arms: ruffled ribbons, drawn as code
      if (arms) for (let a = 0; a < 4; a++) {
        const base = spin + a / 4 * TAU + .5, La = R * 2 * arms, ns = Math.ceil(La / step * 1.2);
        for (let i = 0; i < ns; i++) {
          const s = i / ns, p = squeeze(ph - .12 - s * .55);
          const wd = R * .19 * Math.pow(1 - s, .6) * (1 + .35 * Math.sin(s * 24 - tw * 2 + a * 2));
          const rad = R * (.15 + .16 * s + splay * s * 1.1) * (1 - .3 * p);
          const sw = R * .3 * s * Math.sin(s * 5 - tw * 1.1 + a * 1.7 + seed);
          const nw = Math.max(1, Math.ceil(wd * 2 / step));
          for (let k = 0; k <= nw; k++) {
            const v = k / nw * 2 - 1, ruf = Math.sin(s * 34 + v * 3 - tw * 2.4 + a) * .06 * R * Math.abs(v);
            project(Math.cos(base) * rad - Math.sin(base) * v * wd + sw, -R * .3 + La * s * (1 - splay * .8) * (1 + .08 * p) + ruf, Math.sin(base) * rad + Math.cos(base) * v * wd);
            push(.12 * s);
            const c = cellAt(px, py); if (c < 0) continue;
            C[c] += (.35 + .65 * Math.abs(v)) * (1 - s * .6) * (.22 + .4 * smooth(.2, .45, s));
          }
        }
      }

      // tentacles: each point replays the margin's motion a little later, so strokes travel down them
      for (let n = 0; n < tents; n++) {
        const h1 = hash(n, seed, 1), h2 = hash(n, seed, 2), f = (n + h1 * .6) / tents * TAU + spin;
        const Lt = R * len * (.55 + .45 * h2), ns = Math.ceil(Lt / step * 1.3);
        const cf = Math.cos(f), sf = Math.sin(f);
        let ox = 0, oy = 0;
        for (let i = 0; i <= ns; i++) {
          const s = i / ns, [r, yy] = prof(1, s * .8);
          const wv = Math.sin(s * (6 + 3 * h1) - tw * (1.3 + .4 * h2) + h2 * TAU) * .2 * R * s
                   + Math.sin(s * 15 - tw * 2.3 + h1 * TAU) * .035 * R * smooth(0, .3, s);
          const rad = r * (1 - .28 * s * (1 - splay)) + splay * Lt * s * .8;
          const drift = R * .22 * s * s * Math.sin(tw * .35 - s * 2 + seed);
          project(cf * rad - sf * wv * (splay ? 1 : .4) + (splay ? 0 : wv * .8) + drift, yy + Lt * s * (1 - splay * .9), sf * rad + cf * wv * (splay ? 1 : .4));
          push(.3 * smooth(0, .25, s));
          if (i) {
            const c = cellAt(px, py);
            if (c >= 0) {
              const b = (.92 * Math.pow(1 - s, splay ? .5 : .75) + .1) * (pz < -R * .15 && !splay ? .42 : 1);
              if (b > T[c]) { T[c] = b; TD[c] = h2 > .6 && fract(s * 9 - tw * .25 + h1) < .035 ? GI['o'] : stroke(px - ox, py - oy); }
            }
          }
          ox = px; oy = py;
        }
      }
    }

    // Horizontal runs of o, 0, - and = with gaps, each row sliding at its own pace.
    function current(c, r, density) {
      const x = c + Math.floor(t * (1.2 + 3 * hash(r, 7)) + hash(r, 3) * 400), run = 8 + Math.floor(hash(r, 5) * 9);
      const b = Math.floor(x / run), h = hash(b, r, 11);
      if (h > density || (x - b * run === 0 && hash(b, r, 2) > .4)) return 0;
      const k = hash(b, r, 23);
      return k < .46 ? 1 : k < .82 ? 2 : k < .92 ? 3 : 4; // - o = 0
    }
    const WATER = [0, GI['-'], GI['o'], GI['='], GI['0']];
    const code = (c, r) => GI[CODE[Math.floor(hash(c, r, Math.floor(t * 1.6 + hash(c, r, 9) * 8)) * CODE.length)]];

    // Turn the accumulated buffers (A shell, C core, T tentacle) into glyphs and brightness.
    function composite(dim, ink = 0) {
      for (let i = 0; i < N; i++) { A[i] = 1 - Math.exp(-A[i] * .95); }
      for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
        const i = r * W + c, a = A[i], k = 1 - Math.exp(-C[i] * 1.1);
        let gl = 0, b = 0, q = ink;
        if (a > .05) {
          const l = c ? A[i - 1] : 0, rt = c < W - 1 ? A[i + 1] : 0, u = r ? A[i - W] : 0, d = r < H - 1 ? A[i + W] : 0;
          const out = Math.min(l, rt, u, d) < .035;
          const v = a + (hash(c, r) - .5) * .05;
          if (out) { gl = stroke(-(d - u) * ASPECT, (rt - l)); b = .55 + a * .5; }
          else { gl = GI[v < .15 ? '.' : v < .21 ? '-' : v < .27 ? '=' : v < .52 ? 'o' : '0']; b = .1 + 1.25 * Math.pow(a, 1.15); }
        }
        if (T[i] > b * .8) { gl = TD[i]; b = T[i]; }
        if (k > .2 && k > a * .5) { gl = code(c, r); if (!ink) q = 1; b = Math.max(b * .6, .34 + k * .72); }
        if (gl) { L[i] = clamp(b) * dim; K[i] = gl; Q[i] = q; M[i] = 1; }
        else if (dim < 1 && a > .02) L[i] *= .4;
      }
      A.fill(0); C.fill(0); T.fill(0);
    }

    function blur(src, rx, ry) { // box blur, src -> B
      for (let r = 0; r < H; r++) { let s = 0; const q = r * W;
        for (let c = -rx; c < W; c++) { if (c + rx < W) s += src[q + c + rx]; if (c - rx - 1 >= 0) s -= src[q + c - rx - 1]; if (c >= 0) B2[q + c] = s / (2 * rx + 1); } }
      for (let c = 0; c < W; c++) { let s = 0;
        for (let r = -ry; r < H; r++) { if (r + ry < H) s += B2[(r + ry) * W + c]; if (r - ry - 1 >= 0) s -= B2[(r - ry - 1) * W + c]; if (r >= 0) B[r * W + c] = s / (2 * ry + 1); } }
    }

    function water(base, density) {
      if (!o.water) return;
      blur(M, 4, 2);
      for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
        const i = r * W + c; if (K[i] || B[i] > .02) continue;
        const wx = ((c + .5) / W * 2 - 1) * xs, wy = (r + .5) / H * 2 - 1;
        const near = ptr.s * Math.exp(-((wx - ptr.x) ** 2 + (wy - ptr.y) ** 2) / .05);
        const w = current(c, r, density + near * .5); if (!w) continue;
        K[i] = WATER[w]; Q[i] = 2;
        L[i] = (base * (.6 + .8 * hash(r, 31)) * (.75 + .25 * Math.sin(wx * 2 + wy * 5 - t * .5)) + near * .3) * o.water;
      }
    }

    // Motionless blocks of repeated characters, laid like bricks.
    const TILE = [GI['o'], GI['-'], GI['o'], GI['='], GI['0'], GI['-']];
    let tileG = 0, tileL = 0;
    function tile(c, r) {
      const row = Math.floor(r / 5), x = c + Math.floor(hash(row, 41) * 15), col = Math.floor(x / 15);
      tileG = tileL = 0;
      if (r % 5 === 4 || x % 15 === 14 || hash(col, row, 43) > .9) return;
      tileG = TILE[Math.floor(hash(col, row, 47) * 6)]; tileL = (.17 + .27 * hash(col, row, 53)) * o.water;
    }

    // 0 = still part of the blocks, 1 = fully formed. Builds, swims, falls back, repeats.
    const forming = (off = 0, period = 26) => {
      const s = (t - t0 - off) % period; if (s < 0) return 0;
      return smooth(.6, 6, s) * (1 - smooth(period - 6, period - 1.2, s));
    };

    // Take the jellyfish just composited and fly each of its characters in from a cell in the blocks.
    function assemble(f) {
      for (let i = 0; i < N; i++) {
        if (!K[i]) continue;
        const c = i % W, r = (i / W) | 0, e = smooth(0, 1, f * 1.75 - .55 * r / H - .2 * hash(i, 61));
        if (e > 0) {
          const a = hash(i, 62) * TAU, d = 6 + 20 * hash(i, 63);
          const hc = clamp(Math.round(c + Math.cos(a) * d * 1.7), 0, W - 1), hr = clamp(Math.round(r + Math.sin(a) * d * .7), 0, H - 1), h = hr * W + hc;
          tile(hc, hr);
          if (e >= 1 || tileG) {
            const arc = Math.sin(e * Math.PI) * 5 * (hash(i, 64) - .5);
            const pc = Math.round(hc + (c - hc) * e + arc), pr = Math.round(hr + (r - hr) * e + arc * .4);
            if (pc >= 0 && pr >= 0 && pc < W && pr < H) {
              const p = pr * W + pc, l = e >= 1 ? L[i] : tileL + (L[i] - tileL) * e;
              if (l > OL[p] * .8) { OL[p] = l; OK[p] = e > .7 ? K[i] : tileG; OQ[p] = e > .5 ? Q[i] : 2; }
            }
            OM[h] = Math.max(OM[h], e);
          }
          if (e > .45) M[i] = 1; else M[i] = 0;
        } else M[i] = 0;
      }
      L.fill(0); K.fill(0);
    }
    function blocks(shaded) { // settle everything assembled so far into the still blocks
      blur(M, 3, 1);
      for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
        const i = r * W + c;
        V[i] += (OM[i] - V[i]) * .06; // the holes characters left behind fill in slowly
        if (OK[i]) { K[i] = OK[i]; L[i] = OL[i]; Q[i] = OQ[i]; continue; }
        tile(c, r); if (!tileG) continue;
        const wx = ((c + .5) / W * 2 - 1) * xs, wy = (r + .5) / H * 2 - 1;
        const near = ptr.s * Math.exp(-((wx - ptr.x) ** 2 + (wy - ptr.y) ** 2) / .05);
        K[i] = tileG; Q[i] = 2;
        L[i] = (tileL + near * .3) * (1 - .9 * V[i]) * (1 - smooth(.02, .3, B[i]));
      }
      if (shaded) for (let i = 0; i < N; i++) if (K[i]) {
        const back = !OK[i], l = L[i] * (!back && Q[i] === 1 ? .76 : 1);
        K[i] = GI[back ? (l > .3 ? '\u2592' : '\u2591') : l > .74 ? '\u2588' : l > .5 ? '\u2593' : l > .27 ? '\u2592' : '\u2591'];
        L[i] = back ? l * .75 : Math.ceil(clamp(l) * 6) / 6 * .95;
      }
      OL.fill(0); OK.fill(0); OM.fill(0);
    }

    const fit = () => Math.min(1, xs * 1.08); // shrink the hero in narrow containers
    const scenes = {
      medusa() {
        const s = fit(), b = thrust(ph) - ph;
        jelly({ x: .05 * s + .05 * Math.sin(t * .23), y: -.36 - b * .16, R: .53 * s, lean: .2 + .09 * Math.sin(t * .31), pitch: .3 + .1 * Math.sin(t * .2), spin: t * .06, ph, seed: 4, tents: 24, len: 2.8 });
        composite(1); water(.3, .6);
      },
      emerge() { // one jellyfish pulls itself together out of the blocks, then sinks back
        const s = fit(), b = thrust(ph) - ph, f = forming();
        jelly({ x: .04 * s + .05 * Math.sin(t * .23), y: -.34 - b * .16, R: .52 * s, lean: .18 + .08 * Math.sin(t * .31), pitch: .3 + .1 * Math.sin(t * .2), spin: t * .06, ph, seed: 4, tents: 22, len: 2.6 });
        composite(1); assemble(f); blocks();
      },
      trio() { // three, each its own shade, rising in turn
        const s = Math.min(1, .35 + xs * .65), w = Math.min(1.5, xs);
        [[.6, -.58, .19, .4, 2, 7, 5.5, -.2], [-.6, -.1, .27, .64, 1, 9, 2.8, .22], [.24, -.16, .37, 1, 0, 4, 0, .12]].forEach(([x, y, R, dim, ink, seed, off, lean]) => {
          const p = ph * (1.25 - R) + seed, b = thrust(p) - p;
          jelly({ x: x * w + .04 * Math.sin(t * .25 + seed), y: y - b * R * .32 + .03 * Math.sin(t * .2 + seed), R: R * s, lean: lean + .1 * Math.sin(t * .3 + seed), pitch: .28 + .1 * Math.sin(t * .2 + seed), spin: t * .07 + seed, ph: p, seed, tents: Math.round(8 + R * 26), len: 2.5, tw: t + seed });
          composite(dim, ink); assemble(forming(off, 30));
        });
        blocks();
      },
      shade() { // no letters: solid and stippled blocks in stepped tones
        const s = fit(), b = thrust(ph) - ph, p2 = ph * .9 + .4, b2 = thrust(p2) - p2;
        jelly({ x: -.66 * xs, y: -.62 - b2 * .06, R: .17 * s, lean: .25 + .1 * Math.sin(t * .3), pitch: .3, spin: t * .1, ph: p2, seed: 6, tents: 9, len: 2.4, arms: .8 });
        composite(.7, 1); assemble(forming(3));
        jelly({ x: .1 * s + .05 * Math.sin(t * .23), y: -.32 - b * .16, R: .52 * s, lean: .16 + .08 * Math.sin(t * .31), pitch: .3 + .1 * Math.sin(t * .2), spin: t * .06, ph, seed: 4, tents: 17, len: 2.6 });
        composite(1); assemble(forming()); blocks(true);
      },
      imprint() { // a frozen page of characters; only their brightness changes
        const s = Math.min(1, .35 + xs * .65), w = Math.min(1.5, xs);
        [[-.62, -.5, .2, .6, 2, 7, .2], [.66, .2, .25, .75, 1, 11, -.2], [-.08, -.3, .43, 1, 0, 4, .14]].forEach(([x, y, R, dim, ink, seed, lean]) => {
          const p = ph * (1.2 - R) + seed, b = thrust(p) - p;
          jelly({ x: x * w + .06 * Math.sin(t * .22 + seed), y: y - b * R * .32 + .04 * Math.sin(t * .17 + seed), R: R * s, lean: lean + .1 * Math.sin(t * .3 + seed), pitch: .28 + .1 * Math.sin(t * .2 + seed), spin: t * .07 + seed, ph: p, seed, tents: Math.round(8 + R * 28), len: 2.5, tw: t + seed });
          composite(dim, ink);
        });
        for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
          const i = r * W + c, lit = K[i] ? L[i] : 0;
          const near = ptr.s * Math.exp(-((((c + .5) / W * 2 - 1) * xs - ptr.x) ** 2 + ((r + .5) / H * 2 - 1 - ptr.y) ** 2) / .05);
          V[i] += (lit - V[i]) * (lit > V[i] ? .5 : .14); // letters cool down slowly after it passes
          K[i] = GI[CODE[Math.floor(hash(c, r, 9) * CODE.length)]];
          if (!lit && V[i] < .06) Q[i] = 2;
          L[i] = Math.max((.07 + .06 * hash(c, r, 19)) * o.water + near * .25, Math.pow(V[i], 1.35) * 1.35);
        }
      },
      bloom() {
        const n = Math.round(clamp(5 + xs * 6, 8, 18));
        for (let i = 0; i < n; i++) {
          const z = i / (n - 1), R = (.09 + .2 * z ** 1.6) * (.9 + .2 * hash(i, 1)) * Math.min(1, .6 + xs * .4);
          const my = ph * (1.1 - .2 * z) + hash(i, 2), tr = R * 3.4, span = 2 + tr * 1.5;
          const lane = fract(i * .7549 + .35) * 2 - 1, ang = Math.sin(t * .22 + i * 2.1);
          const y = 1 + R * 1.5 + tr - (thrust(my) * R * .95 + fract(i * .5698 + .2) * span) % span - R;
          jelly({ x: lane * xs * .88 + ang * .07, y: y - tr * .35, R, lean: .1 + .3 * Math.cos(t * .22 + i * 2.1), pitch: .2 + .3 * hash(i, 5), spin: i + t * .1, ph: my, seed: i, tents: Math.round(6 + 9 * z), len: 2.5, arms: z > .3 ? .9 : .6, tw: t + i * 3 });
          composite(.36 + .64 * z);
        }
        water(.26, .5);
      },
      halo() {
        const s = Math.min(1, xs), a = t * .09;
        jelly({ x: .02 * Math.sin(t * .4), y: .02 * Math.cos(t * .33), R: .56 * s, lean: 0, pitch: -1.32 + .1 * Math.sin(t * .27), spin: a, ph, seed: 9, tents: 36, len: 1.15, splay: 1, arms: 0, dome: .5 });
        composite(1); water(.28, .55);
      },
      negative() { // the jellyfish is the gap in the current
        const s = fit(), b = thrust(ph) - ph, cx = .02 * s;
        jelly({ x: cx, y: -.3 - b * .15, R: .52 * s, lean: -.16 + .08 * Math.sin(t * .3), pitch: .22, spin: t * .05, ph, seed: 2, tents: 13, len: 2.6 });
        for (let i = 0; i < N; i++) M[i] = A[i] > .03 || T[i] > .12 || C[i] > .1 ? 1 : 0;
        blur(M, 6, 3); const S = B.slice(); blur(S, 5, 2); // B is now a soft silhouette
        for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
          const i = r * W + c, k = 1 - Math.exp(-C[i]), wx = ((c + .5) / W * 2 - 1) * xs, wy = (r + .5) / H * 2 - 1;
          if (k > .2) { K[i] = code(c, r); Q[i] = 1; L[i] = .45 + k * .65; continue; }
          if (B[i] > .5) { // hollow body: the lip of the bell and the tentacles show
            const a = 1 - Math.exp(-A[i]);
            if (T[i] > .16) { K[i] = TD[i]; L[i] = T[i] * .95; }
            else if (a > .55 && B[i] > .53) { K[i] = GI[a > .7 ? '0' : 'o']; L[i] = a; }
            continue;
          }
          if (B[i] > .12) { // hatched edge, following the outline
            const gx = (c < W - 1 ? B[i + 1] : B[i]) - (c ? B[i - 1] : B[i]), gy = (r < H - 1 ? B[i + W] : B[i]) - (r ? B[i - W] : B[i]);
            if (hash(c + Math.floor(t * 1.5), r, 5) > .06) { K[i] = stroke(-gy * ASPECT, gx); Q[i] = 2; L[i] = .3 + B[i] * 1.1; }
            continue;
          }
          const near = ptr.s * Math.exp(-((wx - ptr.x) ** 2 + (wy - ptr.y) ** 2) / .05);
          let w = current(c, r, .9); if (!w || !o.water) continue;
          if (hash(r, c >> 4, 77) > .14) w = wx < cx ? (w === 1 ? 2 : w) : (w === 2 ? 1 : w); // o to the left, dashes to the right
          K[i] = WATER[w]; Q[i] = 2;
          L[i] = (.3 + .26 * hash(r, 31) + .1 * Math.sin(wx * 3 + wy * 6 - t * .6) + near * .35) * o.water;
        }
        A.fill(0); C.fill(0); T.fill(0);
      },
    };

    function paint() {
      if (!N) return;
      L.fill(0); K.fill(0); M.fill(0); Q.fill(0);
      (scenes[o.scene] || scenes.medusa)();
      const mx = (cv.width - W * cw) >> 1, my = (cv.height - H * ch) >> 1;
      if (!drawn) { drawn = new Int32Array(N); g.clearRect(0, 0, cv.width, cv.height); }
      for (let i = 0; i < N; i++) { // redraw only the cells that changed
        const l = K[i] ? Math.min(LEVELS, Math.round(L[i] * LEVELS)) : 0;
        const now = l > 0 ? (Q[i] * LEVELS + l) * 256 + K[i] : 0;
        if (now === drawn[i]) continue;
        const x = mx + (i % W) * cw, y = my + ((i / W) | 0) * ch;
        if (drawn[i]) g.clearRect(x, y, cw, ch);
        if (now) g.drawImage(atlas, K[i] * cw, (Q[i] * LEVELS + l - 1) * ch, cw, ch, x, y, cw, ch);
        drawn[i] = now;
      }
    }

    function advance(dt) {
      dt *= o.speed;
      t += dt; kick *= Math.exp(-dt * 1.5); ph += dt * (.3 + kick);
      const e = 1 - Math.exp(-dt * 6);
      ptr.x += (ptr.tx - ptr.x) * e; ptr.y += (ptr.ty - ptr.y) * e; ptr.s += (ptr.ts - ptr.s) * e * .6;
    }
    function loop(now) {
      raf = requestAnimationFrame(loop);
      const dt = now - last; if (dt < 1000 / o.fps - 3) return;
      last = now; advance(Math.min(dt, 100) / 1000); paint();
    }
    function play() {
      cancelAnimationFrame(raf); raf = 0;
      if (!dead && seen && !still.matches && !o.manual) { last = performance.now(); raf = requestAnimationFrame(loop); }
    }

    const move = e => {
      const b = cv.getBoundingClientRect();
      ptr.tx = ((e.clientX - b.left) / b.width * 2 - 1) * xs; ptr.ty = (e.clientY - b.top) / b.height * 2 - 1;
      if (ptr.s < .02) { ptr.x = ptr.tx; ptr.y = ptr.ty; }
      ptr.ts = 1;
    };
    const leave = () => { ptr.ts = 0; };
    const startle = () => { kick = Math.min(kick + 1, 1.6); };
    if (o.interactive) {
      cv.addEventListener('pointermove', move); cv.addEventListener('pointerleave', leave);
      cv.addEventListener('pointercancel', leave); cv.addEventListener('pointerdown', startle);
    }
    const ro = new ResizeObserver(resize); ro.observe(host);
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; play(); }); io.observe(host);
    const retheme = () => { if (N) { buildAtlas(); paint(); } };
    still.addEventListener('change', play); dark.addEventListener('change', retheme);
    addEventListener('resize', resize); // rescaling the frame doesn't change the host's layout size
    document.fonts?.load(`12px ${o.font}`).then(() => { if (!dead && N) { buildAtlas(); paint(); } }).catch(() => {});
    resize(); play();

    return {
      canvas: cv, scenes: Object.keys(scenes), startle,
      setScene(s) { o.scene = s; t0 = still.matches ? t - 10 : t; V.fill(0); paint(); }, // block scenes start from bare blocks
      setColors(c) { o.colors = c; if (N) { buildAtlas(); paint(); } },
      step(dt) { advance(dt); paint(); }, // with { manual: true }: drive the clock yourself
      destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); still.removeEventListener('change', play); dark.removeEventListener('change', retheme); removeEventListener('resize', resize); cv.remove(); },
    };
  }

  window.mountJellyfish = mountJellyfish;
  const auto = () => document.querySelectorAll('[data-jelly]').forEach(el => {
    if (!el.jelly) el.jelly = mountJellyfish(el, { scene: el.dataset.jelly || 'medusa', color: el.dataset.color || DEFAULTS.color, colors: el.dataset.colors?.split(' ') || null });
  });
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', auto) : auto();
})();
