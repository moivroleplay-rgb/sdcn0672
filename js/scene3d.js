// Ultra-lightweight WebGL 3D Engine (Aurora + Shooting Stars + Fireflies + 3D Starfield + Ruby Crystal)
const Scene3D = (() => {
  const isMobile = matchMedia('(max-width: 768px), (pointer: coarse)').matches;
  const isLowEnd =
    (navigator.deviceMemory && navigator.deviceMemory <= 4) ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);

  const DPR_CAP = isLowEnd ? 1 : isMobile ? 1.25 : 1.75;
  const STAR_COUNT = isLowEnd ? 150 : isMobile ? 230 : 460;
  const MOTE_COUNT = isLowEnd ? 22 : isMobile ? 34 : 56;

  let canvas, gl, raf = 0, running = false, paused = false;
  let width = 1, height = 1;
  let activeTab = 'home';

  // Camera & mood state (smoothly interpolated per tab)
  const target = { cx: 0, cy: 0.36, cz: -4.15, scale: 1.0, rotBiasX: 0, mood: 0 };
  const cur    = { cx: 0, cy: 0.36, cz: -4.15, scale: 1.0, rotBiasX: 0, mood: 0 };

  // Interactive rotation & inertia
  let yaw = -0.35, pitch = 0.14;
  let velY = 0, velX = 0;
  let dragging = false, lastX = 0, lastY = 0;
  let ptrX = 0, ptrY = 0, smoothPtrX = 0, smoothPtrY = 0;
  let clock = 0, lastTime = 0;

  const TAB_CAMERAS = {
    home:   { cx: 0,    cy: 0.72, cz: -4.65, scale: 0.84, rotBiasX: 0.0,   mood: 0.0 },
    anilar: { cx: 2.6,  cy: 1.85, cz: -11.5, scale: 0.34, rotBiasX: 0.14,  mood: 1.0 },
    notlar: { cx: 1.35, cy: 0.95, cz: -6.7,  scale: 0.68, rotBiasX: -0.08, mood: 0.45 }
  };

  // Minimal 4x4 column-major matrix helpers (zero GC allocation)
  const mProj = new Float32Array(16);
  const mModel = new Float32Array(16);
  const mMVP = new Float32Array(16);
  const mTmp = new Float32Array(16);

  function setPerspective(out, fovRad, aspect, near, far) {
    const f = 1 / Math.tan(fovRad / 2);
    const nf = 1 / (near - far);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = 2 * far * near * nf;
  }

  function mul4(out, a, b) {
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      out[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
  }

  function setTransform(out, tx, ty, tz, rx, ry, rz, s) {
    const cx = Math.cos(rx), sx = Math.sin(rx);
    const cy = Math.cos(ry), sy = Math.sin(ry);
    const cz = Math.cos(rz), sz = Math.sin(rz);
    out[0] = (cy * cz) * s;
    out[1] = (cy * sz) * s;
    out[2] = (-sy) * s;
    out[3] = 0;

    out[4] = (sx * sy * cz - cx * sz) * s;
    out[5] = (sx * sy * sz + cx * cz) * s;
    out[6] = (sx * cy) * s;
    out[7] = 0;

    out[8] = (cx * sy * cz + sx * sz) * s;
    out[9] = (cx * sy * sz - sx * cz) * s;
    out[10] = (cx * cy) * s;
    out[11] = 0;

    out[12] = tx;
    out[13] = ty;
    out[14] = tz;
    out[15] = 1;
  }

  function compileShader(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn('Shader error:', gl.getShaderInfoLog(sh));
      return null;
    }
    return sh;
  }

  function createProgram(vsSrc, fsSrc) {
    const vs = compileShader(gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('Program error:', gl.getProgramInfoLog(prog));
      return null;
    }
    return prog;
  }

  // Build faceted 3D crystal heart geometry
  function buildHeartGeometry() {
    const N = 32;
    const rings = [
      [1.0, 0.0],
      [0.80, 0.28],
      [0.48, 0.44],
      [0.80, -0.28],
      [0.48, -0.44]
    ];
    const verts = [];
    for (const [sc, z] of rings) {
      for (let j = 0; j < N; j++) {
        const t = (j * 2 * Math.PI) / N;
        const x = sc * Math.pow(Math.sin(t), 3);
        const y = sc * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2) / 16;
        verts.push([x, y, z]);
      }
    }
    const rawFaces = [];
    for (const side of [1, 3]) {
      const tipIdx = verts.push([0, 0.08, side === 1 ? 0.52 : -0.52]) - 1;
      for (let j = 0; j < N; j++) {
        const k = (j + 1) % N;
        const a = side * N;
        const b = a + N;
        if (side === 1) {
          rawFaces.push([j, a + j, k], [a + j, a + k, k], [a + j, b + k, a + k], [a + j, b + j, b + k], [b + j, tipIdx, b + k]);
        } else {
          rawFaces.push([j, k, a + j], [a + j, k, a + k], [a + j, a + k, b + k], [a + j, b + k, b + j], [b + j, b + k, tipIdx]);
        }
      }
    }

    const pos = [], norm = [], tint = [];
    for (let f = 0; f < rawFaces.length; f++) {
      const [i0, i1, i2] = rawFaces[f];
      const v0 = verts[i0], v1 = verts[i1], v2 = verts[i2];
      const ux = v1[0] - v0[0], uy = v1[1] - v0[1], uz = v1[2] - v0[2];
      const vx = v2[0] - v0[0], vy = v2[1] - v0[1], vz = v2[2] - v0[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const cx = (v0[0] + v1[0] + v2[0]) / 3;
      const cy = (v0[1] + v1[1] + v2[1]) / 3;
      const cz = (v0[2] + v1[2] + v2[2]) / 3;
      if (nx * cx + ny * cy + nz * cz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const facetVar = ((f * 37) % 100) / 100;
      for (const v of [v0, v1, v2]) {
        pos.push(v[0], v[1], v[2]);
        norm.push(nx, ny, nz);
        tint.push(facetVar);
      }
    }
    return {
      positions: new Float32Array(pos),
      normals: new Float32Array(norm),
      tints: new Float32Array(tint),
      count: rawFaces.length * 3
    };
  }

  function buildRingGeometry(radius, segs = 96) {
    const pos = new Float32Array(segs * 3);
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pos[i * 3] = Math.cos(a) * radius;
      pos[i * 3 + 1] = 0;
      pos[i * 3 + 2] = Math.sin(a) * radius;
    }
    return { positions: pos, count: segs };
  }

  function buildStars(count) {
    const pos = new Float32Array(count * 3);
    const meta = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3]     = (Math.random() - 0.5) * 28;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 19;
      pos[i * 3 + 2] = -Math.random() * 24 - 1.5;
      meta[i * 3]     = (Math.random() < 0.14 ? 3.5 : 1.3) + Math.random() * 1.4;
      meta[i * 3 + 1] = Math.random() * Math.PI * 2;
      meta[i * 3 + 2] = Math.random();
    }
    return { positions: pos, meta, count };
  }

  // 3D Floating Warm Firefly / Golden Bokeh Motes
  function buildMotes(count) {
    const pos = new Float32Array(count * 3);
    const meta = new Float32Array(count * 4); // size, phase, speed, colorMix
    for (let i = 0; i < count; i++) {
      pos[i * 3]     = (Math.random() - 0.5) * 16;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 12;
      pos[i * 3 + 2] = -Math.random() * 12 - 2.2;
      meta[i * 4]     = (isMobile ? 9.5 : 12.5) + Math.random() * 16.0;
      meta[i * 4 + 1] = Math.random() * Math.PI * 2;
      meta[i * 4 + 2] = 0.22 + Math.random() * 0.42;
      meta[i * 4 + 3] = Math.random();
    }
    return { positions: pos, meta, count };
  }

  // Shooting star state (2 slots)
  const meteors = [
    { active: false, nextAt: 1.8, t: 0, dur: 1.15, x0: 0, y0: 0, vx: 0, vy: 0 },
    { active: false, nextAt: 5.4, t: 0, dur: 1.3,  x0: 0, y0: 0, vx: 0, vy: 0 }
  ];
  const meteorVerts = new Float32Array(12); // 2 meteors * 2 points * (x,y,alpha)

  function spawnMeteor(m, now) {
    m.active = true;
    m.t = 0;
    m.dur = 0.95 + Math.random() * 0.55;
    const fromRight = Math.random() > 0.35;
    m.x0 = fromRight ? (0.15 + Math.random() * 0.85) : (-0.95 + Math.random() * 0.75);
    m.y0 = 0.42 + Math.random() * 0.52;
    const speed = 1.25 + Math.random() * 0.65;
    m.vx = (fromRight ? -1 : 1) * speed;
    m.vy = -(0.52 + Math.random() * 0.38) * speed;
    m.nextAt = now + 3.2 + Math.random() * 4.8;
  }

  let progAurora, progHeart, progRing, progStars, progMotes, progMeteor;
  let quadBuf, heartBuf, ringBuf1, ringBuf2, starBuf, moteBuf, sparkBuf, meteorBuf;
  const sparkData = new Float32Array(6);

  function initWebGL() {
    gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: !isLowEnd,
      powerPreference: 'high-performance',
      depth: true
    });
    if (!gl) return false;

    // 0) Live 3D Silk Aurora Borealis & Cosmic Horizon Shader (GPU-native, ultra-fast)
    const auroraVS = `
      attribute vec2 aPos;
      varying vec2 vUv;
      void main() {
        vUv = aPos * 0.5 + 0.5;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }
    `;
    const auroraFS = `
      precision mediump float;
      varying vec2 vUv;
      uniform float uTime;
      uniform float uMood;
      uniform vec2 uParallax;

      void main() {
        vec2 uv = vUv;
        float t = uTime * 0.24;
        float px = uv.x + uParallax.x * 0.045;
        float py = uv.y - uParallax.y * 0.03;

        // 3 flowing silk aurora curtains using pure trig interference
        float wave1 = 0.62 + 0.11 * sin(px * 3.8 + t * 1.1) + 0.055 * cos(px * 7.6 - t * 0.85);
        float curtain1 = exp(-pow((py - wave1) * 5.2, 2.0)) * (0.55 + 0.45 * sin(px * 11.0 + t * 1.7));

        float wave2 = 0.46 + 0.13 * cos(px * 3.1 - t * 0.9) + 0.06 * sin(px * 6.4 + t * 1.25);
        float curtain2 = exp(-pow((py - wave2) * 4.4, 2.0)) * (0.55 + 0.45 * cos(px * 8.5 - t * 1.3));

        float wave3 = 0.78 + 0.08 * sin(px * 4.8 + t * 0.65);
        float curtain3 = exp(-pow((py - wave3) * 6.5, 2.0)) * (0.5 + 0.5 * sin(px * 14.0 + t * 2.1));

        // Vertical aurora shimmer rays
        float rays = 0.78 + 0.22 * sin(px * 26.0 + sin(px * 6.0 + t) * 2.2 + t * 1.5);

        // Palette blends smoothly by tab mood (home: ruby-violet, anilar: rose-gold aurora)
        vec3 colHome1 = vec3(0.86, 0.24, 0.54);
        vec3 colHome2 = vec3(0.38, 0.26, 0.88);
        vec3 colHome3 = vec3(0.98, 0.72, 0.54);

        vec3 colAnilar1 = vec3(1.0, 0.62, 0.42);
        vec3 colAnilar2 = vec3(0.88, 0.30, 0.58);
        vec3 colAnilar3 = vec3(0.55, 0.34, 0.92);

        vec3 c1 = mix(colHome1, colAnilar1, uMood);
        vec3 c2 = mix(colHome2, colAnilar2, uMood);
        vec3 c3 = mix(colHome3, colAnilar3, uMood);

        vec3 aurora = (c1 * curtain1 * 0.42 + c2 * curtain2 * 0.38 + c3 * curtain3 * 0.26) * rays;

        // Soft glowing horizon nebula
        float horizon = exp(-pow((py - 0.14) * 3.4, 2.0)) * 0.22;
        aurora += mix(vec3(0.52, 0.18, 0.38), vec3(0.95, 0.55, 0.38), uMood) * horizon;

        float alpha = clamp(length(aurora) * 0.72, 0.0, 0.68);
        gl_FragColor = vec4(aurora, alpha);
      }
    `;

    // 1) Faceted Ruby Crystal Shader
    const heartVS = `
      attribute vec3 aPos;
      attribute vec3 aNorm;
      attribute float aTint;
      uniform mat4 uMVP;
      uniform mat4 uModel;
      varying vec3 vNorm;
      varying vec3 vWorldPos;
      varying float vTint;
      void main() {
        vec4 wp = uModel * vec4(aPos, 1.0);
        vWorldPos = wp.xyz;
        vNorm = normalize(mat3(uModel) * aNorm);
        vTint = aTint;
        gl_Position = uMVP * vec4(aPos, 1.0);
      }
    `;
    const heartFS = `
      precision mediump float;
      varying vec3 vNorm;
      varying vec3 vWorldPos;
      varying float vTint;
      uniform float uTime;
      void main() {
        vec3 N = normalize(vNorm);
        vec3 V = normalize(-vWorldPos);
        vec3 L1 = normalize(vec3(0.65, 0.85, 0.95));
        vec3 L2 = normalize(vec3(-0.85, -0.35, 0.55));

        float diff1 = max(dot(N, L1), 0.0);
        float diff2 = max(dot(N, L2), 0.0);
        vec3 H1 = normalize(L1 + V);
        float spec = pow(max(dot(N, H1), 0.0), 42.0);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.5);

        vec3 deepRuby = vec3(0.46, 0.06, 0.22);
        vec3 roseFacet = vec3(0.95, 0.28, 0.50);
        vec3 violetFill = vec3(0.44, 0.24, 0.76);
        vec3 goldRim = vec3(1.0, 0.86, 0.70);

        vec3 base = mix(deepRuby, roseFacet, 0.25 + vTint * 0.45);
        vec3 col = base * (0.30 + diff1 * 0.95) + violetFill * (diff2 * 0.48);
        col += goldRim * spec * 1.25;
        col += mix(vec3(1.0, 0.62, 0.78), goldRim, 0.52) * fresnel * 0.92;
        col += vec3(0.06, 0.02, 0.04) * (0.5 + 0.5 * sin(uTime * 1.6 + vTint * 6.28));

        gl_FragColor = vec4(col, 0.96);
      }
    `;

    // 2) Orbital Ring & Spark Shader
    const ringVS = `
      attribute vec3 aPos;
      uniform mat4 uMVP;
      uniform float uPointSize;
      void main() {
        gl_Position = uMVP * vec4(aPos, 1.0);
        gl_PointSize = uPointSize;
      }
    `;
    const ringFS = `
      precision mediump float;
      uniform vec4 uColor;
      uniform float uIsPoint;
      void main() {
        if (uIsPoint > 0.5) {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float glow = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(uColor.rgb, uColor.a * glow * glow);
        } else {
          gl_FragColor = uColor;
        }
      }
    `;

    // 3) 3D Depth Starfield Shader
    const starVS = `
      attribute vec3 aPos;
      attribute vec3 aMeta;
      uniform mat4 uProj;
      uniform float uTime;
      uniform float uDpr;
      uniform vec2 uParallax;
      varying float vAlpha;
      varying float vMix;
      void main() {
        vec3 p = aPos;
        p.z = mod(p.z + uTime * 0.55 + 25.5, 24.0) - 25.5;
        p.x += uParallax.x * (1.0 + (p.z + 25.5) * 0.05);
        p.y += uParallax.y * (1.0 + (p.z + 25.5) * 0.05);
        gl_Position = uProj * vec4(p, 1.0);
        float depthScale = clamp(10.0 / max(1.0, -p.z), 0.35, 3.2);
        gl_PointSize = aMeta.x * depthScale * uDpr;
        float twinkle = 0.55 + 0.45 * sin(uTime * 1.55 + aMeta.y);
        float depthFade = smoothstep(-25.5, -14.0, p.z) * smoothstep(-1.2, -3.5, p.z);
        vAlpha = twinkle * depthFade;
        vMix = aMeta.z;
      }
    `;
    const starFS = `
      precision mediump float;
      varying float vAlpha;
      varying float vMix;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float soft = smoothstep(0.5, 0.05, d);
        vec3 gold = vec3(1.0, 0.89, 0.72);
        vec3 pink = vec3(1.0, 0.78, 0.89);
        gl_FragColor = vec4(mix(gold, pink, vMix), soft * soft * vAlpha * 0.95);
      }
    `;

    // 4) 3D Floating Warm Firefly / Golden Bokeh Motes Shader
    const moteVS = `
      attribute vec3 aPos;
      attribute vec4 aMeta;
      uniform mat4 uProj;
      uniform float uTime;
      uniform float uDpr;
      uniform vec2 uParallax;
      varying float vAlpha;
      varying float vMix;
      void main() {
        vec3 p = aPos;
        p.y = mod(p.y + uTime * aMeta.z + 6.0, 12.0) - 6.0;
        p.x += sin(uTime * 0.55 + aMeta.y) * 0.65 + uParallax.x * 0.7;
        p.y += uParallax.y * 0.45;
        gl_Position = uProj * vec4(p, 1.0);
        float depthScale = clamp(7.5 / max(1.5, -p.z), 0.45, 2.2);
        gl_PointSize = aMeta.x * depthScale * uDpr;
        float pulse = 0.42 + 0.58 * sin(uTime * 1.1 + aMeta.y);
        float edgeFade = smoothstep(-6.0, -3.5, p.y) * smoothstep(6.0, 3.5, p.y);
        vAlpha = pulse * edgeFade * 0.52;
        vMix = aMeta.w;
      }
    `;
    const moteFS = `
      precision mediump float;
      varying float vAlpha;
      varying float vMix;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float core = smoothstep(0.5, 0.0, d);
        float halo = core * core * core;
        vec3 amber = vec3(1.0, 0.80, 0.48);
        vec3 rose  = vec3(1.0, 0.62, 0.80);
        gl_FragColor = vec4(mix(amber, rose, vMix), halo * vAlpha);
      }
    `;

    // 5) Shooting Stars / Kayan Yıldızlar Shader
    const meteorVS = `
      attribute vec3 aPos;
      varying float vAlpha;
      void main() {
        vAlpha = aPos.z;
        gl_Position = vec4(aPos.xy, 0.0, 1.0);
      }
    `;
    const meteorFS = `
      precision mediump float;
      varying float vAlpha;
      void main() {
        vec3 col = mix(vec3(1.0, 0.72, 0.85), vec3(1.0, 0.96, 0.86), vAlpha);
        gl_FragColor = vec4(col, vAlpha * 0.92);
      }
    `;

    progAurora = createProgram(auroraVS, auroraFS);
    progHeart  = createProgram(heartVS, heartFS);
    progRing   = createProgram(ringVS, ringFS);
    progStars  = createProgram(starVS, starFS);
    progMotes  = createProgram(moteVS, moteFS);
    progMeteor = createProgram(meteorVS, meteorFS);
    if (!progAurora || !progHeart || !progRing || !progStars || !progMotes || !progMeteor) return false;

    quadBuf = makeBuf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));

    const heart = buildHeartGeometry();
    heartBuf = {
      pos: makeBuf(heart.positions),
      norm: makeBuf(heart.normals),
      tint: makeBuf(heart.tints),
      count: heart.count
    };

    const r1 = buildRingGeometry(1.56, 84);
    const r2 = buildRingGeometry(1.88, 96);
    ringBuf1 = { pos: makeBuf(r1.positions), count: r1.count };
    ringBuf2 = { pos: makeBuf(r2.positions), count: r2.count };

    const stars = buildStars(STAR_COUNT);
    starBuf = { pos: makeBuf(stars.positions), meta: makeBuf(stars.meta), count: stars.count };

    const motes = buildMotes(MOTE_COUNT);
    moteBuf = { pos: makeBuf(motes.positions), meta: makeBuf(motes.meta), count: motes.count };

    sparkBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuf);
    gl.bufferData(gl.ARRAY_BUFFER, sparkData, gl.DYNAMIC_DRAW);

    meteorBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, meteorBuf);
    gl.bufferData(gl.ARRAY_BUFFER, meteorVerts, gl.DYNAMIC_DRAW);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    return true;
  }

  function makeBuf(data) {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  }

  function bindAttr(prog, name, buf, size) {
    const loc = gl.getAttribLocation(prog, name);
    if (loc < 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  }

  function resize() {
    width = innerWidth;
    height = innerHeight;
    const dpr = Math.min(DPR_CAP, devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (gl) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      const fov = width < height ? 0.96 : 0.78;
      setPerspective(mProj, fov, width / Math.max(1, height), 0.1, 60.0);
    }
  }

  function drawFrame(dt) {
    if (!gl) return;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const ease = 0.065;
    cur.cx += (target.cx - cur.cx) * ease;
    cur.cy += (target.cy - cur.cy) * ease;
    cur.cz += (target.cz - cur.cz) * ease;
    cur.scale += (target.scale - cur.scale) * ease;
    cur.rotBiasX += (target.rotBiasX - cur.rotBiasX) * ease;
    cur.mood += (target.mood - cur.mood) * 0.045;

    smoothPtrX += (ptrX - smoothPtrX) * 0.06;
    smoothPtrY += (ptrY - smoothPtrY) * 0.06;

    if (!dragging) {
      yaw += velY;
      pitch = Math.max(-0.75, Math.min(0.75, pitch + velX));
      velY *= 0.94;
      velX *= 0.94;
    }

    const dpr = Math.min(DPR_CAP, devicePixelRatio || 1);

    // 0) Draw Live 3D Silk Aurora Borealis Backdrop
    gl.disable(gl.DEPTH_TEST);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(progAurora);
    bindAttr(progAurora, 'aPos', quadBuf, 2);
    gl.uniform1f(gl.getUniformLocation(progAurora, 'uTime'), clock);
    gl.uniform1f(gl.getUniformLocation(progAurora, 'uMood'), cur.mood);
    gl.uniform2f(gl.getUniformLocation(progAurora, 'uParallax'), smoothPtrX, smoothPtrY);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 1) Draw 3D Depth Starfield
    gl.useProgram(progStars);
    bindAttr(progStars, 'aPos', starBuf.pos, 3);
    bindAttr(progStars, 'aMeta', starBuf.meta, 3);
    gl.uniformMatrix4fv(gl.getUniformLocation(progStars, 'uProj'), false, mProj);
    gl.uniform1f(gl.getUniformLocation(progStars, 'uTime'), clock);
    gl.uniform1f(gl.getUniformLocation(progStars, 'uDpr'), dpr);
    gl.uniform2f(gl.getUniformLocation(progStars, 'uParallax'), smoothPtrX * 0.9, -smoothPtrY * 0.65);
    gl.drawArrays(gl.POINTS, 0, starBuf.count);

    // 2) Draw Shooting Stars (Additive Glow)
    let activeMeteorCount = 0;
    for (let i = 0; i < meteors.length; i++) {
      const m = meteors[i];
      if (!m.active && clock >= m.nextAt) spawnMeteor(m, clock);
      if (m.active) {
        m.t += dt;
        const p = m.t / m.dur;
        if (p >= 1) {
          m.active = false;
        } else {
          const fade = Math.sin(p * Math.PI);
          const hx = m.x0 + m.vx * p;
          const hy = m.y0 + m.vy * p;
          const tail = 0.16;
          const tx = hx - m.vx * tail;
          const ty = hy - m.vy * tail;
          const base = activeMeteorCount * 6;
          meteorVerts[base]     = tx; meteorVerts[base + 1] = ty; meteorVerts[base + 2] = 0.0;
          meteorVerts[base + 3] = hx; meteorVerts[base + 4] = hy; meteorVerts[base + 5] = fade;
          activeMeteorCount++;
        }
      }
    }
    if (activeMeteorCount > 0) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(progMeteor);
      gl.bindBuffer(gl.ARRAY_BUFFER, meteorBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, meteorVerts.subarray(0, activeMeteorCount * 6));
      bindAttr(progMeteor, 'aPos', meteorBuf, 3);
      gl.drawArrays(gl.LINES, 0, activeMeteorCount * 2);
    }

    // 3) Draw 3D Floating Warm Firefly / Bokeh Motes (Additive Glow)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(progMotes);
    bindAttr(progMotes, 'aPos', moteBuf.pos, 3);
    bindAttr(progMotes, 'aMeta', moteBuf.meta, 4);
    gl.uniformMatrix4fv(gl.getUniformLocation(progMotes, 'uProj'), false, mProj);
    gl.uniform1f(gl.getUniformLocation(progMotes, 'uTime'), clock);
    gl.uniform1f(gl.getUniformLocation(progMotes, 'uDpr'), dpr);
    gl.uniform2f(gl.getUniformLocation(progMotes, 'uParallax'), smoothPtrX, -smoothPtrY);
    gl.drawArrays(gl.POINTS, 0, moteBuf.count);

    // 4) Draw 3D Ruby Crystal Heart (true Z-depth test)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    const bob = Math.sin(clock * 1.25) * 0.09;
    const rx = pitch + cur.rotBiasX + smoothPtrY * 0.22 + Math.sin(clock * 0.65) * 0.07;
    const ry = yaw + clock * 0.42 + smoothPtrX * 0.35;
    const rz = Math.sin(clock * 0.5) * 0.05;
    const tx = cur.cx + smoothPtrX * 0.25;
    const ty = cur.cy + bob - smoothPtrY * 0.15;
    const tz = cur.cz;

    setTransform(mModel, tx, ty, tz, rx, ry, rz, cur.scale);
    mul4(mMVP, mProj, mModel);

    gl.useProgram(progHeart);
    bindAttr(progHeart, 'aPos', heartBuf.pos, 3);
    bindAttr(progHeart, 'aNorm', heartBuf.norm, 3);
    bindAttr(progHeart, 'aTint', heartBuf.tint, 1);
    gl.uniformMatrix4fv(gl.getUniformLocation(progHeart, 'uModel'), false, mModel);
    gl.uniformMatrix4fv(gl.getUniformLocation(progHeart, 'uMVP'), false, mMVP);
    gl.uniform1f(gl.getUniformLocation(progHeart, 'uTime'), clock);
    gl.drawArrays(gl.TRIANGLES, 0, heartBuf.count);

    // 5) Draw Dual 3D Tilted Orbital Rings & Sparks
    gl.useProgram(progRing);
    const uRingMVP = gl.getUniformLocation(progRing, 'uMVP');
    const uRingCol = gl.getUniformLocation(progRing, 'uColor');
    const uRingPt  = gl.getUniformLocation(progRing, 'uIsPoint');
    const uRingSz  = gl.getUniformLocation(progRing, 'uPointSize');

    setTransform(mTmp, tx, ty, tz, 0.38 + smoothPtrY * 0.15, clock * 0.28, -0.34, cur.scale);
    mul4(mMVP, mProj, mTmp);
    bindAttr(progRing, 'aPos', ringBuf1.pos, 3);
    gl.uniformMatrix4fv(uRingMVP, false, mMVP);
    gl.uniform4f(uRingCol, 0.98, 0.84, 0.65, 0.45);
    gl.uniform1f(uRingPt, 0.0);
    gl.uniform1f(uRingSz, 1.0);
    gl.drawArrays(gl.LINE_LOOP, 0, ringBuf1.count);

    const a1 = clock * 0.95;
    sparkData[0] = Math.cos(a1) * 1.56;
    sparkData[1] = 0;
    sparkData[2] = Math.sin(a1) * 1.56;
    gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sparkData.subarray(0, 3));
    bindAttr(progRing, 'aPos', sparkBuf, 3);
    gl.uniform4f(uRingCol, 1.0, 0.93, 0.80, 1.0);
    gl.uniform1f(uRingPt, 1.0);
    gl.uniform1f(uRingSz, 14.0 * dpr * cur.scale);
    gl.drawArrays(gl.POINTS, 0, 1);

    setTransform(mTmp, tx, ty, tz, -0.44 + smoothPtrY * 0.12, -clock * 0.22, 0.42, cur.scale);
    mul4(mMVP, mProj, mTmp);
    bindAttr(progRing, 'aPos', ringBuf2.pos, 3);
    gl.uniformMatrix4fv(uRingMVP, false, mMVP);
    gl.uniform4f(uRingCol, 0.98, 0.72, 0.84, 0.26);
    gl.uniform1f(uRingPt, 0.0);
    gl.drawArrays(gl.LINE_LOOP, 0, ringBuf2.count);

    const a2 = -clock * 0.72 + 2.1;
    sparkData[3] = Math.cos(a2) * 1.88;
    sparkData[4] = 0;
    sparkData[5] = Math.sin(a2) * 1.88;
    gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sparkData.subarray(3, 6));
    bindAttr(progRing, 'aPos', sparkBuf, 3);
    gl.uniform4f(uRingCol, 1.0, 0.80, 0.90, 0.95);
    gl.uniform1f(uRingPt, 1.0);
    gl.uniform1f(uRingSz, 11.0 * dpr * cur.scale);
    gl.drawArrays(gl.POINTS, 0, 1);
  }

  function loop(now) {
    if (!running || paused) return;
    if (!lastTime) lastTime = now;
    const dt = Math.min(50, now - lastTime) * 0.001;
    lastTime = now;
    clock += dt * (site.speed || 1);
    drawFrame(dt);
    raf = requestAnimationFrame(loop);
  }

  function start() {
    if (running || !gl) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      drawFrame(0.016);
      return;
    }
    running = true;
    lastTime = 0;
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  function bindInteraction(dragZone) {
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        ptrX = (e.clientX / innerWidth) * 2 - 1;
        ptrY = (e.clientY / innerHeight) * 2 - 1;
      }
    }, { passive: true });

    if (!dragZone) return;
    dragZone.addEventListener('pointerdown', (e) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      velX = 0;
      velY = 0;
      dragZone.setPointerCapture(e.pointerId);
    });
    dragZone.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      velY = dx * 0.011;
      velX = dy * 0.008;
      yaw += velY;
      pitch = Math.max(-0.75, Math.min(0.75, pitch + velX));
    });
    const endDrag = () => { dragging = false; };
    dragZone.addEventListener('pointerup', endDrag);
    dragZone.addEventListener('pointercancel', endDrag);
    dragZone.addEventListener('lostpointercapture', endDrag);
  }

  return {
    init(canvasEl, dragZone) {
      canvas = canvasEl;
      if (!initWebGL()) {
        document.documentElement.classList.add('no-webgl');
        return;
      }
      resize();
      bindInteraction(dragZone);
      addEventListener('resize', resize, { passive: true });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) stop();
        else if (!paused) start();
      });
      start();
    },
    setTab(tabId) {
      activeTab = tabId;
      const cam = TAB_CAMERAS[tabId] || TAB_CAMERAS.notlar;
      Object.assign(target, cam);
      velY += 0.045;
    },
    setPaused(val) {
      paused = val;
      if (paused) stop();
      else start();
    }
  };
})();
