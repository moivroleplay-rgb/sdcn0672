// Kalbimmm — Real flowers_grew.py 3D video + exact-center code-woven photo reveal synced to the dark-heart chamber
window.Kalbimmm = (() => {
  const isMobile = matchMedia('(max-width: 768px), (pointer: coarse)').matches;
  const isLowEnd =
    (navigator.deviceMemory && navigator.deviceMemory <= 4) ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
  const DPR_CAP = isLowEnd ? 1 : isMobile ? 1.25 : 1.5;

  // Exact timeline of flowers_grew.py (10s loop, t in [0, 1]):
  // 0.36 -> 0.45: camera settles in the dark chamber with the beating blue heart at dead center
  // 0.39 -> 0.47: code characters emerge from the heart center and weave the photo
  // 0.47 -> 0.57: photo stays sharp & glowing in code style
  // 0.57 -> 0.65: dissolves into sparks as the blue branches & flowers grow back
  const T_IN_START = 0.38;
  const T_IN_END   = 0.47;
  const T_OUT_START = 0.57;
  const T_OUT_END   = 0.65;

  const CODE_RAMP = ' .,:;-+=*<>/{}01#%@';
  const CODE_GLITCH = '01<>{}/+*;:♥';

  let video, canvas, ctx, statusEl, raf = 0, running = false, initialized = false;
  let W = 1, H = 1, dpr = 1;
  let photoIdx = 0;
  let photoCells = null;
  let photoAspect = 0.8;
  let photoLoadedFor = -1;
  let loadingPhoto = false;
  let lastT = 0;

  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => {
    const u = clamp((x - a) / (b - a), 0, 1);
    return u * u * (3 - 2 * u);
  };

  function makeRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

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
        const cols = isLowEnd ? 48 : isMobile ? 60 : 82;
        const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        photoAspect = aspect;
        const rows = Math.max(26, Math.round((cols / aspect) * 0.58));

        const off = document.createElement('canvas');
        off.width = cols;
        off.height = rows;
        const octx = off.getContext('2d', { willReadFrequently: true });
        octx.drawImage(img, 0, 0, cols, rows);
        const data = octx.getImageData(0, 0, cols, rows).data;

        const cells = [];
        const rng = makeRng(2027 + safeIdx * 97);
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const p = (y * cols + x) * 4;
            const r = data[p], g = data[p + 1], b = data[p + 2];
            const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            if (lum < 0.05) continue;

            const nx = (x / (cols - 1)) * 2 - 1;
            const ny = (y / (rows - 1)) * 2 - 1;
            const distCenter = Math.hypot(nx * 0.85, ny);

            const cr = Math.min(255, Math.round(r * 1.2 + 12));
            const cg = Math.min(255, Math.round(g * 1.2 + 10));
            const cb = Math.min(255, Math.round(b * 1.2 + 18));

            const charIdx = clamp(Math.floor(lum * (CODE_RAMP.length - 1)), 1, CODE_RAMP.length - 1);
            cells.push({
              nx, ny,
              r: cr, g: cg, b: cb,
              lum,
              ch: CODE_RAMP[charIdx],
              altCh: CODE_GLITCH[Math.floor(rng() * CODE_GLITCH.length)],
              delay: distCenter * 0.45 + rng() * 0.22,
              driftX: (rng() - 0.5) * 0.48,
              driftY: (rng() - 0.5) * 0.48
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

  function resize() {
    if (!canvas || !canvas.parentElement) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    W = Math.max(180, Math.round(rect.width));
    H = Math.max(220, Math.round(rect.height));
    dpr = Math.min(DPR_CAP, devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function renderOverlay(ts) {
    if (!running) return;
    raf = requestAnimationFrame(renderOverlay);

    ctx.clearRect(0, 0, W, H);
    if (!video || !video.duration || !Number.isFinite(video.duration)) return;

    const t = (video.currentTime % video.duration) / video.duration;

    // Advance to next photo cleanly when video loops
    if (lastT > 0.85 && t < 0.15) {
      const list = getPhotoList();
      if (list.length > 1) {
        photoIdx = (photoIdx + 1) % list.length;
        loadPhotoAsCode(photoIdx);
      }
    }
    lastT = t;

    const codeIn = smooth(T_IN_START, T_IN_END, t);
    const codeOut = 1 - smooth(T_OUT_START, T_OUT_END, t);
    const vis = codeIn * codeOut;

    if (statusEl) {
      if (vis > 0.25) {
        statusEl.textContent = `// kalbimmm.render(anı_${String(photoIdx + 1).padStart(2, '0')}) · ♥`;
      } else if (t > 0.22 && t <= T_IN_START) {
        statusEl.textContent = '// karanlığa iniş · mavi kalp...';
      } else if (t >= T_OUT_END && t < 0.84) {
        statusEl.textContent = '// damarlar açılıyor · çiçekler doğuyor...';
      } else {
        statusEl.textContent = '// nefes alan çiçekler · mavi kalp';
      }
    }

    if (vis <= 0.01 || !photoCells) return;

    const { cols, rows, cells } = photoCells;
    // Perfectly centered inside the dark heart frame
    const maxW = W * 0.78;
    const maxH = H * 0.62;
    let boxW = maxW;
    let boxH = boxW / photoAspect;
    if (boxH > maxH) {
      boxH = maxH;
      boxW = boxH * photoAspect;
    }

    const cx = W * 0.5;
    const cy = H * 0.5;
    const cellW = boxW / cols;
    const cellH = boxH / rows;
    const fontSize = Math.max(5.8, Math.min(11.5, Math.min(cellW * 1.42, cellH * 1.12)));

    // Soft dark radial veil behind the code-art so it blends seamlessly with the beating blue heart
    const bgR = Math.max(boxW, boxH) * 0.72;
    const grad = ctx.createRadialGradient(cx, cy, bgR * 0.15, cx, cy, bgR);
    grad.addColorStop(0, `rgba(4, 6, 18, ${(0.72 * vis).toFixed(3)})`);
    grad.addColorStop(0.75, `rgba(4, 6, 18, ${(0.42 * vis).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(4, 6, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Heartbeat micro-pulse synced to 10 beats/cycle in flowers_grew.py
    const beatPh = (t * 10) % 1;
    const beatPulse = Math.exp(-Math.pow((beatPh - 0.12) / 0.08, 2));
    const pulseScale = 1 + beatPulse * 0.014;
    const tickBucket = Math.floor(ts * 0.009);

    ctx.font = `600 ${fontSize.toFixed(1)}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const dissolve = smooth(T_OUT_START, T_OUT_END, t);

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const localIn = clamp((codeIn - c.delay * 0.52) / 0.48, 0, 1);
      const localOut = clamp((dissolve - (1 - c.delay) * 0.42) / 0.58, 0, 1);
      const a = localIn * (1 - localOut);
      if (a <= 0.02) continue;

      const spreadIn = Math.pow(1 - localIn, 2);
      const spreadOut = Math.pow(localOut, 2);
      const px = cx + c.nx * (boxW * 0.5) * pulseScale * (1 - spreadIn * 0.85) + c.driftX * (spreadIn + spreadOut) * boxW * 0.5;
      const py = cy + c.ny * (boxH * 0.5) * pulseScale * (1 - spreadIn * 0.85) + c.driftY * (spreadIn + spreadOut) * boxH * 0.5;

      const shimmer = ((i + tickBucket) % 41 === 0) && (localIn < 0.96 || localOut > 0.04 || c.lum < 0.35);
      const ch = shimmer ? c.altCh : c.ch;

      const colorLock = clamp(localIn * 1.15 - localOut * 0.95, 0, 1);
      const r = Math.round(mix(58, c.r, colorLock));
      const g = Math.round(mix(168, c.g, colorLock));
      const b = Math.round(mix(255, c.b, colorLock));

      ctx.fillStyle = `rgba(${r},${g},${b},${(a * (0.82 + 0.18 * c.lum)).toFixed(2)})`;
      ctx.fillText(ch, px, py);
    }

    // Crisp glowing code-bracket frame around the centered portrait
    const pad = 10;
    const bx = cx - boxW * 0.5 - pad;
    const by = cy - boxH * 0.5 - pad;
    const bw = boxW + pad * 2;
    const bh = boxH + pad * 2;
    const cr = 14;
    ctx.strokeStyle = `rgba(110, 192, 255, ${(0.52 * vis).toFixed(2)})`;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(bx, by + cr); ctx.lineTo(bx, by); ctx.lineTo(bx + cr, by);
    ctx.moveTo(bx + bw - cr, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + cr);
    ctx.moveTo(bx, by + bh - cr); ctx.lineTo(bx, by + bh); ctx.lineTo(bx + cr, by + bh);
    ctx.moveTo(bx + bw - cr, by + bh); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw, by + bh - cr);
    ctx.stroke();
  }

  function init() {
    if (initialized) return;
    video = document.getElementById('kalbimmm-video');
    canvas = document.getElementById('kalbimmm-canvas');
    statusEl = document.getElementById('kalbimmm-status');
    if (!video || !canvas) return;
    ctx = canvas.getContext('2d');
    if (!ctx) return;
    initialized = true;

    resize();
    loadPhotoAsCode(photoIdx);

    const nextBtn = document.getElementById('kalbimmm-next');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        const list = getPhotoList();
        photoIdx = (photoIdx + 1) % Math.max(1, list.length);
        photoLoadedFor = -1;
        loadPhotoAsCode(photoIdx);
        if (video.duration && Number.isFinite(video.duration)) {
          video.currentTime = video.duration * T_IN_START;
          video.play().catch(() => {});
        }
      });
    }

    const replayBtn = document.getElementById('kalbimmm-replay');
    if (replayBtn) {
      replayBtn.addEventListener('click', () => {
        if (video) {
          video.currentTime = 0;
          video.play().catch(() => {});
        }
      });
    }

    addEventListener('resize', () => { if (running) resize(); }, { passive: true });
  }

  return {
    start() {
      init();
      if (!ctx || !video) return;
      resize();
      loadPhotoAsCode(photoIdx);
      if (!running) {
        running = true;
        raf = requestAnimationFrame(renderOverlay);
      }
      video.play().catch(() => {});
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
      if (video) video.pause();
    }
  };
})();
