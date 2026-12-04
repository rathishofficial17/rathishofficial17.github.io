(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const still = /[?&]still\b/.test(location.search); // single frame (for screenshots)

  /* =========================================================
     Dotted globe: real land dots, arcs from Coimbatore to
     cloud regions, travelling pulses, drag to rotate
     ========================================================= */
  const cv = document.getElementById("globe");
  if (cv) {
    const ctx = cv.getContext("2d");
    const D2R = Math.PI / 180;
    const HOME = { name: "Coimbatore", lat: 11.0, lon: 76.96 };
    const REGIONS = [
      { name: "Mumbai", lat: 19.08, lon: 72.88 },
      { name: "Singapore", lat: 1.35, lon: 103.82 },
      { name: "Frankfurt", lat: 50.11, lon: 8.68 },
      { name: "London", lat: 51.51, lon: -0.13 },
      { name: "N. Virginia", lat: 38.9, lon: -77.4 },
      { name: "Tokyo", lat: 35.68, lon: 139.69 },
      { name: "Sydney", lat: -33.87, lon: 151.21 },
      { name: "São Paulo", lat: -23.55, lon: -46.63 },
    ];
    const vec = (lat, lon) => { const a = lat * D2R, b = lon * D2R; return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)]; };

    let dots = new Float32Array(0);
    const fib = () => { // fallback: evenly spread sphere
      const n = 3200, out = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), t = i * 2.39996;
        out.set([Math.cos(t) * r, y, Math.sin(t) * r], i * 3);
      }
      return out;
    };
    fetch("assets/land-dots.json").then((r) => r.json()).then((flat) => {
      const out = new Float32Array((flat.length / 2) * 3);
      for (let i = 0; i < flat.length; i += 2) out.set(vec(flat[i], flat[i + 1]), (i / 2) * 3);
      dots = out; if (still || reduce) draw(performance.now());
    }).catch(() => { dots = fib(); });

    // great-circle arcs lifted above the surface
    const arcs = REGIONS.map((reg, k) => {
      const a = vec(HOME.lat, HOME.lon), b = vec(reg.lat, reg.lon);
      const dot = Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]), om = Math.acos(dot), so = Math.sin(om) || 1;
      const lift = 0.06 + om * 0.16, N = 48, pts = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N, s1 = Math.sin((1 - t) * om) / so, s2 = Math.sin(t * om) / so, h = 1 + lift * Math.sin(Math.PI * t);
        pts.push([(a[0] * s1 + b[0] * s2) * h, (a[1] * s1 + b[1] * s2) * h, (a[2] * s1 + b[2] * s2) * h]);
      }
      return { pts, reg, off: k * 0.37, speed: 0.11 + (k % 3) * 0.03, end: b };
    });
    const homeV = vec(HOME.lat, HOME.lon);

    let W = 0, R = 0, cx = 0, cy = 0, dpr = 1;
    const size = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      W = cv.clientWidth; cv.width = cv.height = Math.round(W * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cx = cy = W / 2; R = W * 0.4;
    };
    size(); addEventListener("resize", () => { size(); if (still || reduce) draw(performance.now()); });

    // start facing India
    let rotY = -HOME.lon * D2R - (innerWidth >= 1080 ? 0.95 : 0.75), tilt = 0.32, vel = 0, dragging = false, lastX = 0, lastT = 0;
    const AUTO = 0.0018;

    const proj = (v, sinY, cosY, sinX, cosX) => {
      const x = v[0] * cosY + v[2] * sinY, z0 = -v[0] * sinY + v[2] * cosY;
      const y = v[1] * cosX - z0 * sinX, z = v[1] * sinX + z0 * cosX;
      return [cx + x * R, cy - y * R, z];
    };

    function draw(now) {
      const sinY = Math.sin(rotY), cosY = Math.cos(rotY), sinX = Math.sin(tilt), cosX = Math.cos(tilt);
      ctx.clearRect(0, 0, W, W);

      // atmosphere
      const g = ctx.createRadialGradient(cx, cy, R * 0.86, cx, cy, R * 1.22);
      g.addColorStop(0, "rgba(192,132,252,0.10)"); g.addColorStop(0.35, "rgba(139,92,246,0.07)"); g.addColorStop(1, "rgba(139,92,246,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.22, 0, 7); ctx.fill();
      // sphere body
      const b = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
      b.addColorStop(0, "rgba(60,30,110,0.55)"); b.addColorStop(1, "rgba(12,6,30,0.85)");
      ctx.fillStyle = b; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
      ctx.strokeStyle = "rgba(200,160,255,0.18)"; ctx.lineWidth = 1; ctx.stroke();

      // land dots, bucketed by depth for fewer state changes
      const s = Math.max(1.1, R / 210);
      const buckets = [[], [], [], []];
      for (let i = 0; i < dots.length; i += 3) {
        const x = dots[i] * cosY + dots[i + 2] * sinY, z0 = -dots[i] * sinY + dots[i + 2] * cosY;
        const y = dots[i + 1] * cosX - z0 * sinX, z = dots[i + 1] * sinX + z0 * cosX;
        if (z < -0.05) continue;
        buckets[Math.min(3, Math.floor((z + 0.05) * 3.9))].push(cx + x * R, cy - y * R);
      }
      const alphas = [0.16, 0.34, 0.6, 0.92];
      buckets.forEach((bk, k) => {
        ctx.fillStyle = `rgba(214,190,255,${alphas[k]})`;
        for (let j = 0; j < bk.length; j += 2) ctx.fillRect(bk[j] - s / 2, bk[j + 1] - s / 2, s, s);
      });

      // arcs + pulses
      const t = now / 1000;
      ctx.lineCap = "round";
      arcs.forEach((a) => {
        const P = a.pts.map((p) => proj(p, sinY, cosY, sinX, cosX));
        for (let i = 1; i < P.length; i++) {
          const z = (P[i][2] + P[i - 1][2]) / 2; if (z < 0) continue;
          ctx.strokeStyle = `rgba(192,132,252,${0.12 + z * 0.4})`; ctx.lineWidth = 1.1;
          ctx.beginPath(); ctx.moveTo(P[i - 1][0], P[i - 1][1]); ctx.lineTo(P[i][0], P[i][1]); ctx.stroke();
        }
        // travelling pulse with a short tail
        const head = ((t * a.speed + a.off) % 1) * (P.length - 1);
        for (let k = 0; k < 6; k++) {
          const idx = Math.floor(head - k * 1.2); if (idx < 0) break;
          const p = P[idx]; if (p[2] < 0) continue;
          ctx.fillStyle = `rgba(255,255,255,${(1 - k / 6) * 0.95})`;
          ctx.beginPath(); ctx.arc(p[0], p[1], 2.2 - k * 0.25, 0, 7); ctx.fill();
        }
        // region marker
        const e = proj(a.end, sinY, cosY, sinX, cosX);
        if (e[2] > 0) {
          const pr = (t * 0.8 + a.off) % 1;
          ctx.strokeStyle = `rgba(139,92,246,${0.7 * (1 - pr) * e[2]})`; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(e[0], e[1], 3 + pr * 10, 0, 7); ctx.stroke();
          ctx.fillStyle = `rgba(240,190,255,${0.5 + e[2] * 0.5})`; ctx.beginPath(); ctx.arc(e[0], e[1], 2.4, 0, 7); ctx.fill();
        }
      });

      // home: Coimbatore
      const h = proj(homeV, sinY, cosY, sinX, cosX);
      if (h[2] > 0) {
        const pr = (t * 0.6) % 1;
        ctx.strokeStyle = `rgba(192,132,252,${0.9 * (1 - pr)})`; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(h[0], h[1], 4 + pr * 16, 0, 7); ctx.stroke();
        ctx.fillStyle = "#c084fc"; ctx.shadowColor = "#c084fc"; ctx.shadowBlur = 14;
        ctx.beginPath(); ctx.arc(h[0], h[1], 4, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
        ctx.font = `500 ${Math.max(11, R / 26)}px "JetBrains Mono", monospace`; ctx.fillStyle = `rgba(250,240,255,${0.4 + h[2] * 0.6})`;
        ctx.fillText("Coimbatore", h[0] + 10, h[1] - 8);
      }
    }

    let visible = true, raf = 0;
    const loop = (now) => {
      raf = 0;
      if (!dragging) { rotY += AUTO + vel; vel *= 0.94; }
      draw(now);
      if (visible) raf = requestAnimationFrame(loop);
    };
    if (still || reduce) draw(performance.now());
    else {
      new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) raf = requestAnimationFrame(loop); }).observe(cv);
      raf = requestAnimationFrame(loop);
    }

    // drag to rotate (horizontal), page still scrolls vertically on touch
    cv.addEventListener("pointerdown", (e) => { dragging = true; lastX = e.clientX; lastT = performance.now(); cv.setPointerCapture(e.pointerId); });
    cv.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX, now = performance.now();
      rotY += dx * 0.006; vel = (dx * 0.006) / Math.max(1, (now - lastT) / 16);
      lastX = e.clientX; lastT = now;
      if (still || reduce) draw(now);
    });
    const end = () => { dragging = false; vel = Math.max(-0.05, Math.min(0.05, vel)); };
    cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  }

  /* ---------- Hero entrance + scroll reveal ---------- */
  const groups = new Map();
  document.querySelectorAll("[data-rise]").forEach((el) => {
    const p = el.parentElement, k = groups.get(p) || 0; groups.set(p, k + 1);
    el.style.setProperty("--d", Math.min(k, 6) * 110 + "ms");
  });
  const count = (el) => {
    if (el.dataset.done) return; el.dataset.done = 1;
    const end = +el.dataset.count, suf = el.dataset.suffix || "";
    if (reduce || still) { el.textContent = end + suf; return; }
    const t0 = performance.now(), dur = 1600;
    const tick = (t) => { const p = Math.min((t - t0) / dur, 1); el.textContent = Math.round(end * (1 - Math.pow(1 - p, 4))) + suf; if (p < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  };
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add("in");
    e.target.querySelectorAll("[data-count]").forEach(count);
    io.unobserve(e.target);
  }), { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });
  document.querySelectorAll("[data-rise]").forEach((el) => io.observe(el));

  /* ---------- Header, scroll-linked globe, nav state ---------- */
  const hdr = document.querySelector(".hdr"), gw = document.querySelector(".globe-wrap");
  let tick = false;
  const onScroll = () => {
    tick = false;
    hdr.classList.toggle("solid", scrollY > 40);
    if (gw && !reduce && scrollY < innerHeight * 1.2) gw.style.setProperty("--sy", scrollY.toFixed(0));
  };
  addEventListener("scroll", () => { if (!tick) { tick = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();
  const navLinks = [...document.querySelectorAll(".hdr-nav a")];
  const secIO = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) navLinks.forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + e.target.id));
  }), { rootMargin: "-45% 0px -50% 0px" });
  document.querySelectorAll("section[id]").forEach((s) => secIO.observe(s));

  /* ---------- Mobile menu ---------- */
  const btn = document.querySelector(".menu-btn"), menu = document.getElementById("menu");
  const setMenu = (open) => { btn.setAttribute("aria-expanded", open); menu.hidden = !open; document.body.style.overflow = open ? "hidden" : ""; };
  btn.addEventListener("click", () => setMenu(menu.hidden));
  menu.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) setMenu(false); });

  /* ---------- Tile spotlight ---------- */
  document.querySelectorAll(".tile, .repo").forEach((c) => c.addEventListener("pointermove", (e) => {
    const r = c.getBoundingClientRect();
    c.style.setProperty("--mx", e.clientX - r.left + "px"); c.style.setProperty("--my", e.clientY - r.top + "px");
  }));

  /* ---------- Copy email ---------- */
  document.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
    const t = b.querySelector(".copy-t"), txt = b.dataset.copy;
    try { await navigator.clipboard.writeText(txt); }
    catch { const ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
    b.classList.add("done"); t.textContent = "Copied ✓";
    setTimeout(() => { b.classList.remove("done"); t.textContent = "Copy email"; }, 2200);
  }));

  /* ---------- Entrance trigger ---------- */
  const ready = () => document.body.classList.add("ready");
  if (still || reduce) ready();
  else { const im = document.querySelector(".person img"); const go = () => requestAnimationFrame(() => requestAnimationFrame(ready));
    if (im && !im.complete) { im.addEventListener("load", go, { once: true }); setTimeout(go, 1200); } else go(); }

  /* ---------- Scroll progress ---------- */
  const prog = document.querySelector(".progress");
  if (prog) {
    let pt = false;
    const up = () => { pt = false; const h = document.documentElement.scrollHeight - innerHeight; prog.style.setProperty("--p", h > 0 ? (scrollY / h).toFixed(4) : 0); };
    addEventListener("scroll", () => { if (!pt) { pt = true; requestAnimationFrame(up); } }, { passive: true }); up();
  }

  /* ---------- Cut-out: gentle parallax toward the mouse (desktop) ---------- */
  const person = document.querySelector(".person");
  if (person && !reduce && matchMedia("(hover:hover) and (pointer:fine)").matches) {
    const hero = document.querySelector(".hero");
    hero.addEventListener("pointermove", (e) => {
      person.style.setProperty("--px", ((e.clientX / innerWidth - 0.5) * -14).toFixed(1) + "px");
      person.style.setProperty("--py", ((e.clientY / innerHeight - 0.5) * -8).toFixed(1) + "px");
    });
    hero.addEventListener("pointerleave", () => { person.style.setProperty("--px", "0px"); person.style.setProperty("--py", "0px"); });
  }

  /* ---------- Migration carousel dots (phones) ---------- */
  const migs = document.querySelector(".migs"), dotsEl = document.querySelectorAll(".mig-dots i");
  if (migs && dotsEl.length) migs.addEventListener("scroll", () => {
    const cards = migs.children, mid = migs.scrollLeft + migs.clientWidth / 2;
    let best = 0, bd = Infinity;
    [...cards].forEach((c, i) => { const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = i; } });
    dotsEl.forEach((d, i) => d.classList.toggle("on", i === best));
  }, { passive: true });

  /* ---------- Clock + year ---------- */
  const clock = document.getElementById("clock");
  const upd = () => { clock.textContent = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }); };
  upd(); setInterval(upd, 30000);
  document.getElementById("yr").textContent = new Date().getFullYear();
})();
