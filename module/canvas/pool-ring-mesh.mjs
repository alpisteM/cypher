/**
 * The Pool ring as one quad drawn by a fragment shader ("Glass"): each gauge is a smoked glass tube with a
 * dark edge, the Pool a glowing liquid with a bright meniscus and a specular streak along the top. Every
 * pixel works out its own distance to the gauges, so edges are anti-aliased at any zoom, and a change of
 * Pools only updates a few uniforms. One quad per token, no textures.
 */

const VERTEX = `#version 300 es
precision highp float;
in vec2 aVertexPosition;
in vec2 aUvs;
uniform mat3 translationMatrix;
uniform mat3 projectionMatrix;
out vec2 vUvs;
void main() {
  vUvs = aUvs;
  gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
}`;

// Units: the token is 100 units wide; the quad is uQuad units (token plus room for the shadow).
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUvs;
out vec4 fragColor;
uniform float uQuad;
uniform float uRad;
uniform float uThick;
uniform float uAlpha;
uniform vec4 uSeg[3];      // start, end, fillStart, fillEnd (degrees clockwise from 12 o'clock)
uniform float uOrigin[3];  // where each fill grows from
uniform vec3 uDark[3];
uniform vec3 uBase[3];
uniform vec3 uLight[3];
const float DEG = 0.017453292519943295;
vec2 P; float R; float A; float AA;

float angOf(vec2 q) { float a = degrees(atan(q.x, -q.y)); return a < 0.0 ? a + 360.0 : a; }
float bandAt(float r, float a, float rc, float hw, float from, float to) {
  return max(abs(r - rc) - hw, max(from - a, a - to) * DEG * r);
}
// Arc band with slightly rounded corners (radius rad).
float roundBand(float rc, float hw, float from, float to, float rad) {
  vec2 q = vec2(abs(R - rc) - hw + rad, max(from - A, A - to) * DEG * R + rad);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
}
float cov(float d) { return clamp(0.5 - d / AA, 0.0, 1.0); }
vec4 pm(vec3 c, float a) { return vec4(c * a, a); }
vec4 over(vec4 t, vec4 b) { return t + b * (1.0 - t.a); }
// 0 at the origin, 1 at the far end of the whole gauge.
float spanProgress(int i, float a) {
  vec4 s = uSeg[i];
  float reach = max(uOrigin[i] - s.x, s.y - uOrigin[i]);
  return clamp(abs(a - uOrigin[i]) / max(reach, 1e-4), 0.0, 1.0);
}
vec3 ramp(int i, float t) { return t < 0.5 ? mix(uDark[i], uBase[i], t * 2.0) : mix(uBase[i], uLight[i], t * 2.0 - 1.0); }
float shadowAt(vec2 off, float rc, float hw, float from, float to, float soft) {
  vec2 q = P - off;
  float d = bandAt(length(q), angOf(q), rc, hw, from, to);
  return 1.0 - smoothstep(-AA, soft, d);
}

void main() {
  P = (vUvs - 0.5) * uQuad;
  R = length(P);
  A = angOf(P);
  AA = max(fwidth(R), 1e-4);
  // Cheap early-out: nothing is drawn near the centre or on the top half.
  if (R < uRad - uThick - 7.0 || A < 80.0 || A > 280.0) { fragColor = vec4(0.0); return; }

  vec4 c = vec4(0.0);
  float hw = uThick * 0.5 + 0.6;
  for (int i = 0; i < 3; i++) {
    vec4 s = uSeg[i];
    c = over(vec4(0.0, 0.0, 0.0, 0.35 * shadowAt(vec2(0.0, 1.2), uRad, hw, s.x, s.y, 2.5)), c);
    float tube = roundBand(uRad, hw, s.x, s.y, 1.4);
    float inner = tube + 0.7;
    c = over(pm(vec3(0.08, 0.09, 0.12), 0.5 * cov(inner)), c);
    c = over(pm(vec3(0.02, 0.02, 0.03), 0.9 * (cov(tube) - cov(inner))), c);
    float ac = clamp((R - uRad) / hw, -1.0, 1.0);
    if (s.w > s.z) {
      float fd = roundBand(uRad, hw - 0.7, s.z, s.w, 1.0);
      float cyl = sqrt(max(1.0 - ac * ac, 0.0));
      vec3 col = ramp(i, 0.3 + 0.7 * spanProgress(i, A)) * (0.55 + 0.6 * cyl);
      float ang = max(s.z - A, A - s.w) * DEG * R;
      col += uLight[i] * 0.7 * exp(-ang * ang / 0.9);
      c = over(pm(min(col, vec3(1.0)), cov(fd)), c);
    }
    float inside = -max(s.x - A, A - s.y) * DEG * R;
    float spec = (1.0 - smoothstep(0.0, 0.22, abs(ac + 0.45))) * cov(inner) * smoothstep(1.0, 3.0, inside);
    c = over(pm(vec3(1.0), 0.55 * spec), c);
    float rim = (1.0 - smoothstep(0.0, 0.16, abs(ac - 0.7))) * cov(inner);
    c = over(pm(uLight[i], 0.22 * rim), c);
  }
  fragColor = c * uAlpha;
}`;

/** Gauge geometry in token units (the token is 100 wide), as tuned in the design preview. */
const RADIUS = 46;
const THICKNESS = 4.4;
const PADDING = 6;

let program;

/**
 * The quad that draws the Pool ring. Sized in the token's local space by {@link PoolRingMesh#configure}.
 */
export default class PoolRingMesh extends PIXI.Mesh {
  constructor() {
    program ??= PIXI.Program.from(VERTEX, FRAGMENT, "cypherPoolRing");
    const geometry = new PIXI.Geometry()
      .addAttribute("aVertexPosition", [0, 0, 1, 0, 1, 1, 0, 1], 2)
      .addAttribute("aUvs", [0, 0, 1, 0, 1, 1, 0, 1], 2)
      .addIndex([0, 1, 2, 0, 2, 3]);
    const shader = new PIXI.Shader(program, {
      uQuad: 100 + 2 * PADDING,
      uRad: RADIUS,
      uThick: THICKNESS,
      uAlpha: 1,
      uSeg: new Float32Array(12),
      uOrigin: new Float32Array(3),
      uDark: new Float32Array(9),
      uBase: new Float32Array(9),
      uLight: new Float32Array(9)
    });
    super(geometry, shader);
    this.name = "cypherPoolRing";
  }

  /**
   * Update the ring's size and gauges.
   * @param {object} options
   * @param {number} options.width   Token width in canvas pixels.
   * @param {number} options.height  Token height in canvas pixels.
   * @param {{start: number, end: number, origin: number, fillStart: number, fillEnd: number}[]} options.segments
   * @param {number[][][]} options.colors  Per segment, the dark, base and light colours as [r, g, b] (0–1).
   */
  configure({ width, height, segments, colors }) {
    // The ring follows the token's short side, centred.
    const size = Math.min(width, height);
    const pad = (size * PADDING) / 100;
    this.position.set((width - size) / 2 - pad, (height - size) / 2 - pad);
    this.scale.set(size + 2 * pad, size + 2 * pad);
    const u = this.shader.uniforms;
    segments.forEach(({ start, end, origin, fillStart, fillEnd }, i) => {
      u.uSeg.set([start, end, fillStart, fillEnd], i * 4);
      u.uOrigin[i] = origin;
      const [dark, base, light] = colors[i];
      u.uDark.set(dark, i * 3);
      u.uBase.set(base, i * 3);
      u.uLight.set(light, i * 3);
    });
  }
}
