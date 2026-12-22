// The project map: one circle for each area of work. Two circles overlap only when a project belongs
// to both, so the drawing always follows the labels on the projects. Nothing here needs editing:
// circles come from _data/areas.yml, and labels from the "type" line of each project.

const R = 100; // radius of a circle, in drawing units
const SVG = "http://www.w3.org/2000/svg";
const bits = (mask) => [...Array(12).keys()].filter((i) => mask & (1 << i));

/* ---------- Where the circles go ---------- */

// Tries many positions and keeps the best: overlaps that have projects get room, and others are avoided.
function arrange(count, projects) {
  const exists = (mask) => projects.some((p) => (p & mask) === mask);
  const needed = new Map([...Array(count).keys()].map((i) => [1 << i, 0.75]));
  for (const p of new Set(projects)) {
    const n = projects.filter((q) => q === p).length;
    needed.set(p, Math.max(needed.get(p) || 0, 0.24 + 0.06 * n));
  }
  // How far a group of circles is from meeting in one place
  const apart = (at, m) => {
    const group = bits(m).map((i) => at[i]);
    const x = group.reduce((s, c) => s + c[0], 0) / group.length, y = group.reduce((s, c) => s + c[1], 0) / group.length;
    return Math.max(...group.map((c) => Math.hypot(c[0] - x, c[1] - y)));
  };
  const STEP = 0.13;
  const cost = (at) => {
    let total = 0;
    const xs = at.map((c) => c[0]), ys = at.map((c) => c[1]);
    const left = Math.min(...xs) - 1, right = Math.max(...xs) + 1, top = Math.min(...ys) - 1, bottom = Math.max(...ys) + 1;
    const area = new Array(1 << count).fill(0);
    for (let y = top; y < bottom; y += STEP)
      for (let x = left; x < right; x += STEP) {
        let m = 0;
        for (let i = 0; i < count; i++) if ((x - at[i][0]) ** 2 + (y - at[i][1]) ** 2 < 1) m |= 1 << i;
        area[m] += STEP * STEP;
      }
    for (let m = 1; m < area.length; m++) if (area[m] && m & (m - 1) && !exists(m)) total += 3 * area[m] + 0.3;
    // Keep overlaps that hold no project of their own small, to leave room for the names
    for (let m = 1; m < area.length; m++) if (m & (m - 1) && !needed.has(m) && exists(m)) total += 0.9 * area[m];
    for (const [m, want] of needed) if (area[m] < want) total += 6 * (want - area[m]) + (area[m] < 0.12 ? 6 + 3 * apart(at, m) : 0);
    for (let i = 0; i < count; i++) total += 1.6 * Math.max(0, 1.6 - area[1 << i]);
    for (let i = 0; i < count; i++)
      for (let j = 0; j < i; j++) {
        const d = Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]);
        if (!exists((1 << i) | (1 << j)) && d < 2.12) total += 2 * (2.12 - d);
      }
    // Prefer a compact drawing, close to square
    return total + 0.12 * Math.max(right - left, bottom - top) + 0.04 * (right - left + bottom - top);
  };

  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let best = null, bestCost = Infinity;
  for (let start = 0; start < 8; start++) {
    const order = [...Array(count).keys()].sort(() => random() - 0.5);
    let at = [];
    order.forEach((who, k) => { const a = (k / count) * 2 * Math.PI - 2.2; at[who] = count === 1 ? [0, 0] : [Math.cos(a) * 0.95, Math.sin(a) * 0.95]; });
    let now = cost(at);
    const ROUNDS = 500;
    for (let n = 0; n < ROUNDS; n++) {
      const heat = 1 - n / ROUNDS;
      const next = at.map((c) => [...c]);
      const who = Math.floor(random() * count);
      next[who][0] += (random() - 0.5) * (0.06 + 0.9 * heat);
      next[who][1] += (random() - 0.5) * (0.06 + 0.9 * heat);
      const c = cost(next);
      if (c < now || random() < Math.exp((now - c) / (0.12 * heat + 0.001))) { at = next; now = c; }
      if (now < bestCost) { bestCost = now; best = at; }
    }
  }
  return best.map(([x, y]) => [x * R, y * R]);
}

/* ---------- Shapes ---------- */

// The outline of the area that all the given circles share, or null when they share none.
function outline(circles) {
  if (circles.length === 1) {
    const [x, y] = circles[0];
    return `M${x - R} ${y}a${R} ${R} 0 1 1 ${2 * R} 0a${R} ${R} 0 1 1 ${-2 * R} 0Z`;
  }
  const inAll = (x, y) => circles.every((c) => Math.hypot(x - c[0], y - c[1]) <= R + 1e-6);
  const corners = [];
  circles.forEach((a, i) => circles.slice(0, i).forEach((b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
    if (d >= 2 * R || d < 1e-6) return;
    const h = Math.sqrt(R * R - (d * d) / 4);
    for (const s of [1, -1]) {
      const x = a[0] + dx / 2 + (s * h * dy) / d, y = a[1] + dy / 2 - (s * h * dx) / d;
      if (inAll(x, y)) corners.push([x, y]);
    }
  }));
  if (corners.length < 2) return null;
  const mx = corners.reduce((s, c) => s + c[0], 0) / corners.length, my = corners.reduce((s, c) => s + c[1], 0) / corners.length;
  corners.sort((a, b) => Math.atan2(a[1] - my, a[0] - mx) - Math.atan2(b[1] - my, b[0] - mx));
  const f = (n) => n.toFixed(2);
  return `M${f(corners[0][0])} ${f(corners[0][1])}` + corners.map((_, i) => {
    const [x, y] = corners[(i + 1) % corners.length];
    return `A${R} ${R} 0 0 1 ${f(x)} ${f(y)}`;
  }).join("") + "Z";
}

// Overlaps look like two sheets of colored film on top of each other.
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const tint = (hex) => rgb(hex).map((v) => 255 - (255 - v) * 0.46);
const blend = (colors) => colors.map(tint).reduce((a, b) => a.map((v, i) => (v * b[i]) / 255));
const css = (c) => `rgb(${c.map(Math.round).join(" ")})`;
const isDark = (c) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114 < 120;

// Finds a clear spot for each name and for the dot of each project.
function place(at, projects, names, size) {
  const S = 5;
  const inside = (x, y) => at.reduce((m, c, i) => (Math.hypot(x - c[0], y - c[1]) < R ? m | (1 << i) : m), 0);
  const cells = new Map();
  const xs = at.map((c) => c[0]), ys = at.map((c) => c[1]);
  for (let y = Math.min(...ys) - R; y <= Math.max(...ys) + R; y += S)
    for (let x = Math.min(...xs) - R; x <= Math.max(...xs) + R; x += S) {
      const m = inside(x, y);
      if (m) cells.set(m, [...(cells.get(m) || []), [x, y]]);
    }
  // How far a point is from the nearest line of any circle
  const clear = (x, y) => Math.min(...at.map((c) => Math.abs(R - Math.hypot(x - c[0], y - c[1]))));
  const labels = names.map((name, i) => {
    const half = name.length * size * 0.24;
    let best = at[i], score = -Infinity;
    for (const [x, y] of cells.get(1 << i) || []) {
      const s = Math.min(...[-half, -half / 2, 0, half / 2, half].map((dx) => (inside(x + dx, y) === 1 << i ? 1 : -1) * clear(x + dx, y)))
        - 0.03 * Math.hypot(x - at[i][0], y - at[i][1]);
      if (s > score) { score = s; best = [x, y]; }
    }
    return { x: best[0], y: best[1], half };
  });
  const dots = [];
  for (const p of projects) {
    let best = null, score = -Infinity;
    // Some combinations can't all be drawn with circles. Then the dot goes in the closest overlap there is.
    const spot = cells.has(p) ? p : Math.max(0, ...[...cells.keys()].filter((m) => (m & p) === m).sort((a, b) => bits(b).length - bits(a).length).slice(0, 1));
    for (const [x, y] of cells.get(spot) || []) {
      const fromLabels = Math.min(...labels.map((l) => Math.hypot(Math.max(0, Math.abs(x - l.x) - l.half), Math.max(0, Math.abs(y - l.y) - size / 2))));
      const fromDots = Math.min(Infinity, ...dots.map((d) => Math.hypot(x - d[0], y - d[1])));
      const s = Math.min(clear(x, y), fromLabels, fromDots / 1.6);
      if (s > score) { score = s; best = [x, y]; }
    }
    if (best) dots.push([...best, spot]);
  }
  return { labels, dots };
}

/* ---------- Drawing ---------- */

const list = (names) => names.length < 3 ? names.join(" and ") : names.slice(0, -1).join(", ") + " and " + names.at(-1);
const make = (tag, attributes, ...children) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v);
  e.append(...children);
  return e;
};

export function drawMap(box) {
  const data = JSON.parse(box.querySelector("script").textContent);
  const used = data.areas.filter((a) => data.projects.some((p) => p.areas.includes(a.id)));
  const maskOf = (ids) => used.reduce((m, a, i) => (ids.includes(a.id) ? m | (1 << i) : m), 0);
  const projects = data.projects.map((p) => maskOf(p.areas)).filter(Boolean);
  if (!used.length) return null;
  const size = box.classList.contains("small") ? 18 : 17;
  // Remember the arrangement, so that a slow phone works it out only once.
  const key = "map:" + used.length + ":" + [...projects].sort((a, b) => a - b).join();
  let at;
  try { at = JSON.parse(localStorage.getItem(key)); } catch { /* storage is off */ }
  if (!at) {
    at = arrange(used.length, projects);
    try { localStorage.setItem(key, JSON.stringify(at)); } catch { /* storage is off */ }
  }
  const { labels, dots } = place(at, projects, used.map((a) => a.name), size);

  const xs = at.map((c) => c[0]), ys = at.map((c) => c[1]);
  const x = Math.min(...xs) - R - 4, y = Math.min(...ys) - R - 4;
  const svg = make("svg", { viewBox: [x, y, Math.max(...xs) + R + 4 - x, Math.max(...ys) + R + 4 - y].map(Math.round).join(" "), role: "group", "aria-label": "Project map" });
  const caption = box.querySelector(".map-caption");
  const hint = caption.textContent;

  const masks = [...Array(1 << used.length).keys()].slice(1)
    .filter((m) => projects.some((p) => (p & m) === m))
    .sort((a, b) => bits(a).length - bits(b).length);
  const shapes = new Map();
  for (const m of masks) {
    const path = outline(bits(m).map((i) => at[i]));
    if (!path) continue;
    const mine = bits(m).map((i) => used[i]);
    const n = projects.filter((p) => (p & m) === m).length;
    const says = `${list(mine.map((a) => a.name))}: ${n} ${n === 1 ? "project" : "projects"}`;
    const link = make("a", { href: "/projects/?area=" + mine.map((a) => encodeURIComponent(a.id)).join(","), "aria-label": says },
      make("path", { d: path, fill: css(blend(mine.map((a) => a.color))) }));
    const tell = () => { caption.textContent = says; };
    const quiet = () => { caption.textContent = hint; };
    link.addEventListener("pointerenter", tell);
    link.addEventListener("focus", tell);
    link.addEventListener("pointerleave", quiet);
    link.addEventListener("blur", quiet);
    svg.append(link);
    shapes.set(m, { link, path });
  }
  const over = make("g", { "aria-hidden": "true", class: "map-over" });
  dots.forEach(([dx, dy, p]) => over.append(make("circle", { cx: dx, cy: dy, r: 5, class: isDark(blend(bits(p).map((i) => used[i].color))) ? "light" : "" })));
  labels.forEach((l, i) => over.append(make("text", { x: l.x, y: l.y + size * 0.32, "font-size": size, class: isDark(tint(used[i].color)) ? "light" : "" }, used[i].name)));
  const ring = make("path", { class: "map-ring", d: "" });
  over.append(ring);
  svg.append(over);
  box.querySelector("script").after(svg);
  box.hidden = false;

  return {
    svg,
    areas: used,
    // Outlines the chosen circle or overlap, and fades what lies outside it.
    select(ids) {
      const m = maskOf(ids);
      ring.setAttribute("d", shapes.get(m)?.path || "");
      for (const [k, { link }] of shapes) {
        link.classList.toggle("faded", m !== 0 && (k & m) !== m);
        if (k === m) link.setAttribute("aria-current", "true"); else link.removeAttribute("aria-current");
      }
    },
  };
}
