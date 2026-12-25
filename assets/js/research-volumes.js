// The paper markers and the ray caster share a camera and world coordinates.
export const camera = 8;

// A full-screen triangle lets us compute exact intersections of four balls
// without sorting transparent meshes. The positive length common to the
// selected ray intervals is the visible lens shared by all selected areas.
const vertex = `
  attribute vec2 position;
  void main() {
    gl_Position = vec4(position, 0., 1.);
  }
`;

const fragment = `
  precision highp float;
  uniform vec2 viewport;
  uniform float scale, radius, selectionCount;
  uniform vec3 centers[4], colors[4], background;
  uniform float selected[4];
  uniform mat3 rotation;

  void main() {
    vec2 plane = (gl_FragCoord.xy - viewport * .5) / scale;
    vec3 eye = vec3(0., 0., ${camera.toFixed(1)});
    vec3 ray = normalize(vec3(plane, -eye.z));
    float entry = 0., exitDepth = 100., weight = 0.;
    vec3 tint = vec3(0.);
    vec3 sharedColor = vec3(0.);
    float shine = 0.;
    bool dark = background.r < .5;
    for (int i = 0; i < 4; i++) {
      vec3 delta = centers[i] - eye;
      float mid = dot(delta, ray);
      vec3 offset = ray * mid - delta;
      float edge = radius - length(offset);
      float halfDepth = sqrt(max(0., radius * radius - dot(offset, offset)));
      if (selected[i] > .5) {
        entry = max(entry, mid - halfDepth);
        exitDepth = min(exitDepth, mid + halfDepth);
        sharedColor += colors[i];
      }
      if (edge < -1.5 / scale) continue;
      vec3 normal = (offset - ray * halfDepth) / radius;
      vec3 local = normal * rotation;
      float facing = halfDepth / radius;
      float rim = pow(1. - min(1., facing), 2.);
      float light = max(0., dot(normal, normalize(vec3(-.45,.65,.8))));

      // Curved meridians and parallels make the rotation visible on each shell.
      float longitude = atan(local.z, local.x + .00001);
      float wire = min(abs(sin(10. * longitude)) * length(local.xz),
                       abs(sin(10. * asin(clamp(local.y,-1.,1.)))));
      float mesh = (1. - smoothstep(0., .092, wire)) * facing;
      float outline = 1. - smoothstep(.2, 1.9, abs(edge) * scale);
      float cover = smoothstep(-1.3, .3, edge * scale);
      float strength = selectionCount == 0. ? 1. : (selected[i] > .5 ? 1. : .105);
      float alpha = cover * strength * (.105 + .11 * (1. - light) + .39 * rim +
                                         .14 * mesh + .72 * outline);
      weight += alpha;
      tint += colors[i] * alpha;
      shine += pow(light, 24.) * .30 * strength * cover;
    }
    vec3 color = mix(background, tint / max(weight, .0001), 1. - exp(-weight));
    if (selectionCount > 1.) {
      float overlap = max(0., exitDepth - entry);
      float glow = smoothstep(0., .055, overlap);
      float line = 1. - smoothstep(.035, .115, overlap);
      color = mix(color, sharedColor / selectionCount, glow * (.20 + .48 * line));
    }
    gl_FragColor = vec4(mix(color, vec3(1.), min(shine, .32) * (dark ? .4 : 1.)), 1.);
  }
`;

function shaderRenderer(gl) {
  const program = gl.createProgram();
  for (const [kind, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
  const attr = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(attr);
  gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);
  const uniforms = {};
  for (const key of ["viewport", "scale", "radius", "rotation", "selectionCount",
                     "centers", "colors", "selected", "background"]) {
    uniforms[key] = gl.getUniformLocation(program, key);
  }
  return ({ areas, rotation, scale, radius, background, ratio }) => {
    const { width, height } = gl.canvas;
    gl.viewport(0, 0, width, height);
    gl.uniform2f(uniforms.viewport, width, height);
    gl.uniform1f(uniforms.scale, scale * ratio);
    gl.uniform1f(uniforms.radius, radius);
    gl.uniformMatrix3fv(uniforms.rotation, false, rotation);
    gl.uniform3fv(uniforms.background, background);
    gl.uniform3fv(uniforms.centers, areas.flatMap(a => a.center));
    gl.uniform3fv(uniforms.colors, areas.flatMap(a => a.color));
    gl.uniform1fv(uniforms.selected, areas.map(a => Number(a.active)));
    gl.uniform1f(uniforms.selectionCount, areas.filter(a => a.active).length);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

// Keep the same orbit, areas and paper selection if WebGL is unavailable.
function softwareRenderer(ctx) {
  return ({ areas, scale, radius, ratio, project }) => {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const filtering = areas.some(a => a.active);
    for (const area of areas.slice().sort((a,b) => a.center[2] - b.center[2])) {
      const [x, y, depth] = project(area.center);
      const r = scale * radius * depth;
      const rgb = area.color.map(v => Math.round(v*255)).join(",");
      ctx.globalAlpha = filtering && !area.active ? .12 : 1;
      const gradient = ctx.createRadialGradient(x-r*.26, y-r*.36, 0, x, y, r);
      gradient.addColorStop(0, `rgba(${rgb}, .06)`);
      gradient.addColorStop(.84, `rgba(${rgb}, .21)`);
      gradient.addColorStop(1, `rgba(${rgb}, .44)`);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI*2);
      ctx.fillStyle = gradient;
      ctx.fill();
      ctx.strokeStyle = `rgba(${rgb}, .65)`;
      ctx.stroke();
    }
  };
}

export function createRenderer(canvas) {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false });
  if (gl) {
    try {
      return shaderRenderer(gl);
    } catch (error) {
      console.warn("Using the canvas research plot", error);
      const replacement = canvas.cloneNode();
      canvas.replaceWith(replacement);
      canvas = replacement;
    }
  }
  return softwareRenderer(canvas.getContext("2d"));
}
