// The nebula's fragment shader: the density of gas at each pixel, from the forms, warped and
// textured by noise; its light (emission) and the shade it casts (transmittance); tone-mapped and
// written premultiplied, so the host draws it over its scene with plain source-over.
import { FORM_VEC4, KNOT_VEC4, MAX_FORMS, MAX_KNOTS } from './pack.ts';

export const VERTEX = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }
`;

export const FRAGMENT = `#version 300 es
precision highp float;
out vec4 colour;

uniform vec2 size;            // the target, in device pixels
uniform vec2 canvasCss;       // the canvas, CSS pixels
uniform vec4 place;           // x, y (0..1), size, aspect
uniform float angle;
uniform vec4 forms[${MAX_FORMS * FORM_VEC4}];
uniform int formCount;
uniform vec4 knots[${MAX_KNOTS * KNOT_VEC4}];
uniform int knotCount;
uniform vec4 turbulence;      // warp, broad, fine, strands
uniform float strandAngle;
uniform vec3 outer;
uniform vec3 inner;
uniform vec3 light;           // glow, absorption, core
uniform float time;
uniform vec2 drift;
uniform float seed;

mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float hash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), u.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), u.x), u.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), u.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), u.x), u.y),
    u.z);
}
// four octaves, each turned, so no grid shows; 0..1
float fbm(vec2 p, float t) {
  float sum = 0.0, amp = 0.5;
  mat2 r = turn(0.62);
  for (int i = 0; i < 4; i++) {
    sum += amp * noise(vec3(p, t));
    p = r * p * 2.03 + 11.7;
    amp *= 0.5;
  }
  return sum / 0.9375;
}

// the distance from p to a quadratic curve, and how far along it the nearest point lies
vec2 curve(vec2 p, vec2 a, vec2 b, vec2 c) {
  float best = 1e9, at = 0.0;
  vec2 prev = a;
  for (int i = 1; i <= 8; i++) {
    float t = float(i) / 8.0;
    vec2 q = mix(mix(a, b, t), mix(b, c, t), t);
    vec2 e = q - prev, w = p - prev;
    float h = clamp(dot(w, e) / max(dot(e, e), 1e-8), 0.0, 1.0);
    float d = length(w - e * h);
    if (d < best) { best = d; at = (float(i - 1) + h) / 8.0; }
    prev = q;
  }
  return vec2(best, at);
}

// the forms' gas at q: what they add, times what the cavities leave
float shape(vec2 q) {
  float gas = 0.0, kept = 1.0;
  for (int i = 0; i < ${MAX_FORMS}; i++) {
    if (i >= formCount) break;
    vec4 a = forms[i * ${FORM_VEC4}], b = forms[i * ${FORM_VEC4} + 1], c = forms[i * ${FORM_VEC4} + 2];
    float g;
    if (a.x < 0.5) {
      vec2 v = turn(-b.z) * (q - b.xy) / max(a.zw, vec2(1e-4));
      g = exp(-dot(v, v) * b.w);
    } else {
      vec2 d = curve(q, b.xy, b.zw, c.xy);
      float w = max(a.z * (1.0 - a.w * abs(2.0 * d.y - 1.0)), 1e-4);
      g = exp(-(d.x / w) * (d.x / w));
    }
    if (a.y >= 0.0) gas += a.y * g;
    else kept *= 1.0 - min(-a.y * g, 0.98);
  }
  return gas * kept;
}

void main() {
  vec2 css = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / size * canvasCss;
  float side = max(canvasCss.x, canvasCss.y);
  vec2 q = turn(-angle) * (css - place.xy * canvasCss) / (place.z * side);
  float sq = sqrt(max(place.w, 1e-3));
  q = vec2(q.x / sq, q.y * sq) - drift;

  vec2 o = vec2(17.3, 9.1) * seed;
  float t = time;
  vec2 warp = vec2(fbm(q * 1.6 + o, t), fbm(q * 1.6 + o + 5.2, t)) - 0.5;
  vec2 w = q + turbulence.x * 0.7 * warp;

  float broad = fbm(w * 2.1 + o + 3.1, t * 0.7);
  float fine = fbm(w * 7.5 + o + 8.4, t * 1.3);
  vec2 sp = turn(-strandAngle) * w;
  float strand = fbm(vec2(sp.x * 1.4, sp.y * 11.0) + o + 1.7, t * 0.5);

  float D = shape(w)
    * mix(1.0, 2.0 * broad, turbulence.y)
    * mix(1.0, 0.55 + 0.9 * fine, turbulence.z)
    * mix(1.0, 0.35 + 1.3 * strand, turbulence.w);
  D = max(D, 0.0);

  vec3 hue = mix(outer, inner, smoothstep(light.z, light.z + 0.6, D));
  // dense gas hides its own light (the far side of it), so thick columns stand dark with lit edges
  vec3 E = light.x * D * hue * exp(-0.5 * light.y * D);
  // the grain shows in the light too, so dense gas never flattens into one even tone
  E *= 0.7 + 0.6 * fine;
  for (int i = 0; i < ${MAX_KNOTS}; i++) {
    if (i >= knotCount) break;
    vec4 k = knots[i * ${KNOT_VEC4}], kc = knots[i * ${KNOT_VEC4} + 1];
    float d = length(q - k.xy) / max(k.z, 1e-4);
    // a knot shines only where there is gas about it
    E += kc.rgb * k.w * (exp(-d * d) + 0.6 * exp(-d * d * 40.0)) * smoothstep(0.03, 0.25, D);
  }
  float T = exp(-light.y * D);
  vec3 lit = 1.0 - exp(-E * 1.55);
  // to the canvas's sRGB (lit is never below 0, so the power is safe)
  vec3 srgb = pow(lit, vec3(1.0 / 2.2));
  // premultiplied: alpha at least the light, so a valid premultiplied colour over a dark sky
  float a = max(1.0 - T, max(srgb.r, max(srgb.g, srgb.b)));
  colour = vec4(srgb, a);
}
`;
