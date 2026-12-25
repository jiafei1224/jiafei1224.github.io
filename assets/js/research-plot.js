(() => {
  const root = document.querySelector(".research-plot");
  if (!root) return;

  const find = (selector) => root.querySelector(selector);
  const view = find(".research-plot__view");
  const stage = find(".research-plot__stage");
  const grid = stage.querySelector("svg");
  const filters = find(".research-plot__filters");
  const pager = find(".research-plot__pager");
  const spin = find("[data-spin]");
  const areas = Array.from(filters.querySelectorAll("[data-area]"), b => b.dataset);
  const capabilities = ["Act", "Reason", "Perceive"];
  const works = Array.from(root.querySelectorAll(".research-plot__paper"), paper => {
    const { area, capability, date, label } = paper.dataset;
    const point = document.createElement("button");
    point.type = "button";
    point.className = "research-plot__point";
    point.dataset.area = area;
    point.title = paper.querySelector("strong").textContent;
    point.setAttribute("aria-label", label + ", " + paper.firstElementChild.textContent.trim());
    const mark = document.createElement("span");
    mark.className = "research-plot__mark";
    const name = document.createElement("span");
    name.className = "research-plot__label";
    name.textContent = label;
    point.append(mark, name);
    stage.append(point);
    const year = Number(date.slice(0, 4));
    const start = Date.UTC(year, 0);
    const time = year + (Date.parse(date) - start) / (Date.UTC(year + 1, 0) - start);
    return { paper, area, point, name, time, capability };
  });

  const firstYear = Math.floor(Math.min(...works.map(w => w.time)));
  const years = Math.floor(Math.max(...works.map(w => w.time))) - firstYear + 1;
  // Leave room between the lowest research area and the floor of the plot.
  const level = area => 1 - areas.findIndex(a => a.area === area) / (areas.length - 0.45);
  const initial = { yaw: 0.58, pitch: 0.255 };
  let { yaw, pitch } = initial;
  let visible = works;
  let selected = works.find(w => w.paper.hasAttribute("data-featured")) || works[0];
  let drag = null;
  let moved = false;
  let animation = null;
  let width, height;

  // Project the same three coordinates for the grid, papers and axis ticks.
  // Draw the ticks on the edges nearest the viewer as the camera turns.
  function draw() {
    const small = width < 550;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const xNear = sin >= 0 ? 1 : 0;
    const zNear = cos >= 0 ? 0 : 1;
    const xLeft = cos >= 0 ? 0 : 1;
    const zLeft = sin >= 0 ? 0 : 1;
    const left = small ? 48 : 95;
    const right = small ? 44 : 58;
    const span = (width - left - right) / (Math.abs(cos) + 0.6 * Math.abs(sin));
    const rise = Math.sin(pitch) * (height - 90);
    const depth = Math.abs(sin) + 0.6 * Math.abs(cos);
    const vertical = height - 90 - rise * depth;
    const project = (x, y, z) => [
      left + span * ((x - xLeft) * cos + 0.6 * (z - zLeft) * sin),
      height - 59 + rise * ((x - xNear) * sin - 0.6 * (z - zNear) * cos) - vertical * y
    ];

    const occupied = [];
    const lines = [];
    const path = (points, stroke, extra = "") => {
      lines.push(`<path d="M${points.join(" L")}" stroke="${stroke}" ${extra}/>`);
    };
    const tick = ([x, y], label, anchor = "middle", color = "var(--global-text-color-light)", title = false) => {
      const size = label.length * (small ? 6 : 7);
      const start = x - (anchor === "end" ? size : size / 2);
      occupied.push([start, y - 10, start + size, y + 10]);
      lines.push(`<text x="${x}" y="${y}" dominant-baseline="central" text-anchor="${anchor}" font-weight="${title ? 600 : 400}" style="fill:${color}">${label}</text>`);
    };
    const floor = (x, z) => project(x, 0, z);
    const axis = "var(--axis)";
    const faint = "var(--grid)";
    const base = floor(xNear, zNear);
    path([base, floor(1-xNear,zNear), floor(1-xNear,1-zNear), floor(xNear,1-zNear), base],
      faint, 'fill="var(--global-surface-color)" fill-opacity=".45"');

    for (let i = 0; i <= years; i++) {
      const x = i / years;
      path([floor(x,zNear), floor(x,1-zNear), project(x,1,1-zNear)], faint);
      if (i < years) {
        const [tx, ty] = floor((i + 0.5) / years, zNear);
        const offset = Math.abs(cos) < 0.55 ? 24 : 6;
        tick([tx + (xNear === xLeft ? offset : -offset), ty + 18], String(firstYear + i));
      }
    }
    capabilities.forEach((capability, index) => {
      const z = index / (capabilities.length - 1);
      const [tx, ty] = floor(xNear,z);
      path([floor(xNear,z), floor(1-xNear,z), project(1-xNear,1,z)], faint);
      const offset = Math.abs(sin) < 0.35 ? 22 : 15;
      const cx = tx + (xNear === xLeft ? -offset : offset);
      tick([Math.min(width-28, Math.max(28, cx)), ty + 16], capability);
    });
    path([floor(1-xNear,zNear), base, floor(xNear,1-zNear)], axis);
    path([floor(xLeft,zLeft), project(xLeft,1,zLeft)], axis);
    const titleColor = "var(--global-text-color)";
    const axisTitle = ([x], title) => {
      tick([x, height - 18], title, "middle", titleColor, true);
    };
    if (Math.abs(cos) > 0.35) axisTitle(floor(0.5, zNear), "Year");
    if (Math.abs(sin) > 0.35) axisTitle(floor(xNear, 0.5), "Capability");
    tick([left - 8, project(xLeft, 1, zLeft)[1] - 24], "Area", "end", titleColor, true);
    areas.forEach(({ area, tick: label }) => {
      const y = level(area);
      const ink = `var(--${area})`;
      const [tx, ty] = project(xLeft,y,zLeft);
      path([project(1-xNear,y,zNear), project(1-xNear,y,1-zNear), project(xNear,y,1-zNear)],
        ink, 'stroke-opacity=".42"');
      path([project(1-xNear,y,zNear), project(xNear,y,zNear), project(xNear,y,1-zNear)],
        ink, 'stroke-opacity=".22" stroke-dasharray="3 4"');
      tick([tx - 8, ty], small && label.length > 6 ? label.slice(0, 4) + "." : label, "end", ink);
    });

    visible.forEach(w => {
      const x = (w.time - firstYear) / years;
      const y = level(w.area);
      const z = capabilities.indexOf(w.capability) / (capabilities.length - 1);
      const pos = project(x,y,z);
      if (w === selected) {
        const ink = `var(--${w.area})`;
        const drop = floor(x,z);
        path([pos, drop, floor(x,zNear)], ink, 'stroke-dasharray="4 3"');
        path([drop, floor(xNear,z)], ink, 'stroke-dasharray="4 3"');
        lines.push(`<circle cx="${drop[0]}" cy="${drop[1]}" r="3" fill="${ink}"/>`);
      }
      const [px, py] = pos;
      w.point.style.transform = `translate(${px}px, ${py}px)`;
      w.position = pos;
      occupied.push([px - 10, py - 10, px + 10, py + 10]);
    });
    // Keep names upright. Try positions around a point before using a leader
    // line for a crowded label. Place the selected work first.
    [selected, ...visible.filter(w => w !== selected)].forEach(w => {
      const [x, y] = w.position;
      const half = w.labelWidth / 2;
      const options = [[0,-22], [0,22], [half+13,0], [-half-13,0],
        [half+5,-20], [-half-5,-20], [half+5,20], [-half-5,20]];
      for (const dy of [-36, 36, -54, 54]) {
        for (const dx of [0, -half, half, -half-16, half+16]) options.push([dx,dy]);
      }
      const offset = options.find(([dx, dy]) => {
        const l = x+dx-half, t = y+dy-10, r = l+2*half, b = t+20;
        if (l < 2 || r > width-2 || t < 2 || b > height-2) return false;
        if (occupied.some(box => l < box[2] && r > box[0] && t < box[3] && b > box[1])) return false;
        occupied.push([l,t,r,b]);
        return true;
      });
      w.name.style.visibility = offset ? "visible" : "hidden";
      if (!offset) return;
      const [dx, dy] = offset;
      w.name.style.transform = `translate(${dx}px, ${dy}px)`;
      if (Math.abs(dy) > 25) {
        path([[x, y], [x + dx, y + dy]], `var(--${w.area})`, 'stroke-opacity=".6"');
      }
    });
    grid.innerHTML = '<g fill="none">' + lines.join("") + "</g>";
  }

  function select(work) {
    selected = work;
    works.forEach(w => {
      w.paper.hidden = w !== work;
      w.point.hidden = !visible.includes(w);
      w.point.setAttribute("aria-pressed", String(w === work));
    });
    pager.querySelector("span").textContent = `${visible.indexOf(work) + 1} / ${visible.length}`;
    resize();
  }

  function resize() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    visible.forEach(w => { w.labelWidth = w.name.offsetWidth; });
    draw();
  }

  function stop() {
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
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) stop();
  }).observe(stage);
  find("[data-reset]").addEventListener("click", () => {
    stop();
    ({ yaw, pitch } = initial);
    draw();
  });

  filters.querySelectorAll("button").forEach(button => {
    button.addEventListener("click", () => {
      stop();
      const { area } = button.dataset;
      visible = works.filter(w => !area || w.area === area);
      filters.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b === button)));
      select(visible.includes(selected) ? selected : visible[0]);
    });
  });
  pager.querySelectorAll("button").forEach((button, index) => {
    button.addEventListener("click", () => {
      stop();
      const next = visible.indexOf(selected) + (index ? 1 : -1);
      select(visible[(next + visible.length) % visible.length]);
    });
  });

  function rotate(dx, dy) {
    yaw += dx;
    pitch = Math.max(0.18, Math.min(0.64, pitch + dy));
    draw();
  }
  stage.addEventListener("keydown", e => {
    const step = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key];
    if (!step) return;
    e.preventDefault();
    stop();
    rotate(...step);
  });
  stage.addEventListener("pointerdown", e => {
    if (!e.isPrimary || e.button !== 0) return;
    stop();
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    moved = false;
    (e.target.closest("button") || stage).setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    rotate(dx * 5 / width, -dy * 0.005);
  });
  stage.addEventListener("lostpointercapture", () => {
    drag = null;
  });
  works.forEach(w => w.point.addEventListener("click", e => {
    if (!e.detail || !moved) {
      stop();
      select(w);
    }
  }));

  [filters, view, pager].forEach(el => { el.hidden = false; });
  root.classList.add("is-ready");
  select(selected);
  new ResizeObserver(resize).observe(stage);
})();
