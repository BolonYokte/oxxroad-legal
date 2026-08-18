/* OxxRoad — héroe "Estela 3D" (N×Q): pilotas el mundo y tu rodada queda en él.
   Autocontenido: ruido, bucle y canvas DPR sin dependencias. */
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer:fine)').matches;
  const cv = document.getElementById('world');
  if (!cv) return;

  /* —— ruido de valor determinista —— */
  const makeNoise = (seed) => {
    const P = new Uint8Array(512);
    let s = seed || 1337;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const p = [...Array(256).keys()];
    for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
    for (let i = 0; i < 512; i++) P[i] = p[i & 255];
    const fade = (t) => t * t * (3 - 2 * t);
    const lat = (i, j) => P[(P[i & 255] + (j & 255)) & 255] / 255;
    const vnoise = (x, z) => {
      const xi = Math.floor(x), zi = Math.floor(z);
      const xf = x - xi, zf = z - zi;
      const a = lat(xi, zi), b = lat(xi + 1, zi), c = lat(xi, zi + 1), d = lat(xi + 1, zi + 1);
      const u = fade(xf), v = fade(zf);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    const fbm = (x, z, oct = 4) => {
      let acc = 0, amp = 1, f = 1, n = 0;
      for (let o = 0; o < oct; o++) { acc += amp * vnoise(x * f, z * f); n += amp; amp *= .5; f *= 2.03; }
      return acc / n;
    };
    return { vnoise, fbm };
  };

  const { fbm, vnoise } = makeNoise(2424);
  const ctx = cv.getContext('2d');
  const state = { W: 0, H: 0 };
  const resize = () => {
    const DPR = Math.min(devicePixelRatio || 1, 1.6);
    state.W = cv.clientWidth; state.H = cv.clientHeight;
    cv.width = Math.round(state.W * DPR); cv.height = Math.round(state.H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  };
  resize();
  addEventListener('resize', resize);

  const NEAR = 70, FAR = 2600, ROWS = 58, COLS = 78, XSPAN = 1600;
  const RIDE_Z = 430;                                 /* el piloto vive a esta distancia */
  const height = (wx, wz) => {
    const ridge = Math.pow(fbm(wx * .0021, wz * .0014), 1.6) * 430;
    const detail = fbm(wx * .009, wz * .006) * 42;
    const d = Math.abs(wx);                           /* gran valle central jugable */
    const valley = Math.min(1, Math.pow(d / 560, 1.5));
    return (ridge + detail) * (0.1 + 0.9 * valley);
  };

  const cam = { x: 0, h: 175, pitch: 0 };
  let horizon = 0;
  const sync = () => { horizon = state.H * .54; };
  sync(); addEventListener('resize', sync);

  const drive = { speed: 60, target: 60, scroll: 0 };
  const rider = { wx: 0, twx: 0 };
  if (fine) {
    addEventListener('pointermove', (e) => {
      rider.twx = (e.clientX / innerWidth - .5) * 760;
    }, { passive: true });
    cv.closest('.hero').addEventListener('pointerdown', (e) => {
      if (e.target.closest('a, button')) return;
      drive.target = 320;
      document.body.classList.add('has-driven');
    });
    addEventListener('pointerup', () => { drive.target = 60; });
  } else {
    setInterval(() => { drive.target = drive.target > 100 ? 60 : 300; }, 3600);
  }

  const trail = [];
  const dust = [];

  /* solo dibujar mientras el héroe está a la vista */
  let visible = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0 })
      .observe(cv);
  }

  const frame = (t, dt) => {
    const { W, H } = state;
    drive.speed += (drive.target - drive.speed) * .03;
    drive.scroll += drive.speed * dt;
    const boost = Math.max(0, (drive.speed - 60) / 260);

    /* en táctil el piloto serpentea solo */
    if (!fine && !reduce) rider.twx = Math.sin(t * .5) * 420 + Math.sin(t * .23 + 2) * 160;
    const prevWx = rider.wx;
    rider.wx += (rider.twx - rider.wx) * .045;
    const turning = Math.abs(rider.wx - prevWx) / Math.max(dt, .001) * .002;

    cam.x += (rider.wx * .55 - cam.x) * .04;          /* la cámara persigue al piloto */
    cam.pitch += ((vnoise(t * 6.7, 0) - .5) * boost * 3 - cam.pitch) * .08;
    const focal = W * (.62 - boost * .09);

    const proj = (wx, wy, wz) => {
      const s = focal / wz;
      return [W / 2 + (wx - cam.x) * s, horizon + cam.pitch + (cam.h - wy) * s];
    };

    trail.push({ wx: rider.wx, wz: drive.scroll + RIDE_Z });
    if (trail.length > 760) trail.splice(0, trail.length - 760);

    ctx.clearRect(0, 0, W, H);

    /* cielo + resplandor */
    const sky = ctx.createLinearGradient(0, 0, 0, horizon * 1.15);
    sky.addColorStop(0, '#04060a'); sky.addColorStop(.62, '#080b11'); sky.addColorStop(1, '#10131a');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, horizon * 1.2);
    const glow = ctx.createRadialGradient(W / 2, horizon + cam.pitch, 0, W / 2, horizon + cam.pitch, W * .52);
    glow.addColorStop(0, `rgba(255,122,26,${.15 + boost * .08})`);
    glow.addColorStop(.35, 'rgba(255,100,30,.05)');
    glow.addColorStop(1, 'rgba(255,90,20,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

    /* siluetas + contornos */
    const rowZ = [];
    for (let i = 0; i < ROWS; i++) rowZ.push(NEAR * Math.pow(FAR / NEAR, i / (ROWS - 1)));
    const ridgeFill = (z, color) => {
      const wz = z + drive.scroll;
      ctx.beginPath();
      for (let c = 0; c <= COLS; c++) {
        const wx = -XSPAN / 2 + (c / COLS) * XSPAN;
        const [sx, sy] = proj(wx, height(wx + cam.x * .25, wz), z);
        c === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy);
      }
      ctx.lineTo(W + 40, H + 40); ctx.lineTo(-40, H + 40); ctx.closePath();
      ctx.fillStyle = color; ctx.fill();
    };
    ridgeFill(FAR * .86, '#070a10');
    ridgeFill(FAR * .5, '#060810');
    ridgeFill(FAR * .26, '#04060b');
    for (let i = ROWS - 1; i >= 0; i--) {
      const z = rowZ[i];
      const wz = z + drive.scroll;
      const depth = (z - NEAR) / (FAR - NEAR);
      const fog = Math.pow(1 - depth, 1.5);
      if (fog < .03) continue;
      ctx.beginPath();
      for (let c = 0; c <= COLS; c++) {
        const wx = -XSPAN / 2 + (c / COLS) * XSPAN;
        const [sx, sy] = proj(wx, height(wx + cam.x * .25, wz), z);
        c === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy);
      }
      const warm = Math.pow(depth, 2.2) * .5;
      ctx.strokeStyle = `rgba(${150 + warm * 105}, ${158 + warm * 30}, ${170 - warm * 60}, ${(.05 + .24 * fog).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    /* la estela: tu rodada dibujada en el terreno */
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const pass of [[9, .1], [4, .34], [1.9, .9]]) {
      ctx.beginPath();
      let pen = false;
      for (const p of trail) {
        const z = p.wz - drive.scroll;
        if (z < 40 || z > RIDE_Z + 4) { pen = false; continue; }
        const [sx, sy] = proj(p.wx, height(p.wx, p.wz) + 5, z);
        pen ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy);
        pen = true;
      }
      const grad = ctx.createLinearGradient(0, H, 0, horizon);
      grad.addColorStop(0, `rgba(255,140,60,${pass[1]})`);
      grad.addColorStop(.8, `rgba(255,110,30,${pass[1] * .4})`);
      grad.addColorStop(1, 'rgba(255,100,20,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = pass[0];
      ctx.stroke();
    }

    /* el piloto */
    const ry = height(rider.wx, drive.scroll + RIDE_Z) + 8;
    const [px, py] = proj(rider.wx, ry, RIDE_Z);
    const rGlow = ctx.createRadialGradient(px, py, 0, px, py, 34);
    rGlow.addColorStop(0, 'rgba(255,200,130,.55)');
    rGlow.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = rGlow;
    ctx.fillRect(px - 34, py - 34, 68, 68);
    ctx.fillStyle = '#ffd9b0';
    ctx.beginPath(); ctx.arc(px, py, 5, 0, 7); ctx.fill();

    /* polvo del piloto */
    const emit = Math.min(6, 1 + boost * 5 + turning * 2);
    if (!reduce) for (let i = 0; i < emit; i++) {
      dust.push({
        x: px + (Math.random() - .5) * 10, y: py + 4,
        vx: (Math.random() - .5) * 60 - (rider.twx - rider.wx) * .15,
        vy: 30 + Math.random() * 90 + boost * 120,
        life: 0, max: .6 + Math.random() * .8, r: 1.2 + Math.random() * 2.4,
      });
    }
    if (dust.length > 360) dust.splice(0, dust.length - 360);
    for (let i = dust.length - 1; i >= 0; i--) {
      const d = dust[i];
      d.life += dt;
      if (d.life > d.max) { dust.splice(i, 1); continue; }
      d.x += d.vx * dt; d.y += d.vy * dt;
      d.vy *= 1.02;
      const k = d.life / d.max;
      ctx.globalAlpha = (1 - k) * .35;
      ctx.fillStyle = 'rgba(214,188,150,1)';
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r * (1 + k * 2), 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  if (reduce) { frame(0, 0); return; }       /* movimiento reducido: un solo fotograma */

  let running = true, last = performance.now(), t = 0;
  const tick = (now) => {
    if (!running) return;
    const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;
    if (visible) frame(t, dt);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) running = false;
    else if (!running) { running = true; last = performance.now(); requestAnimationFrame(tick); }
  });
})();
