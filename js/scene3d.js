// Ultra-lightweight WebGL 3D Engine (0 dependencies, mobile-optimized 60fps)
const Scene3D = (() => {
  const isMobile = matchMedia('(max-width: 768px), (pointer: coarse)').matches;
  const isLowEnd =
    (navigator.deviceMemory && navigator.deviceMemory <= 4) ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);

  const DPR_CAP = isLowEnd ? 1 : isMobile ? 1.25 : 1.75;
  const STAR_COUNT = isLowEnd ? 160 : isMobile ? 240 : 480;

  let canvas, gl, raf = 0, running = false, paused = false;
  let width = 1, height = 1;
  let activeTab = 'home';

  // Camera & crystal state (smoothly interpolated)
  const target = { cx: 0, cy: 0.34, cz: -4.2, scale: 1.0, rotBiasX: 0 };
  const cur = { cx: 0, cy: 0.34, cz: -4.2, scale: 1.0, rotBiasX: 0 };

  // Interactive rotation & inertia
  let yaw = -0.35, pitch = 0.14;
  let velY = 0, velX = 0;
  let dragging = false, lastX = 0, lastY = 0;
  let ptrX = 0, ptrY = 0, smoothPtrX = 0, smoothPtrY = 0;
  let clock = 0, lastTime = 0;

  const TAB_CAMERAS = {
    home:   { cx: 0,    cy: 0.36, cz: -4.15, scale: 1.0,  rotBiasX: 0.0 },
    anilar: { cx: 0,    cy: 1.55, cz: -7.8,  scale: 0.56, rotBiasX: 0.12 },
    notlar: { cx: 1.35, cy: 0.95, cz: -6.7,  scale: 0.68, rotBiasX: -0.08 }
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
    // R = Rz * Ry * Rx, scaled by s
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

  // Build faceted 3D crystal heart geometry (positions + flat face normals + facet tint)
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

    const pos = [];
    const norm = [];
    const tint = [];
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
      // Ensure outward normal
      const cx = (v0[0] + v1[0] + v2[0]) / 3;
      const cy = (v0[1] + v1[1] + v2[1]) / 3;
      const cz = (v0[2] + v1[2] + v2[2]) / 3;
      if (nx * cx + ny * cy + nz * cz < 0) {
        nx = -nx; ny = -ny; nz = -nz;
      }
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

  // Build 3D circular orbital ring vertices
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

  // Build 3D starfield
  function buildStars(count) {
    const pos = new Float32Array(count * 3);
    const meta = new Float32Array(count * 3); // size, phase, colorMix
    for (let i = 0; i < count; i++) {
      pos[i * 3]     = (Math.random() - 0.5) * 26;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 18;
      pos[i * 3 + 2] = -Math.random() * 24 - 1.5;
      meta[i * 3]     = (Math.random() < 0.14 ? 3.2 : 1.35) + Math.random() * 1.4;
      meta[i * 3 + 1] = Math.random() * Math.PI * 2;
      meta[i * 3 + 2] = Math.random();
    }
    return { positions: pos, meta, count };
  }

  let progHeart, progRing, progStars;
  let heartBuf, ringBuf1, ringBuf2, starBuf, sparkBuf;
  const sparkData = new Float32Array(6); // 2 orbiting sparks (x,y,z)

  function initWebGL() {
    gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: !isLowEnd,
      powerPreference: 'high-performance',
      depth: true
    });
    if (!gl) return false;

    // 1) Faceted Ruby Crystal Shader (Blinn-Phong + Fresnel rim + facet sparkle)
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
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);

        vec3 deepRuby = vec3(0.46, 0.06, 0.22);
        vec3 roseFacet = vec3(0.95, 0.28, 0.50);
        vec3 violetFill = vec3(0.42, 0.22, 0.72);
        vec3 goldRim = vec3(1.0, 0.84, 0.68);

        vec3 base = mix(deepRuby, roseFacet, 0.25 + vTint * 0.45);
        vec3 col = base * (0.28 + diff1 * 0.95) + violetFill * (diff2 * 0.45);
        col += goldRim * spec * 1.15;
        col += mix(vec3(1.0, 0.62, 0.78), goldRim, 0.5) * fresnel * 0.88;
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
        vec4 mv = vec4(p, 1.0);
        gl_Position = uProj * mv;
        float depthScale = clamp(10.0 / max(1.0, -p.z), 0.35, 3.2);
        gl_PointSize = aMeta.x * depthScale * uDpr;
        float twinkle = 0.58 + 0.42 * sin(uTime * 1.4 + aMeta.y);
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
        vec3 gold = vec3(0.98, 0.86, 0.69);
        vec3 pink = vec3(1.0, 0.78, 0.87);
        gl_FragColor = vec4(mix(gold, pink, vMix), soft * soft * vAlpha * 0.9);
      }
    `;

    progHeart = createProgram(heartVS, heartFS);
    progRing  = createProgram(ringVS, ringFS);
    progStars = createProgram(starVS, starFS);
    if (!progHeart || !progRing || !progStars) return false;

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
    starBuf = {
      pos: makeBuf(stars.positions),
      meta: makeBuf(stars.meta),
      count: stars.count
    };

    sparkBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuf);
    gl.bufferData(gl.ARRAY_BUFFER, sparkData, gl.DYNAMIC_DRAW);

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

  function drawFrame() {
    if (!gl) return;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Smooth camera & parallax interpolation
    const ease = 0.065;
    cur.cx += (target.cx - cur.cx) * ease;
    cur.cy += (target.cy - cur.cy) * ease;
    cur.cz += (target.cz - cur.cz) * ease;
    cur.scale += (target.scale - cur.scale) * ease;
    cur.rotBiasX += (target.rotBiasX - cur.rotBiasX) * ease;

    smoothPtrX += (ptrX - smoothPtrX) * 0.06;
    smoothPtrY += (ptrY - smoothPtrY) * 0.06;

    if (!dragging) {
      yaw += velY;
      pitch = Math.max(-0.75, Math.min(0.75, pitch + velX));
      velY *= 0.94;
      velX *= 0.94;
    }

    const dpr = Math.min(DPR_CAP, devicePixelRatio || 1);

    // 1) Draw 3D Starfield (depth write off so stars sit softly behind)
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(progStars);
    bindAttr(progStars, 'aPos', starBuf.pos, 3);
    bindAttr(progStars, 'aMeta', starBuf.meta, 3);
    gl.uniformMatrix4fv(gl.getUniformLocation(progStars, 'uProj'), false, mProj);
    gl.uniform1f(gl.getUniformLocation(progStars, 'uTime'), clock);
    gl.uniform1f(gl.getUniformLocation(progStars, 'uDpr'), dpr);
    gl.uniform2f(gl.getUniformLocation(progStars, 'uParallax'), smoothPtrX * 0.9, -smoothPtrY * 0.65);
    gl.drawArrays(gl.POINTS, 0, starBuf.count);

    // 2) Draw 3D Ruby Crystal Heart (true Z-depth test!)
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

    // 3) Draw Dual 3D Tilted Orbital Rings (passes behind & in front of heart!)
    gl.useProgram(progRing);
    const uRingMVP = gl.getUniformLocation(progRing, 'uMVP');
    const uRingCol = gl.getUniformLocation(progRing, 'uColor');
    const uRingPt  = gl.getUniformLocation(progRing, 'uIsPoint');
    const uRingSz  = gl.getUniformLocation(progRing, 'uPointSize');

    // Ring 1 (Gold)
    setTransform(mTmp, tx, ty, tz, 0.38 + smoothPtrY * 0.15, clock * 0.28, -0.34, cur.scale);
    mul4(mMVP, mProj, mTmp);
    bindAttr(progRing, 'aPos', ringBuf1.pos, 3);
    gl.uniformMatrix4fv(uRingMVP, false, mMVP);
    gl.uniform4f(uRingCol, 0.98, 0.84, 0.65, 0.45);
    gl.uniform1f(uRingPt, 0.0);
    gl.uniform1f(uRingSz, 1.0);
    gl.drawArrays(gl.LINE_LOOP, 0, ringBuf1.count);

    // Spark 1 on Ring 1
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

    // Ring 2 (Rose-violet)
    setTransform(mTmp, tx, ty, tz, -0.44 + smoothPtrY * 0.12, -clock * 0.22, 0.42, cur.scale);
    mul4(mMVP, mProj, mTmp);
    bindAttr(progRing, 'aPos', ringBuf2.pos, 3);
    gl.uniformMatrix4fv(uRingMVP, false, mMVP);
    gl.uniform4f(uRingCol, 0.98, 0.72, 0.84, 0.26);
    gl.uniform1f(uRingPt, 0.0);
    gl.drawArrays(gl.LINE_LOOP, 0, ringBuf2.count);

    // Spark 2 on Ring 2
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
    drawFrame();
    raf = requestAnimationFrame(loop);
  }

  function start() {
    if (running || !gl) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      drawFrame();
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
      // Give a gentle spin impulse on tab switch for tactile 3D feel
      velY += 0.045;
    },
    setPaused(val) {
      paused = val;
      if (paused) stop();
      else start();
    }
  };
})();
