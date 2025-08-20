(function () {
  "use strict";

  // Configuration for canvas drawing parameters
  const drawingConfig = {
    scaleFactorMin: 1.1,
    scaleFactorMax: 2.0,
    scaleFactorDivisor: 700,
    fontBaseSmall: 12,
    fontBaseLarge: 14,
    paddingLeft: 70,
    paddingRight: 48,
    paddingBottom: 100,
    cameraIconOffsetY: 34,
    cameraBodyWidth: 60,
    cameraBodyHeight: 48,
    cameraBodyRadius: 7,
    cameraLensOffsetX: 30,
    cameraLensOffsetY: 12,
    cameraLensWidth: 20,
    cameraLensHeight: 24,
    cameraLensRadius: 3.5,
    subjectMarkerTop: 56,
    subjectMarkerBottom: 12,
    subjectHeadY: 66,
    subjectHeadRadius: 7,
    focusMarkerTop: 32,
    focusHeadY: 36,
    focusHeadRadius: 4.5,
    backgroundLineTop: 90,
    backgroundLabelY: 96,
    dofBarOffsetY: 10,
    dofBarHeight: 8,
    dofPortionOffsetY: 12,
    dofPortionHeight: 6,
    labelLaneHeight: 18,
    labelLane1OffsetY: 22,
    arrowEdgeOffset: 48,
  };

  const els = {
    focal: document.getElementById("focal"),
    focalRange: document.getElementById("focalRange"),
    aperture: document.getElementById("aperture"),
    apertureRange: document.getElementById("apertureRange"),
    distance: document.getElementById("distance"),
    distanceRange: document.getElementById("distanceRange"),
    subject: document.getElementById("subject"),
    subjectRange: document.getElementById("subjectRange"),
    coc: document.getElementById("coc"),
    cocRange: document.getElementById("cocRange"),
    backdrop: document.getElementById("backdrop"),
    backdropRange: document.getElementById("backdropRange"),
    viewMax: document.getElementById("viewMax"),
    viewMaxRange: document.getElementById("viewMaxRange"),
    viz: document.getElementById("viz"),
    out: document.getElementById("readouts"),
    preset645: document.getElementById("preset645"),
    presetFF: document.getElementById("presetFF"),
    reset: document.getElementById("reset"),
    fit: document.getElementById("fit"),
  };

  // === helpers & math ===
  function cm(v) {
    return Math.round(v * 100) / 100;
  }
  function mm(v) {
    return Math.round(v * 1000) / 1000;
  }
  function formatM(x) {
    if (!isFinite(x)) return "∞";
    if (x >= 1000) return cm(x / 1000) + " км";
    if (x >= 10) return cm(x) + " м";
    return mm(x) + " м";
  }

  function computeDOF(f_mm, N, c_mm, s_m) {
    const s_mm = s_m * 1000;
    const H_mm = (f_mm * f_mm) / (N * c_mm) + f_mm; // гиперфокал от объектива
    const near_mm = (H_mm * s_mm) / (H_mm + (s_mm - f_mm));
    let far_mm;
    if (s_mm >= H_mm) {
      far_mm = Infinity;
    } else {
      far_mm = (H_mm * s_mm) / (H_mm - (s_mm - f_mm));
    }
    return {
      H_m: H_mm / 1000,
      near_m: near_mm / 1000,
      far_m: far_mm === Infinity ? Infinity : far_mm / 1000,
    };
  }

  function fitCanvasToCSS(canvas) {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(360, Math.floor(rect.width * dpr));
    const h = Math.max(260, Math.floor(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    return { W: w, H: h, dpr };
  }

  function pill(ctx, x, y, text, font, align = "center") {
    ctx.font = font;
    const metrics = ctx.measureText(text);
    const w = Math.ceil(metrics.width) + 16,
      h = Math.ceil(parseInt(font)) + 10;
    const rx = align === "right" ? x - w : align === "left" ? x : x - w / 2;
    const ry = y - h / 2;
    ctx.beginPath();
    const r = 8;
    ctx.moveTo(rx + r, ry);
    ctx.lineTo(rx + w - r, ry);
    ctx.quadraticCurveTo(rx + w, ry, rx + w, ry + r);
    ctx.lineTo(rx + w, ry + h - r);
    ctx.quadraticCurveTo(rx + w, ry + h, rx + w - r, ry + h);
    ctx.lineTo(rx + r, ry + h);
    ctx.quadraticCurveTo(rx, ry + h, rx, ry + h - r);
    ctx.lineTo(rx, ry + r);
    ctx.quadraticCurveTo(rx, ry, rx + r, ry);
    ctx.closePath();
    ctx.fillStyle = "rgba(14,20,29,0.92)";
    ctx.fill();
    ctx.strokeStyle = "rgba(42,52,69,0.95)";
    ctx.stroke();
    ctx.fillStyle = "#d7e2fb";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, rx + w / 2, ry + h / 2);
  }

  function redraw() {
    const f = +els.focal.value || 75; // мм
    const N = +els.aperture.value || 8; // f/N
    const s = +els.distance.value || 10; // фокус, м
    const obj = +els.subject.value || s; // объект, м (независимо)
    const c = +els.coc.value || 0.05; // мм
    const bg = +els.backdrop.value || 30; // м
    const viewMax = Math.max(2, +els.viewMax.value || 40);

    const { W, H } = fitCanvasToCSS(els.viz);
    const ctx = els.viz.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const cfg = drawingConfig;
    const sf = Math.max(
      cfg.scaleFactorMin,
      Math.min(cfg.scaleFactorMax, Math.sqrt(W * H) / cfg.scaleFactorDivisor),
    );
    const f12 = `${Math.round(cfg.fontBaseSmall * sf)}px system-ui`;
    const f14 = `${Math.round(cfg.fontBaseLarge * sf)}px system-ui`;

    const { H_m, near_m, far_m } = computeDOF(f, N, c, s);
    const front = Math.max(0, s - near_m);
    const total = isFinite(far_m) ? far_m - near_m : Infinity;
    const frontPct = isFinite(total) ? front / total : 1 / 3;

    const padL = cfg.paddingLeft * sf,
      padR = cfg.paddingRight * sf,
      baseY = H - cfg.paddingBottom * sf;
    const usable = Math.max(10, W - padL - padR);
    const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
    const xFor = (d_m) => padL + clamp((d_m / viewMax) * usable, 0, usable);

    ctx.strokeStyle = "#263044";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padL, baseY);
    ctx.lineTo(W - padR, baseY);
    ctx.stroke();

    const camX = xFor(0),
      camY = baseY - cfg.cameraIconOffsetY * sf;
    ctx.fillStyle = "#1b2535";
    ctx.strokeStyle = "#2a3445";
    ctx.lineWidth = 2;
    (function () {
      const bw = cfg.cameraBodyWidth * sf,
        bh = cfg.cameraBodyHeight * sf,
        br = cfg.cameraBodyRadius * sf;
      const bx = camX - bw / 2,
        by = camY - bh / 2;
      ctx.beginPath();
      ctx.moveTo(bx + br, by);
      ctx.lineTo(bx + bw - br, by);
      ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + br);
      ctx.lineTo(bx + bw, by + bh - br);
      ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - br, by + bh);
      ctx.lineTo(bx + br, by + bh);
      ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - br);
      ctx.lineTo(bx, by + br);
      ctx.quadraticCurveTo(bx, by, bx + br, by);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const lx = camX + cfg.cameraLensOffsetX * sf,
        ly = camY - cfg.cameraLensOffsetY * sf,
        lw = cfg.cameraLensWidth * sf,
        lh = cfg.cameraLensHeight * sf,
        lr = cfg.cameraLensRadius * sf;
      ctx.beginPath();
      ctx.moveTo(lx + lr, ly);
      ctx.lineTo(lx + lw - lr, ly);
      ctx.quadraticCurveTo(lx + lw, ly, lx + lw, ly + lr);
      ctx.lineTo(lx + lw, ly + lh - lr);
      ctx.quadraticCurveTo(lx + lw, ly + lh, lx + lw - lr, ly + lh);
      ctx.lineTo(lx + lr, ly + lh);
      ctx.quadraticCurveTo(lx, ly + lh, lx, ly + lh - lr);
      ctx.lineTo(lx, ly + lr);
      ctx.quadraticCurveTo(lx, ly, lx + lr, ly);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#6ad1ff";
      ctx.fillRect(camX + 30 * sf, camY - 3 * sf, 20 * sf, 5 * sf);
    })();
    pill(ctx, camX, camY - 30 * sf, "Камера", f14);

    const sX = xFor(s);
    const objX = xFor(obj);
    ctx.strokeStyle = "#5b6f8e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(objX, baseY - cfg.subjectMarkerTop * sf);
    ctx.lineTo(objX, baseY - cfg.subjectMarkerBottom * sf);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(
      objX,
      baseY - cfg.subjectHeadY * sf,
      cfg.subjectHeadRadius * sf,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    pill(ctx, objX, baseY - 74 * sf, "Объект", f14);

    ctx.strokeStyle = "#6ad1ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sX, baseY - cfg.focusMarkerTop * sf);
    ctx.lineTo(sX, baseY);
    ctx.stroke();
    ctx.fillStyle = "#6ad1ff";
    ctx.beginPath();
    ctx.arc(
      sX,
      baseY - cfg.focusHeadY * sf,
      cfg.focusHeadRadius * sf,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    pill(ctx, sX, baseY - 44 * sf, "Фокус", f14);

    const bgX = xFor(bg);
    ctx.strokeStyle = "#c8ced9";
    ctx.setLineDash([10 * sf, 6 * sf]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bgX, baseY - cfg.backgroundLineTop * sf);
    ctx.lineTo(bgX, baseY);
    ctx.stroke();
    ctx.setLineDash([]);
    pill(ctx, bgX, baseY - cfg.backgroundLabelY * sf, "Фон", f14);

    const nearX = xFor(Math.max(0, near_m));
    const farX = isFinite(far_m) ? xFor(far_m) : xFor(viewMax);
    const barY = baseY - cfg.dofBarOffsetY * sf,
      barH = cfg.dofBarHeight * sf;
    const grad = ctx.createLinearGradient(nearX, 0, farX, 0);
    grad.addColorStop(0, "rgba(156,255,194,0.7)");
    grad.addColorStop(1, "rgba(106,209,255,0.7)");
    ctx.fillStyle = grad;
    ctx.fillRect(nearX, barY, Math.max(2 * sf, farX - nearX), barH);

    const totalX = Math.max(2, farX - nearX);
    const frontX = totalX * frontPct;
    ctx.fillStyle = "rgba(156,255,194,0.9)";
    ctx.fillRect(
      nearX,
      barY + cfg.dofPortionOffsetY * sf,
      Math.max(1, frontX),
      cfg.dofPortionHeight * sf,
    );
    ctx.fillStyle = "rgba(106,209,255,0.9)";
    ctx.fillRect(
      nearX + frontX,
      barY + cfg.dofPortionOffsetY * sf,
      Math.max(1, totalX - frontX),
      cfg.dofPortionHeight * sf,
    );

    const laneH = cfg.labelLaneHeight * sf;
    const lane1 = baseY + cfg.labelLane1OffsetY * sf;
    const lane2 = lane1 + laneH;
    const lane3 = lane2 + laneH;
    const lane4 = lane3 + laneH;
    pill(ctx, nearX, lane1, `ближн. ${formatM(near_m)}`, f14);
    pill(ctx, sX, lane2, `фокус ${formatM(s)}`, f14);
    pill(
      ctx,
      isFinite(far_m) ? farX : xFor(viewMax),
      lane3,
      isFinite(far_m) ? `дальн. ${formatM(far_m)}` : "дальн. ∞",
      f14,
    );
    pill(
      ctx,
      xFor(Math.min(H_m, viewMax - 1)),
      lane4,
      `H ${formatM(H_m)}`,
      f14,
    );

    const edgeR = W - cfg.arrowEdgeOffset * sf;
    function arrow(up = true) {
      ctx.fillStyle = "#4a607f";
      ctx.beginPath();
      if (up) {
        ctx.moveTo(edgeR - 6 * sf, baseY - 40 * sf);
        ctx.lineTo(edgeR + 6 * sf, baseY - 40 * sf);
        ctx.lineTo(edgeR, baseY - 52 * sf);
      } else {
        ctx.moveTo(edgeR - 6 * sf, baseY - 40 * sf);
        ctx.lineTo(edgeR + 6 * sf, baseY - 40 * sf);
        ctx.lineTo(edgeR, baseY - 28 * sf);
      }
      ctx.closePath();
      ctx.fill();
    }
    if (s > viewMax) arrow(true);
    if (near_m > viewMax || (isFinite(far_m) && far_m > viewMax)) arrow(false);

    const pctFront = Math.round(
      (isFinite(total) ? front / total : 1 / 3) * 100,
    );
    const pctBack = 100 - pctFront;
    els.out.innerHTML = `
         <div><b>Гиперфокал H:</b> ${formatM(H_m)}</div>
         <div><b>Ближняя граница:</b> ${formatM(near_m)}</div>
         <div><b>Дальняя граница:</b> ${isFinite(far_m) ? formatM(far_m) : "∞"}</div>
         <div><b>Общая ГРИП:</b> ${isFinite(total) ? formatM(total) : "от ближней до ∞"}</div>
         <div><b>Доля ГРИП:</b> ${pctFront}% перед / ${pctBack}% за</div>`;
  }

  // wiring
  const apertureStops = [2.8, 4, 5.6, 8, 11, 16, 22, 32];

  function bindPair(a, b) {
    a.addEventListener("input", () => {
      b.value = a.value;
      redraw();
    });
    b.addEventListener("input", () => {
      a.value = b.value;
      redraw();
    });
  }
  bindPair(els.distance, els.distanceRange);
  bindPair(els.subject, els.subjectRange);
  bindPair(els.viewMax, els.viewMaxRange);
  bindPair(els.focal, els.focalRange);
  bindPair(els.coc, els.cocRange);
  bindPair(els.backdrop, els.backdropRange);

  // Special handling for aperture slider
  els.apertureRange.addEventListener("input", () => {
    const index = parseInt(els.apertureRange.value, 10);
    els.aperture.value = apertureStops[index] || apertureStops[0];
    redraw();
  });

  els.aperture.addEventListener("input", () => {
    const val = parseFloat(els.aperture.value);
    // Find the index of the stop closest to the entered value
    const closestIndex = apertureStops.reduce((closest, current, index) => {
      const diffCurrent = Math.abs(current - val);
      const diffClosest = Math.abs(apertureStops[closest] - val);
      return diffCurrent < diffClosest ? index : closest;
    }, 0);
    els.apertureRange.value = closestIndex;
    redraw();
  });

  els.preset645.addEventListener("click", () => {
    els.coc.value = 0.05;
    els.cocRange.value = 0.05;
    redraw();
  });
  els.presetFF.addEventListener("click", () => {
    els.coc.value = 0.03;
    els.cocRange.value = 0.03;
    redraw();
  });
  els.fit.addEventListener("click", () => {
    const f = +els.focal.value || 75,
      N = +els.aperture.value || 8,
      c = +els.coc.value || 0.05;
    const s = +els.distance.value || 10,
      obj = +els.subject.value || s,
      bg = +els.backdrop.value || 30;
    const { far_m } = computeDOF(f, N, c, s);
    let vm = Math.max(bg, obj * 1.5, (isFinite(far_m) ? far_m : s * 3) * 1.1);
    els.viewMax.value = Math.round(vm);
    els.viewMaxRange.value = els.viewMax.value;
    redraw();
  });
  els.reset.addEventListener("click", () => {
    els.focal.value = 75;
    els.focalRange.value = 75;
    els.aperture.value = 8;
    els.apertureRange.value = 3; // Corresponds to f/8
    els.distance.value = 10;
    els.distanceRange.value = 10;
    els.subject.value = 10;
    els.subjectRange.value = 10;
    els.coc.value = 0.05;
    els.cocRange.value = 0.05;
    els.backdrop.value = 30;
    els.backdropRange.value = 30;
    els.viewMax.value = 40;
    els.viewMaxRange.value = 40;
    redraw();
  });

  // Initial setup
  const ro = new ResizeObserver(() => redraw());
  ro.observe(document.querySelector(".canvasWrap"));
  window.addEventListener("orientationchange", redraw);

  // Initial draw
  redraw();

  // PWA Service Worker registration
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js").then(
        (registration) => {
          console.log(
            "ServiceWorker registration successful with scope: ",
            registration.scope,
          );
        },
        (err) => {
          console.log("ServiceWorker registration failed: ", err);
        },
      );
    });
  }
})();
