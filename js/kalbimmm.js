// Kalbimmm — "flowers grew instead" inspired real-time 3D procedural animation + code-woven memory reveal
window.Kalbimmm = (() => {
  const isMobile = matchMedia('(max-width: 768px), (pointer: coarse)').matches;
  const isLowEnd =
    (navigator.deviceMemory && navigator.deviceMemory <= 4) ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);

  const DPR_CAP = isLowEnd ? 1 : isMobile ? 1.25 : 1.5;
  const DURATION = 16.5; // seconds per seamless cycle
  const BEATS = 14;
  const BREATHS = 4;

  let canvas, ctx, statusEl, raf = 0, running = false;
  let W = 1, H = 1, dpr = 1;
  let elapsed = 0, lastTs = 0;
  let photoIdx = 0;
  let photoCells = null;
  let photoAspect = 0.78;
  let photoLoadedFor = -1;
  let loadingPhoto = false;
  let initialized = false;

  // Deterministic PRNG so the lungs, heart & branches look sculptural and consistent
  function makeRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => {
    const u = clamp((x - a) / (b - a), 0, 1);
    return u * u * (3 - 2 * u);
  };

  // Realistic double-beat lub-dub heartbeat from flowers_grew.py
  function squeeze(ph) {
    ph = ((ph % 1) + 1) % 1;
    const g = (c, w) => {
      let sum = 0;
      for (const k of [-1, 0, 1]) {
        const d = (ph - c + k) / w;
        sum += Math.exp(-d * d);
      }
      return sum;
    };
    return g(0.12, 0.072) + 0.52 * g(0.35, 0.075);
  }

  function breath(t, lag = 0) {
    const x = Math.cos(2 * Math.PI * (BREATHS * t - lag));
    return 0.5 + 0.5 * (x + 0.12 * (1 - x * x));
  }

  // ---- Procedural 3D Geometry: Spider-Lily Lungs, Windpipe, Blue Heart, Branching Roads, Dust ----
  const HC = { x: 0.08, y: 0.16, z: -0.18 }; // Heart center (anatomically nestled slightly right in viewer coords)
  let lungFlowers = [];
  let heartFlowers = [];
  let branches = [];
  let dustParticles = [];

  function buildSceneGeometry() {
    const rng = makeRng(202701);
    lungFlowers = [];
    heartFlowers = [];
    branches = [];
    dustParticles = [];

    const lungCount = isLowEnd ? 115 : isMobile ? 155 : 220;
    const perSide = Math.floor(lungCount * 0.45);
    const pipeCount = lungCount - perSide * 2;

    // 1) Two anatomical lung lobes made of spider lilies
    for (const sd of [-1, 1]) {
      let placed = 0, tries = 0;
      while (placed < perSide && tries < perSide * 14) {
        tries++;
        const u = rng() * 2 - 1;
        const v = rng() * 2 - 1;
        const w = rng() * 2 - 1;
        // Anatomical lung silhouette: narrower at top, fuller at bottom, cardiac notch on +1 side
        const y = v * 0.92; // -0.92 (top) to +0.92 (bottom)
        const hNorm = clamp((0.88 - y) / 1.75, 0, 1); // 0 bottom, 1 top
        const width = mix(0.56, 0.25, Math.pow(hNorm, 1.55));
        const cx = sd * mix(0.62, 0.36, Math.pow(hNorm, 1.35));
        const depth = mix(0.42, 0.26, Math.pow(hNorm, 1.6));

        const x = cx + u * width;
        const z = w * depth;

        const qx = (x - cx) / width;
        const qy = y / 0.92;
        const qz = z / depth;
        const ellip = qx * qx + qy * qy + qz * qz;
        if (ellip > 0.96 || ellip < 0.24) continue;

        // Flat inner mediastinum wall
        if (sd * x < 0.13 + 0.04 * Math.abs(y)) continue;
        // Dome cut at base
        if (y > 0.62 && Math.hypot(x - sd * 0.46, y - 1.12) < 0.56) continue;
        // Cardiac notch on left lung (+1 side) for the blue heart
        if (sd > 0 && Math.hypot(x - 0.10, (y - 0.20) * 0.9, z + 0.12) < 0.46) continue;

        const distFromHeart = Math.hypot(x - HC.x, y - HC.y, z - HC.z);
        const isTipWhite = rng() > 0.91;
        lungFlowers.push({
          x, y, z,
          sd,
          isPipe: false,
          size: (0.075 + rng() * 0.055) * (0.85 + 0.25 * (1 - hNorm)),
          rot: rng() * Math.PI * 2,
          phase: rng() * Math.PI * 2,
          dist: distFromHeart,
          petals: isMobile ? 6 : 8,
          isWhite: isTipWhite,
          shade: 0.65 + rng() * 0.35
        });
        placed++;
      }
    }

    // 2) Windpipe (Trachea) rising between upper lungs
    for (let i = 0; i < pipeCount; i++) {
      const a = rng() * Math.PI * 2;
      const y = -0.38 - rng() * 0.72;
      const r = 0.115 + 0.012 * Math.cos(y * 36);
      lungFlowers.push({
        x: Math.cos(a) * r,
        y,
        z: Math.sin(a) * r,
        sd: 0,
        isPipe: true,
        size: 0.055 + rng() * 0.025,
        rot: rng() * Math.PI * 2,
        phase: rng() * Math.PI * 2,
        dist: Math.hypot(Math.cos(a) * r - HC.x, y - HC.y),
        petals: 6,
        isWhite: rng() > 0.55,
        shade: 0.75 + rng() * 0.25
      });
    }

    // 3) Beating Electric-Blue Anatomical Heart nestled between the lungs
    const heartCount = isLowEnd ? 68 : isMobile ? 92 : 135;
    for (let i = 0; i < heartCount; i++) {
      const t = rng() * Math.PI * 2;
      const layer = Math.pow(rng(), 0.55);
      // Classic sculpted heart curve in 3D
      const hx = 0.24 * layer * Math.pow(Math.sin(t), 3);
      const hy = -0.22 * layer * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16;
      const hz = (rng() * 2 - 1) * 0.16 * Math.sqrt(Math.max(0.05, 1 - layer * layer * 0.65));
      heartFlowers.push({
        x: HC.x + hx,
        y: HC.y + hy,
        z: HC.z + hz,
        size: 0.044 + rng() * 0.032,
        rot: rng() * Math.PI * 2,
        phase: rng() * Math.PI * 2,
        bright: 0.65 + rng() * 0.35
      });
    }

    // 4) Recursive Branching Blue Vascular Roads ("roads grow out of it, they split")
    function growRoad(x, y, ang, len, width, depth, d0) {
      const segs = 7;
      const pts = [{ x, y }];
      let cx = x, cy = y, a = ang;
      for (let i = 1; i <= segs; i++) {
        a += (rng() - 0.5) * 0.34;
        cx += Math.cos(a) * (len / segs);
        cy += Math.sin(a) * (len / segs);
        pts.push({ x: cx, y: cy });
      }
      const d1 = d0 + len;
      branches.push({ pts, w0: width, w1: width * 0.58, d0, d1, depth });
      if (depth > 0) {
        const splitCount = depth >= 2 ? 2 : (rng() > 0.25 ? 2 : 1);
        for (let s = 0; s < splitCount; s++) {
          const spread = (s === 0 ? -1 : 1) * (0.34 + rng() * 0.32);
          growRoad(cx, cy, a + spread, len * (0.68 + rng() * 0.16), width * 0.62, depth - 1, d1);
        }
      }
    }

    const rootCount = isMobile ? 7 : 9;
    const maxDepth = isMobile ? 3 : 4;
    for (let i = 0; i < rootCount; i++) {
      const a = (i / rootCount) * Math.PI * 2 + (rng() - 0.5) * 0.25;
      growRoad(0, 0, a, 0.34 + rng() * 0.10, 3.2, maxDepth, 0);
    }

    // 5) Floating crimson & sapphire luminous pollen dust
    const dustCount = isLowEnd ? 55 : isMobile ? 80 : 120;
    for (let i = 0; i < dustCount; i++) {
      dustParticles.push({
        a: rng() * Math.PI * 2,
        r: 0.35 + Math.pow(rng(), 0.75) * 1.35,
        y: (rng() * 2 - 1) * 1.25,
        sp: 0.25 + rng() * 0.55,
        sz: 1.0 + rng() * 2.2,
        blue: rng() > 0.52,
        ph: rng() * Math.PI * 2
      });
    }
  }

  // ---- Photo-to-Code Sampler (turns a photo from assets/photos into tiny glowing code glyphs) ----
  const CODE_RAMP = ' .,:;-+=*<>/{}01#%@';
  const CODE_GLITCH = '01<>{}/+*;:♥';

  function getPhotoList() {
    if (typeof site !== 'undefined' && Array.isArray(site.photos) && site.photos.length) {
      return [...new Set(site.photos)];
    }
    return ['assets/photos/01.png'];
  }

  function loadPhotoAsCode(idx) {
    const list = getPhotoList();
    if (!list.length) return;
    const safeIdx = ((idx % list.length) + list.length) % list.length;
    if (photoLoadedFor === safeIdx && photoCells) return;
    if (loadingPhoto) return;

    loadingPhoto = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const cols = isLowEnd ? 46 : isMobile ? 56 : 78;
        const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        photoAspect = aspect;
        // Monospace char aspect is ~0.58 width/height, so rows scaled to preserve true photo proportions
        const rows = Math.max(24, Math.round((cols / aspect) * 0.60));

        const off = document.createElement('canvas');
        off.width = cols;
        off.height = rows;
        const octx = off.getContext('2d', { willReadFrequently: true });
        octx.drawImage(img, 0, 0, cols, rows);
        const data = octx.getImageData(0, 0, cols, rows).data;

        const cells = [];
        const rng = makeRng(9001 + safeIdx * 77);
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const p = (y * cols + x) * 4;
            const r = data[p];
            const g = data[p + 1];
            const b = data[p + 2];
            const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            if (lum < 0.045) continue; // skip near-black pixels for crispness & speed

            const nx = (x / (cols - 1)) * 2 - 1;
            const ny = (y / (rows - 1)) * 2 - 1;
            const distCenter = Math.hypot(nx * 0.9, ny);

            // Boost contrast & warmth gently so faces look vivid in code-art
            const boost = 1.18;
            const cr = Math.min(255, Math.round(r * boost + 12));
            const cg = Math.min(255, Math.round(g * boost + 10));
            const cb = Math.min(255, Math.round(b * boost + 18));

            const charIdx = clamp(Math.floor(lum * (CODE_RAMP.length - 1)), 1, CODE_RAMP.length - 1);
            cells.push({
              nx, ny,
              r: cr, g: cg, b: cb,
              lum,
              ch: CODE_RAMP[charIdx],
              altCh: CODE_GLITCH[Math.floor(rng() * CODE_GLITCH.length)],
              delay: distCenter * 0.42 + rng() * 0.24,
              seed: rng() * 6.283,
              driftX: (rng() - 0.5) * 0.45,
              driftY: (rng() - 0.5) * 0.45
            });
          }
        }
        photoCells = { cols, rows, cells };
        photoLoadedFor = safeIdx;
      } catch (e) {
        console.warn('Code photo sample skipped:', e);
      }
      loadingPhoto = false;
    };
    img.onerror = () => { loadingPhoto = false; };
    img.src = list[safeIdx];
  }

  // ---- 3D Projection Helper ----
  function project(x, y, z, yaw, pitch, camZ, scale) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cx = Math.cos(pitch), sx = Math.sin(pitch);

    const x1 = x * cy + z * sy;
    const z1 = z * cy - x * sy;
    const y2 = y * cx - z1 * sx;
    const z2 = z1 * cx + y * sx;

    const dz = camZ - z2;
    if (dz < 0.18) return null;
    const f = scale / dz;
    return { sx: W * 0.5 + x1 * f, sy: H * 0.5 + y2 * f, z: dz, f };
  }

  // Draw a glowing spider lily blossom (radiating curved petals + golden-tipped stamens)
  function drawSpiderLily(sx, sy, rad, rot, open, colorMain, colorTip, alpha, petals) {
    if (rad < 1.2 || alpha < 0.02) return;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;

    const len = rad * (0.65 + 0.55 * open);
    const stepA = (Math.PI * 2) / petals;

    // Curved crimson/blue petals
    ctx.strokeStyle = colorMain;
    ctx.lineWidth = Math.max(0.8, rad * 0.15);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < petals; i++) {
      const a = i * stepA;
      const ca = Math.cos(a), sa = Math.sin(a);
      const px = ca * len, py = sa * len;
      const cpx = ca * len * 0.55 - sa * len * 0.28 * open;
      const cpy = sa * len * 0.55 + ca * len * 0.28 * open;
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(cpx, cpy, px, py);
    }
    ctx.stroke();

    // Delicate glowing tips / stamens (only when close enough)
    if (rad > 5.5) {
      ctx.fillStyle = colorTip;
      const tipR = Math.max(0.9, rad * 0.11);
      for (let i = 0; i < petals; i += 2) {
        const a = i * stepA + 0.22;
        const tx = Math.cos(a) * len * 1.12;
        const ty = Math.sin(a) * len * 1.12;
        ctx.fillRect(tx - tipR * 0.5, ty - tipR * 0.5, tipR, tipR);
      }
    }

    ctx.restore();
  }

  function resize() {
    if (!canvas) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    W = Math.max(200, Math.round(rect.width));
    H = Math.max(260, Math.round(rect.height));
    dpr = Math.min(DPR_CAP, devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawFrame(t) {
    // Deep nocturnal velvet-indigo background (matching flowers_grew.py NIGHT)
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#04040c';
    ctx.fillRect(0, 0, W, H);

    const pb = squeeze(t * BEATS);
    const br = breath(t);
    const baseScale = Math.min(W, H) * 1.08;

    // ---- Phase envelopes ----
    // 0.00 - 0.24: Breathing spider-lily lungs + beating blue heart
    // 0.22 - 0.42: Fall into the dark windpipe -> only blue heart remains
    // 0.40 - 0.78: Branching blue roads grow out -> Code-woven photo emerges & glows
    // 0.76 - 1.00: Code dissolves into blooming crimson petals -> lungs reform
    const lungsVis = (1 - smooth(0.20, 0.36, t)) + smooth(0.80, 0.96, t);
    const divePhase = smooth(0.18, 0.36, t) * (1 - smooth(0.42, 0.54, t));
    const heartSolo = smooth(0.28, 0.40, t) * (1 - smooth(0.78, 0.92, t));
    const roadGrow = smooth(0.38, 0.56, t) * (1 - smooth(0.76, 0.92, t));
    const codeIn = smooth(0.44, 0.56, t);
    const codeOut = 1 - smooth(0.72, 0.84, t);
    const codeVis = codeIn * codeOut;

    // Camera motion: gentle orbit -> dive in -> steady portrait frame -> pull back
    const yaw = Math.sin(t * Math.PI * 2) * 0.28 * (1 - codeVis * 0.85);
    const pitch = Math.sin(t * Math.PI * 4) * 0.08 * (1 - codeVis * 0.85);
    const camZ = mix(3.15, 2.35, divePhase) + codeVis * 0.45;

    // Update subtle poetic status caption
    if (statusEl) {
      if (codeVis > 0.35) {
        statusEl.textContent = `// kalbimmm.render(anı_${String(photoIdx + 1).padStart(2, '0')}) · ∞`;
      } else if (roadGrow > 0.15) {
        statusEl.textContent = '// damarlar açılıyor · anı kodlanıyor...';
      } else if (heartSolo > 0.3) {
        statusEl.textContent = '// karanlıkta sadece mavi kalp atıyor...';
      } else {
        statusEl.textContent = '// nefes alan çiçekler · mavi kalp';
      }
    }

    // 1) Ambient red/blue volumetric glow behind lungs & heart
    ctx.globalCompositeOperation = 'lighter';
    if (lungsVis > 0.02) {
      const rGlow = Math.min(W, H) * 0.46;
      const g1 = ctx.createRadialGradient(W * 0.5, H * 0.5, 0, W * 0.5, H * 0.5, rGlow);
      g1.addColorStop(0, `rgba(175, 18, 48, ${(0.22 + 0.14 * br) * lungsVis})`);
      g1.addColorStop(0.55, `rgba(75, 12, 52, ${(0.12) * lungsVis})`);
      g1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, W, H);
    }

    // Electric-blue heart aura
    const heartAuraAlpha = (0.28 + 0.24 * pb) * (1 - codeVis * 0.58);
    const hRad = Math.min(W, H) * (0.24 + 0.08 * heartSolo + 0.04 * pb);
    const hCenterX = W * 0.5 + (1 - heartSolo) * (W * 0.025);
    const hCenterY = H * 0.5 + (1 - heartSolo) * (H * 0.05);
    const gH = ctx.createRadialGradient(hCenterX, hCenterY, 0, hCenterX, hCenterY, hRad);
    gH.addColorStop(0, `rgba(48, 138, 255, ${heartAuraAlpha})`);
    gH.addColorStop(0.45, `rgba(20, 62, 195, ${heartAuraAlpha * 0.45})`);
    gH.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gH;
    ctx.fillRect(0, 0, W, H);

    // 2) Draw Breathing Spider-Lily Lungs (3D projected & depth-sorted)
    if (lungsVis > 0.02) {
      const bScaleX = 1 + 0.105 * (br - 0.5);
      const bScaleY = 1 + 0.075 * (br - 0.5);
      const bScaleZ = 1 + 0.12 * (br - 0.5);

      const drawList = [];
      const bloomWave = t > 0.78 ? smooth(0.80, 0.96, t) : 1;

      for (let i = 0; i < lungFlowers.length; i++) {
        const fl = lungFlowers[i];
        const fx = fl.isPipe ? fl.x : fl.x * bScaleX;
        const fy = fl.isPipe ? fl.y : fl.y * bScaleY;
        const fz = fl.isPipe ? fl.z : fl.z * bScaleZ;
        const p = project(fx, fy, fz, yaw, pitch, camZ, baseScale);
        if (!p) continue;
        drawList.push({ fl, p });
      }
      drawList.sort((a, b) => b.p.z - a.p.z);

      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < drawList.length; i++) {
        const { fl, p } = drawList[i];
        const rad = fl.size * p.f * (0.78 + 0.30 * br) * bloomWave;
        const depthFade = clamp(1.35 - p.z * 0.24, 0.22, 1);
        const alpha = lungsVis * depthFade * fl.shade * 0.85;
        const colMain = fl.isWhite
          ? `rgba(255, 224, 232, ${alpha})`
          : fl.isPipe
            ? `rgba(255, 118, 152, ${alpha})`
            : `rgba(235, 28, 66, ${alpha})`;
        const colTip = fl.isWhite ? '#ffffff' : '#ffcf78';
        drawSpiderLily(
          p.sx, p.sy, rad,
          fl.rot + Math.sin(t * Math.PI * 2 + fl.phase) * 0.25,
          0.35 + 0.65 * br,
          colMain, colTip, alpha, fl.petals
        );
      }
    }

    // 3) Draw Beating Blue Heart (centers smoothly when alone in the dark, dims gently behind code photo)
    const heartAlpha = 1 - codeVis * 0.72;
    if (heartAlpha > 0.04) {
      const beatScale = 1 + 0.10 * pb;
      const hxOff = mix(0, -HC.x, heartSolo);
      const hyOff = mix(0, -HC.y, heartSolo);
      const hzOff = mix(0, -HC.z, heartSolo);
      const hSizeBoost = mix(1.0, 1.42, heartSolo);

      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < heartFlowers.length; i++) {
        const hf = heartFlowers[i];
        const rx = (hf.x - HC.x) * beatScale * hSizeBoost + HC.x + hxOff;
        const ry = (hf.y - HC.y) * beatScale * hSizeBoost + HC.y + hyOff;
        const rz = (hf.z - HC.z) * beatScale * hSizeBoost + HC.z + hzOff;
        const p = project(rx, ry, rz, yaw * 1.15, pitch, camZ, baseScale);
        if (!p) continue;
        const rad = hf.size * p.f * hSizeBoost * (0.9 + 0.25 * pb);
        const alpha = heartAlpha * hf.bright * (0.72 + 0.28 * pb);
        drawSpiderLily(
          p.sx, p.sy, rad,
          hf.rot + t * 1.8,
          0.65 + 0.35 * pb,
          `rgba(42, 136, 255, ${alpha})`,
          '#a8ecff',
          alpha,
          6
        );
      }
    }

    // 4) Draw Branching Luminous Blue Vascular Roads growing out of the heart
    if (roadGrow > 0.01) {
      const maxReach = 1.45 * smooth(0.38, 0.62, t);
      const roadScale = Math.min(W, H) * 0.48;
      const roadAlpha = roadGrow * (1 - codeVis * 0.52);

      ctx.save();
      ctx.translate(W * 0.5, H * 0.5);
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (let i = 0; i < branches.length; i++) {
        const brObj = branches[i];
        const prog = clamp((maxReach - brObj.d0) / Math.max(0.001, brObj.d1 - brObj.d0), 0, 1);
        if (prog <= 0) continue;

        const pts = brObj.pts;
        const count = Math.max(2, Math.ceil(prog * (pts.length - 1)) + 1);
        const pulse = 0.72 + 0.42 * squeeze(t * BEATS - brObj.d0 * 0.4);

        ctx.beginPath();
        ctx.moveTo(pts[0].x * roadScale, pts[0].y * roadScale);
        for (let k = 1; k < count; k++) {
          ctx.lineTo(pts[k].x * roadScale, pts[k].y * roadScale);
        }
        ctx.strokeStyle = `rgba(56, 158, 255, ${roadAlpha * 0.62 * pulse})`;
        ctx.lineWidth = Math.max(0.7, brObj.w0 * (1 - brObj.depth * 0.08));
        ctx.stroke();

        // Glowing flower bud at the growing tip
        if (prog > 0.92 && brObj.depth === 0) {
          const tip = pts[pts.length - 1];
          ctx.fillStyle = `rgba(255, 110, 155, ${roadAlpha * 0.75})`;
          ctx.beginPath();
          ctx.arc(tip.x * roadScale, tip.y * roadScale, 2.2 + pb * 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 5) CODE-WOVEN PHOTO REVEAL (tiny glowing code characters forming the selected photo)
    if (codeVis > 0.01 && photoCells) {
      const { cols, rows, cells } = photoCells;
      const maxW = W * (isMobile ? 0.88 : 0.72);
      const maxH = H * (isMobile ? 0.68 : 0.72);
      let boxW = maxW;
      let boxH = boxW / photoAspect;
      if (boxH > maxH) {
        boxH = maxH;
        boxW = boxH * photoAspect;
      }

      const cellW = boxW / cols;
      const cellH = boxH / rows;
      const fontSize = Math.max(6.5, Math.min(13.5, Math.min(cellW * 1.38, cellH * 1.08)));

      // Soft dark backdrop halo behind the code portrait so every character pops crisply
      ctx.globalCompositeOperation = 'source-over';
      const framePad = 24;
      const gradBg = ctx.createRadialGradient(
        W * 0.5, H * 0.5, boxW * 0.12,
        W * 0.5, H * 0.5, Math.max(boxW, boxH) * 0.75
      );
      gradBg.addColorStop(0, `rgba(4, 4, 14, ${0.76 * codeVis})`);
      gradBg.addColorStop(1, 'rgba(4, 4, 14, 0)');
      ctx.fillStyle = gradBg;
      ctx.fillRect(W * 0.5 - boxW * 0.75 - framePad, H * 0.5 - boxH * 0.75 - framePad, boxW * 1.5 + framePad * 2, boxH * 1.5 + framePad * 2);

      // Draw tiny glowing code glyphs
      ctx.font = `600 ${fontSize.toFixed(1)}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const assemble = smooth(0.44, 0.57, t);
      const dissolve = smooth(0.72, 0.84, t);
      const heartPulseScale = 1 + pb * 0.014;
      const tickBucket = Math.floor(elapsed * 8);

      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        const localIn = clamp((assemble - c.delay * 0.55) / 0.45, 0, 1);
        const localOut = clamp((dissolve - (1 - c.delay) * 0.4) / 0.6, 0, 1);
        const vis = localIn * (1 - localOut);
        if (vis <= 0.02) continue;

        // Fly in from the beating heart center -> lock into photo -> scatter outward as sparks
        const spreadIn = Math.pow(1 - localIn, 2);
        const spreadOut = Math.pow(localOut, 2);
        const px = W * 0.5 + c.nx * (boxW * 0.5) * heartPulseScale * (1 - spreadIn * 0.82) + c.driftX * (spreadIn + spreadOut) * boxW * 0.55;
        const py = H * 0.5 + c.ny * (boxH * 0.5) * heartPulseScale * (1 - spreadIn * 0.82) + c.driftY * (spreadIn + spreadOut) * boxH * 0.55;

        // Subtle live code shimmer on a tiny fraction of characters
        const shimmer = ((i + tickBucket) % 37 === 0) && (localIn < 0.98 || localOut > 0.05 || c.lum < 0.35);
        const ch = shimmer ? c.altCh : c.ch;

        // Blend from electric-blue/crimson code spark into true photo color as it locks in
        const colorLock = clamp(localIn * 1.15 - localOut * 0.9, 0, 1);
        const r = Math.round(mix(65, c.r, colorLock));
        const g = Math.round(mix(165, c.g, colorLock));
        const b = Math.round(mix(255, c.b, colorLock));

        ctx.fillStyle = `rgba(${r},${g},${b},${(vis * (0.78 + 0.22 * c.lum)).toFixed(2)})`;
        ctx.fillText(ch, px, py);
      }

      // Delicate code-bracket corners framing the portrait
      const bx = W * 0.5 - boxW * 0.5 - 10;
      const by = H * 0.5 - boxH * 0.5 - 10;
      const bw = boxW + 20;
      const bh = boxH + 20;
      const corner = 16;
      ctx.strokeStyle = `rgba(120, 195, 255, ${(0.45 * codeVis).toFixed(2)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(bx, by + corner); ctx.lineTo(bx, by); ctx.lineTo(bx + corner, by);
      ctx.moveTo(bx + bw - corner, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + corner);
      ctx.moveTo(bx, by + bh - corner); ctx.lineTo(bx, by + bh); ctx.lineTo(bx + corner, by + bh);
      ctx.moveTo(bx + bw - corner, by + bh); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw, by + bh - corner);
      ctx.stroke();
    }

    // 6) Floating crimson & sapphire pollen dust (breathes in & out)
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < dustParticles.length; i++) {
      const d = dustParticles[i];
      const ang = d.a + elapsed * 0.14 * d.sp;
      const rad = d.r * (1 - 0.06 * (br - 0.5));
      const py = ((d.y - elapsed * 0.16 * d.sp + 2.5) % 2.5) - 1.25;
      const p = project(Math.cos(ang) * rad, py, Math.sin(ang) * rad, yaw, pitch, camZ, baseScale);
      if (!p) continue;
      const twinkle = 0.45 + 0.55 * Math.sin(elapsed * 2.2 + d.ph);
      const a = twinkle * 0.65 * (1 - codeVis * 0.45);
      ctx.fillStyle = d.blue ? `rgba(88, 172, 255, ${a})` : `rgba(255, 76, 108, ${a})`;
      const s = d.sz * clamp(1.8 / p.z, 0.5, 1.8);
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function loop(ts) {
    if (!running) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(50, ts - lastTs) * 0.001;
    lastTs = ts;
    const prevCycle = Math.floor(elapsed / DURATION);
    elapsed += dt;
    const curCycle = Math.floor(elapsed / DURATION);
    if (curCycle !== prevCycle) {
      // Gently advance to next photo on each new cycle
      const list = getPhotoList();
      if (list.length > 1) {
        photoIdx = (photoIdx + 1) % list.length;
        loadPhotoAsCode(photoIdx);
      }
    }
    drawFrame((elapsed % DURATION) / DURATION);
    raf = requestAnimationFrame(loop);
  }

  function init() {
    if (initialized) return;
    canvas = document.getElementById('kalbimmm-canvas');
    statusEl = document.getElementById('kalbimmm-status');
    if (!canvas) return;
    ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    initialized = true;
    buildSceneGeometry();
    resize();
    loadPhotoAsCode(photoIdx);

    const nextBtn = document.getElementById('kalbimmm-next');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        const list = getPhotoList();
        photoIdx = (photoIdx + 1) % Math.max(1, list.length);
        photoLoadedFor = -1;
        loadPhotoAsCode(photoIdx);
        // Jump smoothly right into the code-reveal phase so user sees the new photo immediately
        elapsed = DURATION * 0.43;
      });
    }

    const replayBtn = document.getElementById('kalbimmm-replay');
    if (replayBtn) {
      replayBtn.addEventListener('click', () => {
        elapsed = 0;
      });
    }

    addEventListener('resize', () => { if (running) resize(); }, { passive: true });
  }

  return {
    start() {
      init();
      if (!ctx || running) return;
      resize();
      loadPhotoAsCode(photoIdx);
      running = true;
      lastTs = 0;
      raf = requestAnimationFrame(loop);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    }
  };
})();
