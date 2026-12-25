import { camera, createRenderer } from "./research-volumes.js";

const root = document.querySelector(".research-plot");
const find = selector => root.querySelector(selector);
const stage = find(".research-plot__stage");
const grid = stage.querySelector("svg");
const pager = find(".research-plot__pager");
const hint = find(".research-plot__hint");
const spin = find("[data-spin]");
const clear = find("[data-clear]");
const render = createRenderer(stage.querySelector("canvas"));
const canvas = stage.querySelector("canvas");
const radius = Number(root.dataset.radius);
const areas = Array.from(root.querySelectorAll(".research-plot__filters button"), button => ({
  button,
  id: button.dataset.area,
  origin: button.dataset.center.split(",").map(Number),
  active: false
}));

const works = Array.from(root.querySelectorAll(".research-plot__paper"), paper => {
  const ids = paper.dataset.areas.split(",");
  const members = ids.map(id => areas.find(area => area.id === id));
  const offset = paper.dataset.offset.split(",").map(Number);
  const position = [0, 1, 2].map(axis =>
    members.reduce((v, area) => v + area.origin[axis], 0) / members.length + (offset[axis] || 0)
  );
  const point = document.createElement("button");
  point.type = "button";
  point.className = "research-plot__point";
  point.setAttribute("aria-label", [paper.dataset.label, ...members.map(a => a.button.textContent.trim())].join(", "));
  const dot = document.createElement("span");
  dot.className = "research-plot__dot";
  const slices = ids.map((id, i) => {
    const size = 100 / ids.length;
    return `var(--${id}) ${i * size}% ${(i + 1) * size}%`;
  });
  dot.style.setProperty("--segments", "conic-gradient(" + slices.join(",") + ")");
  const name = document.createElement("span");
  name.className = "research-plot__label";
  name.textContent = paper.dataset.label;
  point.append(dot, name);
  stage.append(point);
  return { paper, point, name, members, position };
});

const initial = { yaw: 0.32, pitch: 0.24, zoom: 1 };
let { yaw, pitch, zoom } = initial;
let visible = works;
let selected = works[0];
let animation = null;
let width, height, ratio, background, scale;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

// The columns of the same rotation matrix drive the volume shader, points
// and small XYZ compass. Perspective changes both position and apparent size.
function draw() {
  const ca = Math.cos(yaw), sa = Math.sin(yaw);
  const cb = Math.cos(pitch), sb = Math.sin(pitch);
  const rotation = [ca, sa*sb, -sa*cb, 0, cb, sb, sa, -ca*sb, ca*cb];
  const rotate = ([x,y,z]) => [0,1,2].map(i =>
    x * rotation[i] + y * rotation[3+i] + z * rotation[6+i]
  );
  areas.forEach(a => { a.center = rotate(a.origin); });
  // The outermost tangent to each ball bounds it on the image plane.
  // Fit both dimensions before applying the visitor's zoom.
  const extent = axis => Math.max(...areas.map(({ center }) => {
    const c = Math.abs(center[axis]);
    const d = camera - center[2];
    const q = d*d - radius*radius;
    return camera * (c*d + radius*Math.sqrt(q + c*c)) / q;
  }));
  scale = zoom * Math.min((width/2 - 14) / extent(0), (height/2 - 16) / extent(1));
  const project = ([x,y,z]) => {
    const depth = camera / (camera - z);
    return [width/2 + scale*x*depth, height/2 - scale*y*depth, depth];
  };
  render({ areas, rotation, scale, radius, ratio, project, background });

  const lines = [];
  const occupied = [[0, height-70, 74, height]];
  for (let i = 0; i < 3; i++) {
    const [x,y,z] = rotation.slice(3*i, 3*i+3);
    const endX = 35 + 20*x, endY = height - 35 - 20*y;
    lines.push(`<g opacity="${0.72 + 0.26*z}" fill="currentColor">
      <path d="M35 ${height-35} L${endX} ${endY}" stroke="currentColor"/>
      <circle cx="${endX}" cy="${endY}" r="1.9"/>
      <text x="${endX+9*x}" y="${endY-9*y}" text-anchor="middle" dominant-baseline="central">${"XYZ"[i]}</text></g>`);
  }

  for (const work of visible) {
    const [x,y,depth] = project(rotate(work.position));
    work.screen = [x,y];
    const { style } = work.point;
    style.transform = `translate(${x}px,${y}px)`;
    style.setProperty("--size", (width < 520 ? 13 : 16) * depth + "px");
    style.zIndex = Math.round(depth * 100);
    occupied.push([x-11,y-11,x+11,y+11]);
  }
  // A crowded projection may hide some names. Keep the selected name first,
  // then place the longest labels before the shorter, more flexible ones.
  const others = visible.filter(w => w !== selected).sort((a,b) => b.labelWidth - a.labelWidth);
  for (const work of selected ? [selected, ...others] : others) {
    const [x,y] = work.screen;
    const half = work.labelWidth / 2;
    const side = x < width / 2 ? -1 : 1;
    const options = [[0,-23], [0,23], [side*(half+14),0], [-side*(half+14),0]];
    for (const dy of [-21,21,-39,39,-59,59,-80,80,-101,101]) {
      for (const dx of [side*half, -side*half, 0, side*(half+25), -side*(half+25)]) {
        options.push([dx,dy]);
      }
    }
    const offset = options.map(([dx,dy]) => [clamp(dx, half+3-x, width-3-half-x),dy]).find(([dx,dy]) => {
      const l = x+dx-half, t = y+dy-10, r = l+2*half, b = t+20;
      if (l < 2 || r > width-2 || t < 2 || b > height-2) return false;
      if (occupied.some(box => l < box[2] && r > box[0] && t < box[3] && b > box[1])) return false;
      occupied.push([l,t,r,b]);
      return true;
    });
    work.name.style.visibility = offset ? "visible" : "hidden";
    if (!offset) continue;
    const [dx, dy] = offset;
    work.name.style.transform = `translate(${dx}px,${dy}px)`;
    if (Math.abs(dy) > 26 || Math.abs(dx) > half + 15 || (dx && dy)) {
      const tx = x + dx - Math.sign(dx)*half*0.65;
      lines.push(`<path d="M${x} ${y} L${tx} ${y+dy-Math.sign(dy)*10}" stroke="currentColor" opacity=".5"/>`);
    }
  }
  grid.innerHTML = lines.join("");
}

// Find the deepest common interval along the cursor ray. Two silhouettes
// can overlap on screen even if the corresponding solids do not meet there.
function pick(x, y) {
  const ray = [x - width/2, height/2 - y, -camera * scale];
  const length = Math.hypot(...ray);
  const hits = [];
  for (const area of areas) {
    const [cx, cy, cz] = area.center;
    const dz = cz - camera;
    const t = (cx*ray[0] + cy*ray[1] + dz*ray[2]) / length;
    const h2 = radius*radius - (cx*cx + cy*cy + dz*dz - t*t);
    if (h2 > 0) hits.push({ area, start: t - Math.sqrt(h2), end: t + Math.sqrt(h2) });
  }
  let best = [];
  for (const { start } of hits.sort((a,b) => a.start - b.start)) {
    const group = hits.filter(h => h.start <= start && h.end >= start);
    if (group.length > best.length) best = group;
  }
  return areas.filter(area => best.some(h => h.area === area));
}

const matching = group => works.filter(w => group.every(a => w.members.includes(a)));
function unhover() {
  hint.hidden = true;
  stage.classList.remove("is-pickable");
  areas.forEach(a => a.button.classList.remove("is-preview"));
}

function hover(e) {
  if (animation !== null || e.pointerType !== "mouse") return;
  const rect = stage.getBoundingClientRect();
  const x = e.clientX - rect.left, y = e.clientY - rect.top;
  const point = e.target.closest("button");
  const work = point && works.find(w => w.point === point);
  const group = work ? work.members : pick(x, y);
  if (!group.length) return unhover();
  stage.classList.add("is-pickable");
  areas.forEach(a => a.button.classList.toggle("is-preview", group.includes(a)));
  const count = matching(group).length;
  const label = group.map(a => a.button.textContent.trim()).join(" ∩ ");
  hint.textContent = work ? label : label + " · " + count + (count === 1 ? " paper" : " papers");
  hint.hidden = false;
  hint.style.left = clamp(x - hint.offsetWidth/2, 5, width - hint.offsetWidth - 5) + "px";
  hint.style.top = (y < 100 ? y + 34 : y - hint.offsetHeight - 34) + "px";
}

function resize() {
  width = stage.clientWidth;
  height = stage.clientHeight;
  ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  visible.forEach(w => { w.labelWidth = w.name.offsetWidth; });
  draw();
}

function colors() {
  const styles = getComputedStyle(root);
  const read = prop => styles.getPropertyValue(prop).trim().slice(1).match(/../g).map(v => parseInt(v,16)/255);
  background = read("--plot-bg");
  areas.forEach(a => { a.color = read("--" + a.id); });
}

function select(work) {
  unhover();
  selected = work;
  works.forEach(w => {
    w.paper.hidden = w !== work;
    w.point.setAttribute("aria-pressed", String(w === work));
  });
  pager.querySelector("span").textContent = `${visible.indexOf(work) + 1} / ${visible.length}`;
  draw();
}

function filter() {
  stop();
  const active = areas.filter(a => a.active);
  visible = matching(active);
  for (const a of areas) a.button.setAttribute("aria-pressed", String(a.active));
  clear.disabled = !active.length;
  for (const w of works) w.point.hidden = !visible.includes(w);
  const count = visible.length;
  const title = active.length > 1 ? "shared paper" : "paper";
  find('[role="status"]').textContent = count
    ? count + " " + title + (count === 1 ? "" : "s")
    : "No shared papers. Remove an area to broaden the selection.";
  pager.hidden = count < 2;
  visible.forEach(w => { w.labelWidth = w.name.offsetWidth; });
  // Prefer an exact match so a pair of topics opens on a two-area example.
  const exact = visible.find(w => w.members.length === active.length);
  select(exact || (visible.includes(selected) ? selected : visible[0]));
}

areas.forEach(area => area.button.addEventListener("click", () => {
  area.active = !area.active;
  filter();
}));
clear.addEventListener("click", () => {
  areas.forEach(a => { a.active = false; });
  filter();
});
pager.querySelectorAll("button").forEach((button, index) => {
  button.addEventListener("click", () => {
    stop();
    const next = visible.indexOf(selected) + (index ? 1 : -1);
    select(visible[(next + visible.length) % visible.length]);
  });
});

function stop() {
  if (animation === null) return;
  cancelAnimationFrame(animation);
  animation = null;
  spin.querySelector("span").textContent = "Rotate";
  spin.querySelector("i").className = "fa-solid fa-play";
}

spin.addEventListener("click", () => {
  if (animation !== null) return stop();
  spin.querySelector("span").textContent = "Pause";
  spin.querySelector("i").className = "fa-solid fa-pause";
  let last = performance.now();
  const frame = now => {
    yaw += Math.min(now - last, 50) * 0.00023;
    last = now;
    draw();
    animation = requestAnimationFrame(frame);
  };
  animation = requestAnimationFrame(frame);
});

function move(dx, dy, factor = 1) {
  stop();
  yaw += dx;
  pitch = clamp(pitch + dy, -Math.PI / 2, Math.PI / 2);
  zoom = clamp(zoom * factor, 0.72, 2.35);
  draw();
}

find("[data-reset]").addEventListener("click", () => {
  stop();
  ({ yaw, pitch, zoom } = initial);
  draw();
});
root.querySelectorAll("[data-zoom]").forEach(button => {
  button.addEventListener("click", () => move(0, 0, button.dataset.zoom === "in" ? 1.2 : 1/1.2));
});
stage.addEventListener("keydown", e => {
  const step = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.1],
    ArrowDown: [0, -0.1], "+": [0,0,1.2], "-": [0,0,1/1.2] }[e.key];
  if (!step) return;
  e.preventDefault();
  move(...step);
});

const pointers = new Map();
let moved = false;
stage.addEventListener("pointerdown", e => {
  if (e.button !== 0) return;
  unhover();
  stop();
  pointers.set(e.pointerId, e);
  moved = pointers.size > 1;
  (e.target.closest("button") || stage).setPointerCapture(e.pointerId);
});
stage.addEventListener("pointermove", e => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return hover(e);
  const dx = e.clientX - prev.clientX, dy = e.clientY - prev.clientY;
  if (!moved && Math.hypot(dx, dy) < 4) return;
  moved = true;
  pointers.set(e.pointerId, e);
  if (pointers.size === 2) {
    const other = Array.from(pointers.values()).find(p => p !== e);
    const distance = p => Math.max(1, Math.hypot(other.clientX - p.clientX, other.clientY - p.clientY));
    move(0, 0, distance(e) / distance(prev));
  } else {
    move(dx * 5 / width, dy * 4 / height);
  }
});
stage.addEventListener("pointerleave", unhover);
stage.addEventListener("click", e => {
  if (moved || e.target.closest("button")) return;
  const rect = stage.getBoundingClientRect();
  const group = pick(e.clientX - rect.left, e.clientY - rect.top);
  if (!group.length) return;
  const same = areas.every(a => group.includes(a) === a.active);
  areas.forEach(a => { a.active = !same && group.includes(a); });
  filter();
});
stage.addEventListener("lostpointercapture", e => pointers.delete(e.pointerId));
works.forEach(w => w.point.addEventListener("click", e => {
  if (!e.detail || !moved) {
    stop();
    select(w);
  }
}));

for (const el of root.querySelectorAll(":scope > [hidden]")) el.hidden = false;
colors();
resize();
filter();
new ResizeObserver(resize).observe(stage);
new MutationObserver(() => { colors(); draw(); }).observe(document.documentElement, {
  attributes: true, attributeFilter: ["data-theme"]
});
new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) stop();
}).observe(stage);
