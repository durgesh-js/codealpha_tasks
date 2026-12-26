/*
 * galaxy.js - animated deep-space background for the CareerPilot FAQ page.
 *
 * Draws onto <canvas id="galaxy">. Public API (window.Galaxy):
 *   Galaxy.warp(durationMs = 1100)  hyperspace jump: stars streak outward from the centre
 *   Galaxy.burst(x, y)              sparkle burst at clientX/clientY (also fires on every pointerdown)
 *   Galaxy.pulse()                  soft violet-to-cyan ring expanding from the screen centre
 * If the canvas/2d context is missing, or the user prefers reduced motion,
 * the functions exist but do nothing (reduced motion draws one static frame).
 */
(function () {
  "use strict";

  var api = {
    warp: function () {},
    burst: function () {},
    pulse: function () {}
  };
  window.Galaxy = api;

  var canvas = document.getElementById("galaxy");
  var ctx = null;
  try { ctx = canvas && canvas.getContext("2d"); } catch (e) { ctx = null; }
  if (!canvas || !ctx) { return; }

  var reduceMq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var reduced = !!(reduceMq && reduceMq.matches);

  // ---------- Shared state ----------
  var w = 0, h = 0, dpr = 1;
  var TAU = Math.PI * 2;
  var TINTS = ["255,255,255", "255,255,255", "255,255,255", "165,180,255", "165,180,255", "255,190,230"];

  // ---------- Stars (3 depth layers) ----------
  // depth: 0 = far (tiny, dim, slow), 1 = mid, 2 = near (bigger, brighter)
  var MAX_STARS = 280;
  var stars = [];
  var starCount = 0;
  for (var i = 0; i < MAX_STARS; i++) {
    stars.push({ x: 0, y: 0, depth: 0, r: 1, base: 0.5, phase: 0, speed: 1, tint: "255,255,255", px: 0, py: 0 });
  }
  var PARALLAX = [6, 14, 28]; // max pixel shift per layer

  function initStars() {
    var n = Math.floor(w * h / 6500);
    var cap = w < 700 ? 140 : MAX_STARS;
    starCount = Math.max(20, Math.min(n, cap));
    for (var i = 0; i < starCount; i++) {
      var s = stars[i];
      var d = i % 10 < 5 ? 0 : (i % 10 < 8 ? 1 : 2); // 50% far, 30% mid, 20% near
      s.depth = d;
      s.x = Math.random() * w;
      s.y = Math.random() * h;
      s.r = d === 0 ? 0.4 + Math.random() * 0.4 : (d === 1 ? 0.7 + Math.random() * 0.5 : 1.1 + Math.random() * 0.9);
      s.base = d === 0 ? 0.25 + Math.random() * 0.2 : (d === 1 ? 0.4 + Math.random() * 0.3 : 0.65 + Math.random() * 0.3);
      s.phase = Math.random() * TAU;
      s.speed = (0.6 + Math.random() * 1.6) * (d + 1) * 0.6; // twinkle speed (rad/s)
      s.tint = TINTS[(Math.random() * TINTS.length) | 0];
      s.px = s.x; s.py = s.y;
    }
  }

  // ---------- Spiral galaxy dust ----------
  var DUST = 120;
  var dust = [];
  for (var j = 0; j < DUST; j++) { dust.push({ a: 0, r: 0, size: 1, alpha: 0.1, tint: "165,180,255" }); }
  var dustRot = 0;

  function initDust() {
    // 2-arm logarithmic spiral: r = a * e^(b*theta)
    for (var k = 0; k < DUST; k++) {
      var d = dust[k];
      var arm = k % 2;
      var t = Math.random() * 4.2;                       // angle along the arm
      d.a = t + arm * Math.PI + (Math.random() - 0.5) * 0.35;
      d.r = 8 * Math.exp(0.42 * t) * (0.9 + Math.random() * 0.2);
      d.size = 0.6 + Math.random() * 1.2;
      d.alpha = 0.06 + Math.random() * 0.17;             // always <= 0.23
      d.tint = Math.random() < 0.5 ? "139,92,246" : (Math.random() < 0.5 ? "34,211,238" : "165,180,255");
    }
  }

  // ---------- Pointer / parallax ----------
  var tx = 0, ty = 0;       // target offset (-1..1)
  var ox = 0, oy = 0;       // eased offset
  var mx = 0, my = 0;       // pointer position in px
  var pointerIn = false;
  var constAlpha = 0;       // fades constellation lines in/out
  var nearIdx = new Array(8), nearDist = new Array(8);

  // ---------- Particles (pool) ----------
  var POOL = 72;
  var parts = [];
  for (var p = 0; p < POOL; p++) { parts.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 700, size: 2, col: "255,255,255" }); }
  var PCOLS = ["255,255,255", "139,92,246", "34,211,238"];
  var partCursor = 0;

  // ---------- Effects: warp, pulse, shooting star ----------
  var warpT = -1, warpDur = 1100;      // warpT < 0 means inactive
  var pulseT = -1;
  var shoot = { on: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, len: 120 };
  var shootWait = 4 + Math.random() * 4; // seconds until next shooting star

  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  // ---------- Setup / resize ----------
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth || document.documentElement.clientWidth || 800;
    h = window.innerHeight || document.documentElement.clientHeight || 600;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    initStars();
    initDust();
    if (reduced) { drawStatic(); }
  }

  var resizeTimer = 0;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 100);
  });

  // ---------- Drawing ----------
  function drawStars(time, warpAmt, prevWarpAmt) {
    var cx = w / 2, cy = h / 2;
    var maxR = Math.sqrt(cx * cx + cy * cy);
    for (var i = 0; i < starCount; i++) {
      var s = stars[i];
      var shift = PARALLAX[s.depth];
      var x = s.x + ox * shift;
      var y = s.y + oy * shift;
      var tw = reduced ? 1 : 0.65 + 0.35 * Math.sin(time * s.speed + s.phase);
      var a = s.base * tw;
      if (warpAmt > 0.001) {
        // radial streak: from previous to current radial position
        var dx = x - cx, dy = y - cy;
        var f = 1 + (s.depth + 1) * 0.9;
        var k1 = 1 + prevWarpAmt * f, k2 = 1 + warpAmt * f;
        var x1 = cx + dx * k1, y1 = cy + dy * k1;
        var x2 = cx + dx * k2, y2 = cy + dy * k2;
        // extend the tail so streaks stay visible even at low speed
        var tail = 0.25 * warpAmt * f;
        var x0 = cx + dx * (k1 - tail), y0 = cy + dy * (k1 - tail);
        ctx.strokeStyle = "rgba(" + s.tint + "," + Math.min(1, a + warpAmt * 0.5) + ")";
        ctx.lineWidth = s.r * (0.8 + warpAmt * 0.8);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        void x1; void y1; void maxR;
      } else {
        ctx.fillStyle = "rgba(" + s.tint + "," + a + ")";
        ctx.beginPath();
        ctx.arc(x, y, s.r, 0, TAU);
        ctx.fill();
        if (s.depth === 2 && a > 0.7) { // soft glow on bright near stars
          ctx.fillStyle = "rgba(" + s.tint + "," + (a * 0.12) + ")";
          ctx.beginPath();
          ctx.arc(x, y, s.r * 3.2, 0, TAU);
          ctx.fill();
        }
      }
    }
  }

  function drawDust() {
    var cx = w * 0.7 + ox * 4, cy = h * 0.35 + oy * 4;
    var scale = Math.min(w, h) / 520;
    for (var i = 0; i < DUST; i++) {
      var d = dust[i];
      var ang = d.a + dustRot;
      var x = cx + Math.cos(ang) * d.r * scale;
      var y = cy + Math.sin(ang) * d.r * scale * 0.6; // squash for a tilted disc
      ctx.fillStyle = "rgba(" + d.tint + "," + d.alpha + ")";
      ctx.beginPath();
      ctx.arc(x, y, d.size, 0, TAU);
      ctx.fill();
    }
  }

  function drawConstellation() {
    if (constAlpha < 0.01) { return; }
    var R = 110, found = 0, i, m;
    for (m = 0; m < 8; m++) { nearIdx[m] = -1; nearDist[m] = 1e9; }
    for (i = 0; i < starCount; i++) {
      var s = stars[i];
      var dx = s.x + ox * PARALLAX[s.depth] - mx;
      var dy = s.y + oy * PARALLAX[s.depth] - my;
      var dd = Math.sqrt(dx * dx + dy * dy);
      if (dd > R) { continue; }
      // insert into the sorted list of 8 nearest
      if (dd < nearDist[7]) {
        var pos = 7;
        while (pos > 0 && nearDist[pos - 1] > dd) {
          nearDist[pos] = nearDist[pos - 1]; nearIdx[pos] = nearIdx[pos - 1]; pos--;
        }
        nearDist[pos] = dd; nearIdx[pos] = i;
      }
    }
    ctx.lineWidth = 0.7;
    for (m = 0; m < 8; m++) {
      if (nearIdx[m] < 0) { break; }
      found++;
      var st = stars[nearIdx[m]];
      var sx = st.x + ox * PARALLAX[st.depth], sy = st.y + oy * PARALLAX[st.depth];
      var al = (1 - nearDist[m] / R) * 0.45 * constAlpha;
      ctx.strokeStyle = "rgba(139,92,246," + al + ")";
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(sx, sy); ctx.stroke();
      // also link to the next nearest star to form a chain
      if (m < 7 && nearIdx[m + 1] >= 0) {
        var s2 = stars[nearIdx[m + 1]];
        ctx.strokeStyle = "rgba(34,211,238," + (al * 0.7) + ")";
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(s2.x + ox * PARALLAX[s2.depth], s2.y + oy * PARALLAX[s2.depth]);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(255,255,255," + (al * 1.6) + ")";
      ctx.beginPath(); ctx.arc(sx, sy, st.r + 0.8, 0, TAU); ctx.fill();
    }
    void found;
  }

  function drawShoot(dt) {
    if (!shoot.on) {
      shootWait -= dt;
      if (shootWait <= 0) {
        // start a new shooting star on a random diagonal
        var fromLeft = Math.random() < 0.5;
        var speed = 700 + Math.random() * 400;
        var ang = (0.35 + Math.random() * 0.4); // downward angle in radians
        shoot.x = Math.random() * w * 0.7 + (fromLeft ? 0 : w * 0.3);
        shoot.y = Math.random() * h * 0.4;
        shoot.vx = Math.cos(ang) * speed * (fromLeft ? 1 : -1);
        shoot.vy = Math.sin(ang) * speed;
        shoot.life = 1;
        shoot.len = 90 + Math.random() * 70;
        shoot.on = true;
      }
      return;
    }
    shoot.x += shoot.vx * dt;
    shoot.y += shoot.vy * dt;
    shoot.life -= dt * 1.1;
    if (shoot.life <= 0 || shoot.x < -200 || shoot.x > w + 200 || shoot.y > h + 200) {
      shoot.on = false;
      shootWait = 6 + Math.random() * 6;
      return;
    }
    var sp = Math.sqrt(shoot.vx * shoot.vx + shoot.vy * shoot.vy);
    var tx2 = shoot.x - (shoot.vx / sp) * shoot.len;
    var ty2 = shoot.y - (shoot.vy / sp) * shoot.len;
    var g = ctx.createLinearGradient(shoot.x, shoot.y, tx2, ty2);
    var al = Math.max(0, Math.min(1, shoot.life * 1.5));
    g.addColorStop(0, "rgba(255,255,255," + al + ")");
    g.addColorStop(0.4, "rgba(139,92,246," + (al * 0.5) + ")");
    g.addColorStop(1, "rgba(34,211,238,0)");
    ctx.strokeStyle = g;
    ctx.lineWidth = 1.6;
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(shoot.x, shoot.y); ctx.lineTo(tx2, ty2); ctx.stroke();
  }

  function drawParticles(dt) {
    for (var i = 0; i < POOL; i++) {
      var q = parts[i];
      if (!q.on) { continue; }
      q.life += dt * 1000;
      if (q.life >= q.max) { q.on = false; continue; }
      var t = q.life / q.max;
      var drag = Math.pow(0.04, dt); // smooth slowdown, frame-rate independent
      q.vx *= drag; q.vy *= drag;
      q.x += q.vx * dt; q.y += q.vy * dt;
      ctx.fillStyle = "rgba(" + q.col + "," + (1 - t) + ")";
      ctx.beginPath();
      ctx.arc(q.x, q.y, q.size * (1 - t * 0.8), 0, TAU);
      ctx.fill();
    }
  }

  function drawPulse(dt) {
    if (pulseT < 0) { return; }
    pulseT += dt * 1000;
    var t = pulseT / 900;
    if (t >= 1) { pulseT = -1; return; }
    var e = 1 - Math.pow(1 - t, 3);
    var R = e * Math.max(w, h) * 0.55;
    var al = (1 - t) * 0.5;
    var g = ctx.createLinearGradient(w / 2 - R, h / 2 - R, w / 2 + R, h / 2 + R);
    g.addColorStop(0, "rgba(139,92,246," + al + ")");
    g.addColorStop(1, "rgba(34,211,238," + al + ")");
    ctx.strokeStyle = g;
    ctx.lineWidth = 2 + (1 - t) * 6;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, Math.max(1, R), 0, TAU); ctx.stroke();
  }

  // One static frame for reduced-motion users
  function drawStatic() {
    ctx.clearRect(0, 0, w, h);
    drawDust();
    drawStars(0, 0, 0);
  }

  // ---------- Main loop ----------
  var last = 0, time = 0, rafId = 0, running = false;
  var prevWarp = 0;

  function frame(now) {
    rafId = 0;
    if (!running) { return; }
    var dt = last ? (now - last) / 1000 : 0.016;
    last = now;
    if (dt > 0.05) { dt = 0.05; } // clamp after tab resume / hiccups
    if (dt < 0) { dt = 0; }
    time += dt;

    // ease parallax offset toward the pointer (frame-rate independent)
    var k = 1 - Math.pow(0.001, dt);
    ox += (tx - ox) * k;
    oy += (ty - oy) * k;
    constAlpha += ((pointerIn ? 1 : 0) - constAlpha) * (1 - Math.pow(0.002, dt));
    dustRot += dt * 0.02;

    // warp progress: 0 -> 1 -> 0 using a smooth bell curve
    var warpAmt = 0, flash = 0;
    if (warpT >= 0) {
      warpT += dt * 1000;
      var u = warpT / warpDur;
      if (u >= 1) { warpT = -1; }
      else {
        warpAmt = Math.sin(Math.PI * ease(u));
        flash = Math.max(0, 1 - Math.abs(u - 0.5) * 5) * 0.12;
      }
    }

    ctx.clearRect(0, 0, w, h);
    drawDust();
    drawStars(time, warpAmt, prevWarp);
    prevWarp = warpAmt;
    if (flash > 0) {
      var fg = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.6);
      fg.addColorStop(0, "rgba(200,210,255," + flash + ")");
      fg.addColorStop(1, "rgba(200,210,255,0)");
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, w, h);
    }
    if (warpAmt < 0.05) { drawConstellation(); }
    drawShoot(dt);
    drawParticles(dt);
    drawPulse(dt);

    rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (running || reduced) { return; }
    running = true;
    last = 0;
    rafId = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { stop(); } else { start(); }
  });

  // ---------- Input ----------
  window.addEventListener("pointermove", function (e) {
    mx = e.clientX; my = e.clientY;
    tx = (mx / w - 0.5) * 2;
    ty = (my / h - 0.5) * 2;
    pointerIn = true;
  }, { passive: true });
  document.documentElement.addEventListener("mouseleave", function () { pointerIn = false; });
  window.addEventListener("blur", function () { pointerIn = false; });
  window.addEventListener("pointerup", function (e) {
    if (e.pointerType === "touch") { pointerIn = false; } // no hover on touch
  }, { passive: true });

  // ---------- Public API ----------
  function burst(x, y) {
    if (reduced || typeof x !== "number" || typeof y !== "number") { return; }
    for (var n = 0; n < 18; n++) {
      var q = parts[partCursor];
      partCursor = (partCursor + 1) % POOL;
      var ang = (n / 18) * TAU + Math.random() * 0.5;
      var sp = 80 + Math.random() * 190;
      q.on = true; q.x = x; q.y = y;
      q.vx = Math.cos(ang) * sp; q.vy = Math.sin(ang) * sp;
      q.life = 0; q.max = 550 + Math.random() * 250;
      q.size = 1 + Math.random() * 1.8;
      q.col = PCOLS[(Math.random() * 3) | 0];
    }
  }

  api.warp = function (durationMs) {
    if (reduced) { return; }
    var d = Number(durationMs);
    warpDur = d > 100 ? d : 1100;
    warpT = 0;
    prevWarp = 0;
  };
  api.burst = burst;
  api.pulse = function () {
    if (reduced) { return; }
    pulseT = 0;
  };

  window.addEventListener("pointerdown", function (e) { burst(e.clientX, e.clientY); }, { passive: true });

  // React if the user toggles reduced motion while the page is open
  if (reduceMq && reduceMq.addEventListener) {
    reduceMq.addEventListener("change", function (e) {
      reduced = e.matches;
      if (reduced) { stop(); drawStatic(); } else { start(); }
    });
  }

  // ---------- Go ----------
  resize();
  if (reduced) { drawStatic(); } else if (!document.hidden) { start(); }
})();
