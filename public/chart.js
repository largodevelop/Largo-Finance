// Линейный график — перенос lineChartDraw из Largo Rent Bot (ui/app.js):
// линия прорисовывается, точечная заливка проявляется, последняя/текущая точка пульсирует,
// наведение и стрелки показывают подсказку. Добавлено: значения ниже нуля (красная заливка).
(function () {
  "use strict";

  let seq = 0;

  // Сглаживание без выбросов (монотонная кривая Фрича — Карлсона): остаток скачет платежами,
  // и обычная кривая из Rent Bot рисовала бы «уши» выше и ниже настоящих значений.
  function smoothLinePath(points) {
    const n = points.length;
    if (!n) return "";
    if (n === 1) return `M ${points[0].x} ${points[0].y}`;
    const dx = [];
    const slope = [];
    for (let i = 0; i < n - 1; i += 1) {
      dx.push(points[i + 1].x - points[i].x);
      slope.push((points[i + 1].y - points[i].y) / (dx[i] || 1));
    }
    const m = [slope[0]];
    for (let i = 1; i < n - 1; i += 1) m.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2);
    m.push(slope[n - 2]);
    for (let i = 0; i < n - 1; i += 1) {
      if (slope[i] === 0) {
        m[i] = 0;
        m[i + 1] = 0;
        continue;
      }
      const a = m[i] / slope[i];
      const b = m[i + 1] / slope[i];
      const s = a * a + b * b;
      if (s > 9) {
        const t = 3 / Math.sqrt(s);
        m[i] = t * a * slope[i];
        m[i + 1] = t * b * slope[i];
      }
    }
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < n - 1; i += 1) {
      const p1 = points[i];
      const p2 = points[i + 1];
      const h = dx[i] / 3;
      d += ` C ${(p1.x + h).toFixed(2)} ${(p1.y + m[i] * h).toFixed(2)}, ${(p2.x - h).toFixed(2)} ${(p2.y - m[i + 1] * h).toFixed(2)}, ${p2.x} ${p2.y}`;
    }
    return d;
  }

  // Шаг деления — круглое число (1, 2, 2,5, 5 × 10ⁿ)
  function niceStep(span) {
    const raw = Math.max(1, span) / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    for (const step of [1, 2, 2.5, 5, 10]) if (raw <= step * mag) return step * mag;
    return 10 * mag;
  }

  function axisLabel(value) {
    const n = Math.round(value);
    const abs = Math.abs(n);
    const sign = n < 0 ? "−" : "";
    const short = (x) => String(x.toFixed(1)).replace(/\.0$/, "").replace(".", ",");
    if (abs >= 1000000) return `${sign}${short(abs / 1000000)} млн`;
    if (abs >= 1000) return `${sign}${short(abs / 1000)} тыс`;
    return `${sign}${abs}`;
  }

  function esc(text) {
    return String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  }

  function hover(box, idx) {
    const st = box.__lc;
    if (!st) return;
    st.hover = idx;
    const guide = box.querySelector(".lc-guide");
    const tip = box.querySelector(".lc-tip");
    if (!guide) return;
    if (idx < 0 || !st.pts[idx]) {
      guide.classList.remove("is-on");
      if (tip) tip.hidden = true;
      return;
    }
    const p = st.pts[idx];
    guide.classList.add("is-on");
    guide.style.transform = `translateX(${st.xs[idx]}px)`;
    guide.querySelector(".lc-hd").setAttribute("cy", st.yAt(p.val));
    if (!tip || !st.o.tip) return;
    tip.hidden = false;
    tip.innerHTML = st.o.tip(p);
    const width = tip.offsetWidth || 170;
    tip.style.left = `${Math.min(Math.max(st.xs[idx] - width / 2, 4), Math.max(4, st.W - width - 4))}px`;
    tip.style.top = `${st.padT}px`;
  }

  function bind(box) {
    if (box.__lcBound) return;
    box.__lcBound = true;
    const nearest = (event) => {
      const st = box.__lc;
      if (!st || !st.pts.length) return -1;
      const x = event.clientX - box.getBoundingClientRect().left;
      let best = 0;
      for (let i = 1; i < st.pts.length; i += 1) if (Math.abs(st.xs[i] - x) < Math.abs(st.xs[best] - x)) best = i;
      return best;
    };
    box.addEventListener("pointermove", (event) => {
      const idx = nearest(event);
      if (idx >= 0 && box.__lc && box.__lc.hover !== idx) hover(box, idx);
    });
    box.addEventListener("pointerleave", () => hover(box, -1));
    box.addEventListener("click", () => {
      const st = box.__lc;
      if (st && st.hover >= 0 && st.o.onPick) st.o.onPick(st.pts[st.hover]);
    });
    box.addEventListener("keydown", (event) => {
      const st = box.__lc;
      if (!st || !st.pts.length) return;
      const last = st.pts.length - 1;
      let next = st.hover;
      if (event.key === "ArrowLeft") next = st.hover < 0 ? 0 : Math.max(0, st.hover - 1);
      else if (event.key === "ArrowRight") next = st.hover < 0 ? 0 : Math.min(last, st.hover + 1);
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = last;
      else if (event.key === "Escape") next = -1;
      else return;
      event.preventDefault();
      hover(box, next);
    });
    box.addEventListener("blur", () => hover(box, -1));
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(() => {
        const st = box.__lc;
        if (!st) return;
        const w = Math.round(box.clientWidth || 0);
        const h = Math.round(box.clientHeight || 0);
        if (w && (Math.abs(w - st.W) > 2 || Math.abs(h - st.H) > 2)) draw(box, st.pts, st.o);
      }).observe(box);
    }
  }

  // pts: [{ key, label, val }]. o: animKey (смена — линия рисуется заново), tip(p) → html, onPick(p), ariaLabel
  function draw(box, pts, o = {}) {
    if (!box) return;
    const W = Math.max(280, Math.round(box.clientWidth || 600));
    const H = Math.max(140, Math.round(box.clientHeight || 220));
    const sig = JSON.stringify([W, H, pts.map((p) => [p.key, p.val])]);
    const sameData = box.__lcSig === sig;
    if (sameData && o.animKey === box.__animKey) return;
    box.__lcSig = sig;
    bind(box);
    if (!box.hasAttribute("tabindex")) {
      box.setAttribute("tabindex", "0");
      box.setAttribute("aria-label", o.ariaLabel || "График. Стрелки влево и вправо двигают линию по дням.");
    }
    const idp = box.__idp || (box.__idp = `lc${++seq}`);
    const padL = 46;
    const padR = 12;
    const padT = 16;
    const padB = 22;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const n = pts.length;
    const vals = pts.map((p) => p.val);
    const rawMax = Math.max(0, ...vals);
    const rawMin = Math.min(0, ...vals);
    const step = niceStep(rawMax - rawMin || 1);
    const maxVal = Math.max(step, Math.ceil(rawMax / step) * step);
    const minVal = Math.floor(rawMin / step) * step;
    const yAt = (v) => padT + plotH - ((v - minVal) / (maxVal - minVal)) * plotH;
    const xs = pts.map((_, i) => (n > 1 ? padL + (i * plotW) / (n - 1) : padL + plotW / 2));
    const zeroY = yAt(0);
    const line = smoothLinePath(pts.map((p, i) => ({ x: xs[i], y: yAt(p.val) })));
    const area = n ? `${line} L ${xs[n - 1]} ${zeroY} L ${xs[0]} ${zeroY} Z` : "";
    let grid = "";
    for (let v = minVal; v <= maxVal + step / 2; v += step) {
      const y = yAt(v);
      grid += `<line class="${v === 0 ? "lc-zero" : "lc-grid"}" x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" /><text class="lc-ytick" x="${padL - 6}" y="${y + 3}" text-anchor="end">${axisLabel(v)}</text>`;
    }
    let xlabels = "";
    const marks = n <= 8 ? pts.map((_, i) => i) : [0, 1, 2, 3, 4].map((i) => Math.round((i * (n - 1)) / 4));
    [...new Set(marks)].forEach((i) => {
      if (!pts[i]) return;
      const anchor = i === 0 ? "start" : i === n - 1 ? "end" : "middle";
      xlabels += `<text class="lc-xtick" x="${xs[i]}" y="${H - 3}" text-anchor="${anchor}">${esc(pts[i].label)}</text>`;
    });
    const first = n ? `<g class="lc-last" transform="translate(${xs[0]} ${yAt(pts[0].val)})"><circle class="lc-pulse" r="3.4" /><circle class="lc-core" r="3.2" /></g>` : "";
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">
      <defs>
        <pattern id="${idp}-pr" width="4" height="4" patternUnits="userSpaceOnUse"><circle class="lc-dot-fill" cx="1.2" cy="1.2" r="0.95" /></pattern>
        <pattern id="${idp}-bad" width="4" height="4" patternUnits="userSpaceOnUse"><circle class="lc-dot-bad" cx="1.2" cy="1.2" r="0.95" /></pattern>
        <linearGradient id="${idp}-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="1" /><stop offset="1" stop-color="#fff" stop-opacity="0.08" /></linearGradient>
        <mask id="${idp}-mask" maskUnits="userSpaceOnUse" x="${padL}" y="${padT}" width="${plotW}" height="${zeroY - padT}"><rect x="${padL}" y="${padT}" width="${plotW}" height="${Math.max(0, zeroY - padT)}" fill="url(#${idp}-fade)" /></mask>
        <clipPath id="${idp}-up"><rect x="${padL - 2}" y="${padT - 3}" width="${plotW + 4}" height="${Math.max(0, zeroY - padT + 3)}" /></clipPath>
        <clipPath id="${idp}-down"><rect x="${padL - 2}" y="${zeroY}" width="${plotW + 4}" height="${Math.max(0, padT + plotH - zeroY + 3)}" /></clipPath>
      </defs>
      ${grid}
      ${n ? `<path class="lc-area" d="${area}" fill="url(#${idp}-pr)" mask="url(#${idp}-mask)" clip-path="url(#${idp}-up)" />
      <path class="lc-area" d="${area}" fill="url(#${idp}-bad)" clip-path="url(#${idp}-down)" />
      <path class="lc-line" d="${line}" />` : ""}
      ${xlabels}
      ${first}
      <g class="lc-guide"><line class="lc-guide-line" x1="0" y1="${padT}" x2="0" y2="${padT + plotH}" /><circle class="lc-hd" r="3.6" cx="0" cy="0" /></g>
    </svg><div class="lc-tip" hidden></div>`;
    box.__lc = { pts, o, xs, yAt, padT, W, H, hover: -1 };
    if (o.animKey !== undefined && o.animKey !== box.__animKey) {
      box.__animKey = o.animKey;
      box.querySelectorAll(".lc-line").forEach((path) => {
        const length = Math.ceil(path.getTotalLength ? path.getTotalLength() : 0);
        path.style.setProperty("--len", String(length));
        path.classList.add("is-draw");
      });
      box.querySelectorAll(".lc-area").forEach((shape) => shape.classList.add("is-fade"));
    }
  }

  window.LargoChart = { draw };
})();
