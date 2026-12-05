// The renderer (WebGL2). For each field (a thing and the parts grown from it), far to near: its drops are summed into the
// ink buffer on the GPU (the same sums as field.ts), then one inking pass reads only that buffer and draws the ink, lit by
// every light within reach (light.ts's model), with its soft shadow on what is behind and its glow. Lights also show where
// they are, edgeless. A lost context is rebuilt from nothing kept on the GPU. With no WebGL2 (or no float targets), a plain
// Canvas fallback draws the same field on the CPU, unlit.
//
// One context for every scene on the page (docs/ink/core.html, section 10, stage 3): a canvas never in the document holds
// it and the ink buffer, both as large as the largest scene drawn so far. Each scene is drawn in its lower-left corner at
// its own size, then copied at once into the scene's own canvas (2D, drawImage). A lost context is lost for every scene at
// once; each canvas keeps its last picture until it is back.
//
// The ink buffer is written down once, in docs/ink/core.html section 4. Drops fill it by summing their shares; the mesh
// path fills it with triangles (a close run of drops as its strip, field.ts), so light, edge, shadow and focus never
// need to know which.
import { CUT, coverage, HI, keptStrips, LO, PEAK, type Piece, pieceAt, SOFT2, shareAt, thickness } from './field.ts';
import {
  AGAINST,
  ambientShadow,
  DEPTH_PX,
  EDGE,
  FACING,
  GROUND_GAP,
  LIFT_DEPTH,
  type Light,
  LUMA,
  OUTLINE,
  OUTLINE_RANGE,
  SHADOW,
  SLOPE,
  shadowShift,
  THROUGH,
} from './light.ts';
import { type Colours, type Drawn, INK_TRANSLUCENCY, type Rgb } from './material.ts';

/** A drop on the page: its place and radius in CSS px, its colour (its thing's material, warmed and greyed), weight, warmth. */
export interface PageDrop {
  x: number;
  y: number;
  mass: number;
  rgb: Rgb;
  weight: number;
  warmth: number;
  /** its grey, and which thing it came from (a strip never crosses from one thing to another) */
  grey: number;
  of: number;
  /** its thing's interaction, eased: how much it brightens, and its halo in its own hue (0..1) */
  bright: number;
  halo: number;
}
/** One field to ink: its drops, its depth, and its depth cues. */
export interface Field {
  /** what it is drawn for (its root thing): its strips are kept under it while its drops do not change */
  key: object;
  drops: PageDrop[];
  depth: number;
  /** its palette's ink, the contrast colour its outline is drawn in */
  ink: Rgb;
  /** how much of its depth is a lift (interaction states): the ground is measured from below it */
  lift: number;
  /** how it is drawn: its material's axes (docs/ink/core.html, section 13), and whether it has a colour of its own */
  drawn: Drawn;
  coloured: boolean;
  fade: number;
  soft: number;
}
export type Item = { field: Field } | { light: Light };

/** How many lights each inking pass reads; the rest give way, weakest first (the budget). */
export const LIGHTS = 8;
/** How many halvings of the ink buffer a glow softens through (level 1: 2 texels, 4 CSS px, to a texel). */
const GLOW_LEVELS = 1;
/** Field texels per CSS px: half a texel on a large scene, up to one on a small one (a phone), within one budget of texels,
    so a thin stroke on a small screen is still wider than a texel and does not break up and shimmer as it moves. The
    shadow's and the glow's reach are said in CSS px (at half a texel), so they look the same at any scale. */
const FS_BUDGET = 1280 * 800 * 0.25;
const fieldScale = (w: number, h: number): number =>
  Math.min(1, Math.max(0.5, Math.sqrt(FS_BUDGET / Math.max(1, w * h))));
const FL = 12; // floats a drop

const VS_FIELD = `#version 300 es
layout(location=0) in vec2 aCorner; layout(location=1) in vec4 aDrop; layout(location=2) in vec4 aCol; layout(location=3) in vec4 aMore;
uniform vec2 uRes;
out vec2 vP; flat out vec4 vDrop; flat out vec4 vCol; flat out float vWarm; flat out vec2 vAns;
void main(){
  float cut=sqrt(aDrop.z)*${CUT.toFixed(1)};
  vec2 p=aDrop.xy+aCorner*cut; vP=p; vDrop=aDrop; vCol=aCol; vWarm=aMore.x; vAns=aMore.yz;
  gl_Position=vec4(p.x/uRes.x*2.-1., 1.-p.y/uRes.y*2., 0., 1.);
}`;
const FS_FIELD = `#version 300 es
precision highp float;
in vec2 vP; flat in vec4 vDrop; flat in vec4 vCol; flat in float vWarm; flat in vec2 vAns;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){
  vec2 d=vP-vDrop.xy; float v=min(${PEAK.toFixed(1)}, vDrop.z/(dot(d,d)+${SOFT2.toFixed(3)}))-${(1 / (CUT * CUT)).toFixed(6)};
  if(v<=0.) discard;
  o0=vec4(v, v*vCol.rgb); o1=vec4(v*vCol.a, v*vWarm, v*vAns.x, v*vAns.y);
}`;
// the mesh path (field.ts, strips): a piece of a strip is one rectangle round it, as wide as its field reaches, and every
// pixel of it writes the piece's field there, exact (the drops' kernel integrated along the piece), never interpolated
const PL = 24; // floats a piece
const VS_PIECE = `#version 300 es
layout(location=0) in vec2 aCorner; layout(location=1) in vec4 aAB; layout(location=2) in vec4 aM;
layout(location=3) in vec4 aCa; layout(location=4) in vec4 aCb; layout(location=5) in vec4 aWa; layout(location=6) in vec4 aWb;
uniform vec2 uRes;
out vec2 vP; flat out vec4 vAB; flat out vec4 vM; flat out vec4 vCa; flat out vec4 vCb; flat out vec4 vWa; flat out vec4 vWb;
void main(){
  vec2 a=aAB.xy, d=aAB.zw-a; float L=max(length(d),1e-4); vec2 u=d/L, n=vec2(-u.y,u.x);
  float R=${CUT.toFixed(1)}*sqrt(max(aM.x/aM.z, aM.y/aM.w));
  vec2 p=a+u*mix(-R, L+R, .5*aCorner.x+.5)+n*aCorner.y*R;
  vP=p; vAB=aAB; vM=aM; vCa=aCa; vCb=aCb; vWa=aWa; vWb=aWb;
  gl_Position=vec4(p.x/uRes.x*2.-1., 1.-p.y/uRes.y*2., 0., 1.);
}`;
const FS_PIECE = `#version 300 es
precision highp float;
in vec2 vP; flat in vec4 vAB; flat in vec4 vM; flat in vec4 vCa; flat in vec4 vCb; flat in vec4 vWa; flat in vec4 vWb;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){
  // field.ts's pieceAt, the same sums
  vec2 a=vAB.xy, d=vAB.zw-a; float L=length(d); vec2 u=d/L, q=vP-a;
  float t=dot(q,u), c=dot(q,vec2(-u.y,u.x)), rho2=c*c+${SOFT2.toFixed(3)}, r=sqrt(rho2), s=clamp(t/L,0.,1.);
  float qf=mix(vM.x,vM.y,s)/mix(vM.z,vM.w,s), X2=${(CUT * CUT).toFixed(1)}*qf-rho2;
  if(X2<=0.) discard;
  float X=sqrt(X2), lo=max(-t,-X), hi=min(L-t,X);
  if(hi<=lo) discard;
  float al=vM.x+(vM.y-vM.x)*t/L, be=(vM.y-vM.x)/L, nu=vM.z+(vM.w-vM.z)*t/L, nup=(vM.w-vM.z)/L;
  float v=al/r*(atan(hi/r)-atan(lo/r))+be*.5*log((rho2+hi*hi)/(rho2+lo*lo))-(nu*(hi-lo)+nup*.5*(hi*hi-lo*lo))/${(CUT * CUT).toFixed(1)};
  if(v<=0.) discard;
  vec4 col=mix(vCa,vCb,s); vec3 w=mix(vWa.xyz,vWb.xyz,s);
  o0=vec4(v, v*col.rgb); o1=vec4(v*col.a, v*w.x, v*w.y, v*w.z);
}`;
const VS_FULL = `#version 300 es
out vec2 vUv;
void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUv=p; gl_Position=vec4(p*2.-1., 0., 1.); }`;
/** light.ts's falloff, in the shaders */
const FALL = 'float fall(float u){ return u>=1. ? 0. : pow(1.-max(u,0.), 1.5); }';

/**
 * Light added (Night) on a canvas the page shows over its ground. The canvas must hold valid premultiplied colour (no
 * channel above its alpha): a compositor may clamp, add or drop any other, so a glow written with no alpha is soft in
 * one browser and a hard-edged disc in another. Where the canvas is clear, added light is the ground with alpha α plus
 * the light, α the least that keeps it valid, so it shows as exactly the ground plus the light: g(1 − α) + g α + c a.
 */
const ADD = `vec4 added(vec3 c, float a, vec3 g){
  vec3 need=c*a/max(vec3(1e-3), 1.-g);
  float al=clamp(max(need.r, max(need.g, need.b)), 0., 1.);
  return vec4(min(g*al+c*a, vec3(al)), al); }`;

const FS_INK = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uF0, uF1; uniform vec2 uRes, uTexel, uSpan; uniform float uDepth, uFade, uSoft, uNight;
uniform vec3 uHorizon, uLight, uEdgeInk; uniform float uLightA;
uniform vec4 uDrawn; uniform vec2 uLine; // opacity, translucency, glow, lit; outline, coloured
uniform int uN; uniform vec4 uL[${LIGHTS}]; uniform vec2 uLs[${LIGHTS}];
uniform vec4 uShadow;
out vec4 o;
// every read of the ink buffer stays in this scene's part of it (other scenes' ink, or nothing, lies past it), as the
// texture's own edge clamps at the other two sides
vec4 f0(vec2 q){ return texture(uF0, clamp(q, .5*uTexel, uSpan-.5*uTexel)); }
float lum(vec3 c){ return dot(c, vec3(${LUMA.join(',')})); }
vec3 tint(vec3 c){ return mix(c/max(max(c.r,max(c.g,c.b)),1e-3), vec3(1.), .25); }
float thick(float F){ return F<=1. ? 0. : (F-1.)/(F+1.); }
float hgt(float F){ return F<=1. ? 0. : 1.-inversesqrt(F); }
${FALL}
${ADD}
void main(){
  // the scene's part of the ink buffer is its lower-left uSpan; its top row is the page's top
  vec2 uv=vUv*uSpan, p=vec2(vUv.x, 1.-vUv.y)*uRes, tp=uTexel*uRes/uSpan; // tp: CSS px a texel
  vec4 a=f0(uv), b=texture(uF1,clamp(uv,.5*uTexel,uSpan-.5*uTexel));
  float F=a.x;
  // the soft edge (LO..HI of the field), never wider than about 1.5 px on screen, so a large drop is as crisp as a small one
  float gF=length(vec2(f0(uv+vec2(uTexel.x,0.)).x-f0(uv-vec2(uTexel.x,0.)).x, f0(uv+vec2(0.,uTexel.y)).x-f0(uv-vec2(0.,uTexel.y)).x))/(2.*tp.x);
  float lo=1.-min(${(1 - LO).toFixed(2)}, .75*gF)-.5*uSoft, hi=1.+min(${(HI - 1).toFixed(2)}, .75*gF)+uSoft;
  float Fs=0.; // nearer ink takes light from what is behind it: the field a little away from the light, softened
  if(uShadow.z>0.){ for(int i=-2;i<=2;i++) for(int j=-2;j<=2;j++) Fs+=min(2.,f0( uv+(uShadow.xy+vec2(i,j)*uShadow.w)*uTexel).x); Fs/=25.; }
  float sa=uShadow.z*smoothstep(.15,1.2,Fs);
  float rim=smoothstep(.12,lo,F);
  if(F<.12 && sa<.002 && uDrawn.z<=0.) discard;
  vec3 col=a.yzw/max(F,1e-4); float wt=b.x/max(F,1e-4), warm=b.y/max(F,1e-4), bright=b.z/max(F,1e-4), halo=b.w/max(F,1e-4);
  float full=smoothstep(lo,hi,F)*min(1.,wt);
  // its outline, about 2 px inside its edge, is always drawn; its fill hides what is behind as much as its opacity
  // (only near the edge, where the field is thin: inside, where drops overlap, the field is steep but no edge)
  float line=(1.-smoothstep(1.4,2.6,(F-1.)/max(gF,1e-3)))*(1.-smoothstep(1.6,2.6,F));
  float cov=full*max(line*uLine.x,uDrawn.x);
  // the light it gives: its warmth and its material's glow add; a glow is its own hue, or the palette's light if uncoloured
  float glow=uDrawn.z, give=clamp(warm+glow,0.,1.);
  vec3 glowC=uLine.y>.5 ? tint(col) : uLight;
  float t=thick(F);
  float gx=(hgt(f0(uv+vec2(uTexel.x,0.)).x)-hgt(f0(uv-vec2(uTexel.x,0.)).x))/(2.*tp.x);
  float gy=-(hgt(f0(uv+vec2(0.,uTexel.y)).x)-hgt(f0(uv-vec2(0.,uTexel.y)).x))/(2.*tp.y);
  vec3 n=normalize(vec3(-gx*${SLOPE.toFixed(1)},-gy*${SLOPE.toFixed(1)},1.));
  float keep=1., against=0., through=0., shade=0.; vec3 thr=vec3(0.);
  for(int i=0;i<${LIGHTS};i++){ if(i>=uN) break;
    vec4 L=uL[i]; vec2 s=uLs[i]; vec3 d=vec3(L.xy-p, (L.z-uDepth)*${DEPTH_PX.toFixed(1)}); float a=s.x*fall(length(d.xy)/L.w);
    if(a<=0.) continue;
    if(s.y<0.){ shade+=a; continue; }
    vec3 Lv=normalize(d); float behind=smoothstep(0.,.6,-Lv.z);
    // translucency: up to ink's own (${INK_TRANSLUCENCY}) light comes through only where the ink is thin; past it, through the
    // whole body too (a leaf, a petal), less where it is thick, and the body no longer darkens against the light
    float body=smoothstep(${INK_TRANSLUCENCY.toFixed(2)},1.,uDrawn.y);
    keep+=${FACING.toFixed(2)}*a*(dot(n,Lv)-Lv.z); against+=${AGAINST.toFixed(2)}*a*behind*t*(1.-body);
    float th=${THROUGH.toFixed(2)}*a*behind*(1.-t)*(1.-t)*smoothstep(0.,.12,t)*min(1.,uDrawn.y/${INK_TRANSLUCENCY.toFixed(2)});
    th+=.95*a*behind*body*mix(1.,.6,t)*smoothstep(0.,.06,t); through+=th; thr+=th*uLight*tint(col);
  }
  keep*=(1.-${EDGE.toFixed(2)}*(1.-smoothstep(0.,.35,t)))*max(0.,1.-against);
  keep=mix(1.,keep,uDrawn.w); // lit 0: light does not model its form (one tone); all else light does is kept
  vec3 c=col*keep; through=clamp(through,0.,1.); c=mix(c, thr/max(through,1e-4), through);
  c*=1.-.6*clamp(shade,0.,1.);
  // a glowing thing's fill is lifted toward its glow; uncoloured ink by Day glows only around it, since its fill lifted
  // toward the light would look warmed (a meaning), and a glow is the medium
  c=mix(c, glowC, .6*glow*max(uLine.y,uNight));
  // the outline: ink (not light), as much as the colour fails to contrast with the ground (light.ts's outline), or as
  // much as its material's outline asks, the greater
  c=mix(c, uEdgeInk, max(${OUTLINE.toFixed(2)}*(1.-smoothstep(0.,${OUTLINE_RANGE.toFixed(2)},abs(lum(col)-lum(uHorizon))))*(1.-smoothstep(0.,.35,t)), uLine.x*line));
  // far ink fades into the horizon; the light it gives does not (a far sun is still bright)
  c=mix(c, uHorizon, uFade*(1.-give));
  float lu=dot(c,vec3(.3,.59,.11)); c=mix(c, clamp(c+(c-lu)*.5+.06,0.,1.), bright);
  // around the ink: the light it gives, its halo in interaction (its own hue), and its shadow
  float ring=rim*(1.-full);
  float ga=ring*clamp(give*uLightA*1.2+halo*.55,0.,1.);
  vec3 gc=mix(mix(col, tint(col), clamp(warm*2.,0.,1.)), glowC, glow/max(warm+glow,1e-3));
  // a glow also lights the ground well past the edge: wider and stronger than warmth's ring, so that uncoloured ink by
  // Day (whose fill keeps its tone) still reads as glowing
  // (the ink softened over about 30 px, as the shadow is, so even a thin stroke lights a wide band of ground)
  // (its colour is the softened ink's too, since past the ink's own field there is no colour to read)
  // read from the ink buffer already averaged over 2 texels (its first mip level), so a stroke thinner than the taps are
  // apart is still seen by every tap: no streaks, no grain
  if(glow>0.){ float Fg=0., W=0.; vec4 Cg=vec4(0.);
    for(int i=-4;i<=4;i++) for(int j=-4;j<=4;j++){ vec2 d=vec2(i,j)*2.5; float w=exp(-dot(d,d)/50.);
      vec4 q=textureLod(uF0, clamp(uv+d*uTexel*(2./tp), uTexel, uSpan-uTexel), ${GLOW_LEVELS}.); Fg+=min(1.,q.x)*w; Cg+=q*w; W+=w; }
    Fg/=W; float k=glow*pow(smoothstep(0.,.9,Fg),1.8)*(1.-full)*mix(.9,.6,uNight);
    if(k>ga){ ga=k; gc=uLine.y>.5 ? tint(Cg.yzw/max(Cg.x,1e-4)) : uLight; } }
  float under=(1.-cov)*sa*(1.-ga);
  // Night adds the glow (as light, over the ground); Day lays it over. Either way the colour stays premultiplied.
  vec4 g=uNight>.5 ? added(gc, ga, uHorizon) : vec4(gc*ga, ga);
  float alpha=min(1., cov+under+g.a);
  o=vec4(min(c*cov+g.rgb, vec3(alpha)), alpha);
}`;
const FS_LIGHT = `#version 300 es
precision highp float;
in vec2 vP; flat in vec4 vDrop; flat in vec4 vCol; flat in float vWarm;
uniform vec2 uRes; uniform vec3 uGround; uniform float uPass;
out vec4 o;
${FALL}
${ADD}
void main(){ float a=vWarm*fall(length(vP-vDrop.xy)/(sqrt(vDrop.z)*${CUT.toFixed(1)}));
  // light has no edge, and the scene's border must not give it one: what a light shows fades out before the border
  vec2 q=(vP-.5*uRes)/(.5*uRes); a*=1.-smoothstep(.55,1.,length(q));
  if(a<=.002) discard;
  // vCol.a: 1 added (Night), 0 laid over (Day). Added light is drawn twice: first the ground it needs where the canvas
  // is clear (blended by what is not yet covered), then the light itself, added to whatever is there, ink or ground
  if(vCol.a<.5) o=vec4(vCol.rgb*a, a);
  else if(uPass<.5){ float al=added(vCol.rgb, a, uGround).a; o=vec4(uGround*al, al); }
  else o=vec4(vCol.rgb*a, 0.); }`;

interface Gl {
  gl: WebGL2RenderingContext;
  field: WebGLProgram;
  piece: WebGLProgram;
  ink: WebGLProgram;
  light: WebGLProgram;
  U: Record<string, WebGLUniformLocation | null>;
  vao: WebGLVertexArrayObject;
  inst: WebGLBuffer;
  /** the pieces' vertex array and instance buffer */
  pvao: WebGLVertexArrayObject;
  pinst: WebGLBuffer;
  fbo: WebGLFramebuffer;
  tex: [WebGLTexture, WebGLTexture];
  /** the ink buffer's size in texels (as large as the largest scene's) */
  fw: number;
  fh: number;
  /** the GPU's largest viewport, in device px */
  most: number;
  buf: Float32Array;
  /** what the last frame drew: pieces of strips, and drops on their own */
  counts: { pieces: number; drops: number };
}

/** The renderer on one canvas. */
export interface Renderer {
  destroy(): void;
  /** draw these, far to near, on a canvas of w × h CSS px at dpr */
  draw(items: readonly Item[], w: number, h: number, dpr: number, p: Colours, night: boolean): void;
  /** for the bench: wait until the GPU has finished this canvas's last frame, its copy included (the first call makes the
   * bench's own small context, to read the canvas through) */
  finish(): void;
  /** what this canvas's last frame drew, premultiplied RGBA, top row first: call straight after draw */
  pixels(): { width: number; height: number; data: Uint8Array };
  /** what its last frame drew: pieces of strips, and drops on their own */
  readonly counts: { pieces: number; drops: number };
  readonly kind: 'webgl2' | 'canvas' | 'lost';
}

/** The one context: a canvas never in the document, its renderer state, and what to tell when it comes back. */
interface Shared {
  cv: HTMLCanvasElement;
  G: Gl | null;
  lost: boolean;
  /** the renderer that drew last, whose picture is in the lower-left corner */
  last: object | null;
  backs: Set<() => void>;
}
let one: Shared | null = null;

/** Where a scene's w × h device px picture is in the hidden canvas of height H0: its source rectangle for drawImage. */
export const sourceOf = (W: number, H: number, H0: number): [number, number, number, number] => [0, H0 - H, W, H];
/** The size the hidden canvas or ink buffer must be to hold a scene: it only grows. */
export const grown = (now: number, need: number): number => Math.max(now, need);
/** The DPR a scene draws at: no more than it asks, and its canvas no larger than the GPU's largest viewport. */
export const dprFit = (w: number, h: number, dpr: number, most: number): number =>
  Math.min(dpr, most / Math.max(1, w), most / Math.max(1, h));

function shared(): Shared {
  if (one) return one;
  const S: Shared = { cv: make(), G: null, lost: false, last: null, backs: new Set() };
  one = S;
  start(S);
  return S;
}
function back(S: Shared): void {
  for (const f of S.backs) f();
}
function setupOrCanvas(gl: WebGL2RenderingContext | null): Gl | null {
  try {
    if (!gl?.getExtension('EXT_color_buffer_float')) return null;
    const G = setUp(gl);
    return fieldSize(G, 16, 16) ? G : null;
  } catch (error) {
    // biome-ignore lint/suspicious/noConsole: report the graphics setup failure before taking the Canvas path
    console.warn('ink: WebGL setup failed; drawing with Canvas', error);
    return null;
  }
}
function make(): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  return cv;
}
/** A context on a hidden canvas; with no WebGL2 or no float targets, every scene draws by the Canvas fallback. */
function start(S: Shared): void {
  const cv = S.cv;
  S.lost = false;
  S.last = null;
  const gl = cv.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false });
  S.G = setupOrCanvas(gl);
  // a context no scene draws with is not watched: its loss would only stop the fallback
  if (!(gl && S.G)) return;
  cv.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    S.lost = true;
    S.G = null;
    // a context the browser never gives back: a new one on a new hidden canvas
    setTimeout(() => {
      if (S.cv !== cv || !S.lost) return;
      S.cv = make();
      start(S);
      back(S);
    }, 1500);
  });
  cv.addEventListener('webglcontextrestored', () => {
    if (S.cv !== cv) return;
    S.lost = false;
    S.G = setupOrCanvas(gl);
    back(S);
  });
}
/** For checks: lose the one context (every scene's); it comes back by itself. */
export function loseShared(): boolean {
  const x = one?.G?.gl.getExtension('WEBGL_lose_context');
  if (!x) return false;
  x.loseContext();
  setTimeout(() => x.restoreContext(), 300);
  return true;
}
/** After a bench: let the hidden canvas and the ink buffer grow again only to what the page draws. */
export function shrinkShared(): void {
  const S = one;
  if (!S?.G) return;
  S.cv.width = S.cv.height = 1;
  S.G.fw = S.G.fh = 0;
}

// the bench's wait for a canvas's copy: read it through a small context of its own (a 2D read would move the canvas off
// the GPU)
let fence: { gl: WebGL2RenderingContext; t: WebGLTexture } | null | undefined;
function waitFor(cv: HTMLCanvasElement): void {
  if (fence === undefined) {
    const gl = document.createElement('canvas').getContext('webgl2');
    fence = gl ? { gl, t: gl.createTexture() } : null;
  }
  if (!fence) return;
  const { gl, t } = fence;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
}

export function renderer(cv: HTMLCanvasElement, onBack: () => void): Renderer {
  const g2 = cv.getContext('2d');
  if (!g2) throw new Error("ink: a scene draws through its canvas's 2D context; this canvas already has another kind");
  const S = shared();
  S.backs.add(onBack);
  // a 2D canvas the browser cleared to save memory: draw it again
  cv.addEventListener('contextrestored', onBack);
  const me = {};
  let W = 1;
  let H = 1;
  return {
    destroy() {
      S.backs.delete(onBack);
      cv.removeEventListener('contextrestored', onBack);
      if (S.last === me) S.last = null;
    },
    get kind() {
      return S.lost ? 'lost' : S.G ? 'webgl2' : 'canvas';
    },
    get counts() {
      return S.G?.counts ?? { pieces: 0, drops: 0 };
    },
    draw(items, w, h, dpr0, p, night) {
      const G = S.G;
      const dpr = G ? dprFit(w, h, dpr0, G.most) : dpr0;
      W = Math.max(1, Math.round(w * dpr));
      H = Math.max(1, Math.round(h * dpr));
      if (S.lost) return; // each canvas keeps its last picture until the context is back
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      }
      if (!G) {
        g2.globalCompositeOperation = 'source-over';
        drawCanvas(g2, items, w, h, dpr, p);
        return;
      }
      const cw = grown(S.cv.width, W);
      const ch = grown(S.cv.height, H);
      if (S.cv.width !== cw || S.cv.height !== ch) {
        S.cv.width = cw;
        S.cv.height = ch;
      }
      // the browser may give a smaller drawing buffer than asked (memory): then the scene draws at a DPR that fits it
      const { drawingBufferWidth: bw, drawingBufferHeight: bh } = G.gl;
      if (W > bw || H > bh) {
        const k = Math.min(bw / W, bh / H);
        W = Math.max(1, Math.floor(W * k));
        H = Math.max(1, Math.floor(H * k));
        cv.width = W;
        cv.height = H;
      }
      const field = fieldSize(G, w, h);
      if (!field) {
        S.G = null;
        S.last = null;
        g2.globalCompositeOperation = 'source-over';
        drawCanvas(g2, items, w, h, Math.min(W / w, H / h), p);
        back(S);
        return;
      }
      drawGl(G, field, items, w, h, W, H, p, night);
      S.last = me;
      g2.setTransform(1, 0, 0, 1, 0, 0);
      g2.globalCompositeOperation = 'copy';
      const [sx, sy, sw, sh] = sourceOf(W, H, bh);
      g2.drawImage(S.cv, sx, sy, sw, sh, 0, 0, W, H);
    },
    finish() {
      const G = S.G;
      if (G) G.gl.readPixels(0, 0, 1, 1, G.gl.RGBA, G.gl.UNSIGNED_BYTE, new Uint8Array(4));
      waitFor(cv);
    },
    pixels() {
      const px = new Uint8Array(W * H * 4);
      const G = S.G;
      if (G && S.last === me) {
        G.gl.bindFramebuffer(G.gl.FRAMEBUFFER, null);
        G.gl.readPixels(0, 0, W, H, G.gl.RGBA, G.gl.UNSIGNED_BYTE, px);
        // rows come bottom first
        const row = W * 4;
        const tmp = new Uint8Array(row);
        for (let y = 0; y < H / 2; y++) {
          const a = y * row;
          const b = (H - 1 - y) * row;
          tmp.set(px.subarray(a, a + row));
          px.copyWithin(a, b, b + row);
          px.set(tmp, b);
        }
      } else if (g2 && cv.width === W && cv.height === H) {
        const d = g2.getImageData(0, 0, W, H).data;
        for (let i = 0; i < d.length; i += 4) {
          const a = (d[i + 3] ?? 0) / 255;
          for (let k = 0; k < 3; k++) px[i + k] = Math.round((d[i + k] ?? 0) * a);
          px[i + 3] = d[i + 3] ?? 0;
        }
      }
      return { width: W, height: H, data: px };
    },
  };
}

function setUp(gl: WebGL2RenderingContext): Gl {
  // extensions go with a lost context: ask again on every set-up, or the float ink buffer cannot be drawn into
  gl.getExtension('EXT_color_buffer_float');
  const sh = (type: number, src: string): WebGLShader => {
    const s = gl.createShader(type);
    if (!s) throw new Error('no shader');
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost())
      throw new Error(`ink shader: ${gl.getShaderInfoLog(s) ?? ''}`);
    return s;
  };
  const prog = (vs: string, fs: string): WebGLProgram => {
    const p = gl.createProgram();
    if (!p) throw new Error('no program');
    const vertex = sh(gl.VERTEX_SHADER, vs);
    const fragment = sh(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, vertex);
    gl.attachShader(p, fragment);
    gl.linkProgram(p);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(`ink program: ${gl.getProgramInfoLog(p) ?? ''}`);
    return p;
  };
  const field = prog(VS_FIELD, FS_FIELD);
  const piece = prog(VS_PIECE, FS_PIECE);
  const ink = prog(VS_FULL, FS_INK);
  const light = prog(VS_FIELD, FS_LIGHT);
  const U: Record<string, WebGLUniformLocation | null> = {};
  for (const [k, p] of [
    ['f', field],
    ['p', piece],
    ['l', light],
  ] as const)
    U[`${k}Res`] = gl.getUniformLocation(p, 'uRes');
  U['lGround'] = gl.getUniformLocation(light, 'uGround');
  U['lPass'] = gl.getUniformLocation(light, 'uPass');
  for (const n of 'uF0 uF1 uRes uTexel uSpan uDepth uFade uSoft uNight uHorizon uLight uEdgeInk uLightA uDrawn uLine uN uL uLs uShadow'.split(
    ' ',
  ))
    U[n] = gl.getUniformLocation(ink, n);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const inst = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, inst);
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(1 + i);
    gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, FL * 4, i * 16);
    gl.vertexAttribDivisor(1 + i, 1);
  }
  const pvao = gl.createVertexArray();
  gl.bindVertexArray(pvao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const pinst = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, pinst);
  for (let i = 0; i < PL / 4; i++) {
    gl.enableVertexAttribArray(1 + i);
    gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, PL * 4, i * 16);
    gl.vertexAttribDivisor(1 + i, 1);
  }
  gl.bindVertexArray(null);
  const fbo = gl.createFramebuffer();
  const tex: [WebGLTexture, WebGLTexture] = [gl.createTexture(), gl.createTexture()];
  const most = Math.min(
    ...(gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array),
    gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
  );
  return {
    gl,
    field,
    piece,
    ink,
    light,
    U,
    vao,
    inst,
    pvao,
    pinst,
    fbo,
    tex,
    fw: 0,
    fh: 0,
    most,
    buf: new Float32Array(FL * 256),
    counts: { pieces: 0, drops: 0 },
  };
}

/** The ink buffer grown to hold a scene of w × h CSS px; gives the scene's part of it, in texels. */
function fieldSize(G: Gl, w: number, h: number): [number, number] | null {
  const fs = Math.min(fieldScale(w, h), G.most / w, G.most / h);
  const need: [number, number] = [Math.max(1, Math.ceil(w * fs)), Math.max(1, Math.ceil(h * fs))];
  const fw = grown(G.fw, need[0]);
  const fh = grown(G.fh, need[1]);
  if (fw === G.fw && fh === G.fh) return need;
  const { gl } = G;
  G.fw = fw;
  G.fh = fh;
  gl.bindFramebuffer(gl.FRAMEBUFFER, G.fbo);
  G.tex.forEach((t, i) => {
    gl.bindTexture(gl.TEXTURE_2D, t);
    // levels below the first, for the glow's softened ink (filled only for a glowing field, by generateMipmap)
    for (let l = 0; l <= GLOW_LEVELS; l++)
      gl.texImage2D(
        gl.TEXTURE_2D,
        l,
        gl.RGBA16F,
        Math.max(1, fw >> l),
        Math.max(1, fh >> l),
        0,
        gl.RGBA,
        gl.HALF_FLOAT,
        null,
      );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, GLOW_LEVELS);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
  });
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  const ready = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return ready ? need : null;
}

function upload(G: Gl, n: number, fill: (b: Float32Array, i: number) => void, per = FL, into = G.inst): void {
  if (G.buf.length < n * per) G.buf = new Float32Array(n * per * 2);
  for (let i = 0; i < n; i++) fill(G.buf, i * per);
  const { gl } = G;
  gl.bindBuffer(gl.ARRAY_BUFFER, into);
  gl.bufferData(gl.ARRAY_BUFFER, G.buf.subarray(0, n * per), gl.STREAM_DRAW);
}

/** The box round a field's ink, its glow and shadow, in CSS px, or null when it is empty. */
function boxOf(f: Field, margin: number): [number, number, number, number] | null {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const d of f.drops) {
    const r = Math.sqrt(d.mass) * 2.2 + margin;
    x0 = Math.min(x0, d.x - r);
    y0 = Math.min(y0, d.y - r);
    x1 = Math.max(x1, d.x + r);
    y1 = Math.max(y1, d.y + r);
  }
  return x0 < x1 ? [x0, y0, x1, y1] : null;
}

/** One scene of w × h CSS px, drawn into the lower-left W × H device px of the one context. */
function drawGl(
  G: Gl,
  [fw, fh]: readonly [number, number],
  items: readonly Item[],
  w: number,
  h: number,
  W: number,
  H: number,
  p: Colours,
  night: boolean,
): void {
  const { gl } = G;
  G.counts = { pieces: 0, drops: 0 };
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, W, H);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(0, 0, W, H);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.disable(gl.SCISSOR_TEST);
  gl.enable(gl.BLEND);
  gl.bindVertexArray(G.vao);
  const lights = items.flatMap((it) => ('light' in it ? [it.light] : []));
  const farthest = Math.min(...items.flatMap((it) => ('field' in it ? [it.field.depth - it.field.lift] : [])));
  const light: Rgb = [p.light[0] / 255, p.light[1] / 255, p.light[2] / 255];
  for (const it of items) {
    if ('light' in it) {
      const l = it.light;
      const c = l.sign < 0 ? p.shade : p.light;
      const a = (l.sign < 0 ? p.shadeA : p.lightA) * l.strength;
      if (a <= 0.002 || l.radius <= 0) continue;
      gl.useProgram(G.light);
      gl.uniform2f(G.U['lRes'] ?? null, w, h);
      gl.uniform3f(G.U['lGround'] ?? null, p.ground[0] / 255, p.ground[1] / 255, p.ground[2] / 255);
      upload(G, 1, (b, o) => {
        b.set(
          [
            l.x,
            l.y,
            (l.radius / CUT) ** 2,
            0,
            c[0] / 255,
            c[1] / 255,
            c[2] / 255,
            l.sign > 0 && p.add ? 1 : 0,
            a,
            0,
            0,
            0,
          ],
          o,
        );
      });
      if (l.sign > 0 && p.add) {
        // added: the ground under the light where nothing covers it yet, then the light on top of everything there
        gl.uniform1f(G.U['lPass'] ?? null, 0);
        // (alpha adds in full, so the light that follows always has room: its colour never passes its alpha)
        gl.blendFuncSeparate(gl.ONE_MINUS_DST_ALPHA, gl.ONE, gl.ONE, gl.ONE);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
        gl.uniform1f(G.U['lPass'] ?? null, 1);
        gl.blendFunc(gl.ONE, gl.ONE);
      } else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
      continue;
    }
    const f = it.field;
    // (a glow lights the ground farther out than a shadow falls)
    const box = boxOf(f, f.drawn.glow > 0 ? 64 : 48);
    if (!box || !f.drops.length) continue;
    // 1. the field, summed into the ink buffer (only over this field's box)
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.fbo);
    gl.viewport(0, 0, fw, fh);
    gl.enable(gl.SCISSOR_TEST);
    const kx = fw / w;
    const ky = fh / h;
    // cleared wider than the inking pass reads (its slope, edge and shadow taps reach past its box), so no texel from an
    // earlier frame is read
    const m = 100;
    gl.scissor(
      Math.floor((box[0] - m) * kx),
      Math.floor((h - box[3] - m) * ky),
      Math.ceil((box[2] - box[0] + 2 * m) * kx) + 2,
      Math.ceil((box[3] - box[1] + 2 * m) * ky) + 2,
    );
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendFunc(gl.ONE, gl.ONE);
    // the mesh path: each close run of drops as its strip's pieces; the rest as drops
    const { pieces, lone } = keptStrips(f.key, f.drops);
    G.counts.pieces += pieces.length;
    G.counts.drops += lone.length;
    if (pieces.length) {
      gl.useProgram(G.piece);
      gl.uniform2f(G.U['pRes'] ?? null, w, h);
      upload(
        G,
        pieces.length,
        (b, o) => {
          const pc = pieces[o / PL] as Piece;
          const a = f.drops[pc.i] as PageDrop;
          const c = f.drops[pc.j] as PageDrop;
          b.set(
            [
              pc.ax,
              pc.ay,
              pc.bx,
              pc.by,
              pc.ma,
              pc.mb,
              pc.na,
              pc.nb,
              a.rgb[0] / 255,
              a.rgb[1] / 255,
              a.rgb[2] / 255,
              a.weight,
              c.rgb[0] / 255,
              c.rgb[1] / 255,
              c.rgb[2] / 255,
              c.weight,
              a.warmth,
              a.bright,
              a.halo,
              0,
              c.warmth,
              c.bright,
              c.halo,
              0,
            ],
            o,
          );
        },
        PL,
        G.pinst,
      );
      gl.bindVertexArray(G.pvao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pieces.length);
      gl.bindVertexArray(G.vao);
    }
    gl.useProgram(G.field);
    gl.uniform2f(G.U['fRes'] ?? null, w, h);
    upload(G, lone.length, (b, o) => {
      const d = f.drops[lone[o / FL] ?? -1];
      if (d)
        b.set(
          [
            d.x,
            d.y,
            d.mass,
            0,
            d.rgb[0] / 255,
            d.rgb[1] / 255,
            d.rgb[2] / 255,
            d.weight,
            d.warmth,
            d.bright,
            d.halo,
            0,
          ],
          o,
        );
    });
    if (lone.length) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, lone.length);
    if (f.drawn.glow > 0) {
      gl.bindTexture(gl.TEXTURE_2D, G.tex[0]);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    // 2. inked and lit, over what is already drawn
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    const k = W / w;
    gl.scissor(
      Math.floor(box[0] * k),
      Math.floor((h - box[3]) * k),
      Math.ceil((box[2] - box[0]) * k) + 2,
      Math.ceil((box[3] - box[1]) * k) + 2,
    );
    gl.useProgram(G.ink);
    const U = G.U;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, G.tex[0]);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, G.tex[1]);
    gl.uniform1i(U['uF0'] ?? null, 0);
    gl.uniform1i(U['uF1'] ?? null, 1);
    gl.uniform2f(U['uRes'] ?? null, w, h);
    gl.uniform2f(U['uTexel'] ?? null, 1 / G.fw, 1 / G.fh);
    gl.uniform2f(U['uSpan'] ?? null, fw / G.fw, fh / G.fh);
    gl.uniform1f(U['uDepth'] ?? null, f.depth);
    gl.uniform1f(U['uFade'] ?? null, f.fade);
    gl.uniform1f(U['uSoft'] ?? null, f.soft);
    gl.uniform1f(U['uNight'] ?? null, night ? 1 : 0);
    gl.uniform3f(U['uHorizon'] ?? null, p.ground[0] / 255, p.ground[1] / 255, p.ground[2] / 255);
    gl.uniform3f(U['uEdgeInk'] ?? null, f.ink[0] / 255, f.ink[1] / 255, f.ink[2] / 255);
    gl.uniform3f(U['uLight'] ?? null, light[0], light[1], light[2]);
    gl.uniform1f(U['uLightA'] ?? null, p.lightA);
    gl.uniform4f(U['uDrawn'] ?? null, f.drawn.opacity, f.drawn.translucency, f.drawn.glow, f.drawn.lit);
    gl.uniform2f(U['uLine'] ?? null, f.drawn.outline, f.coloured ? 1 : 0);
    const reach = lightsFor(lights, box);
    const L = new Float32Array(LIGHTS * 4);
    const Ls = new Float32Array(LIGHTS * 2);
    reach.forEach((l, i) => {
      L.set([l.x, l.y, l.depth, l.radius], i * 4);
      Ls.set([l.strength, l.sign], i * 2);
    });
    gl.uniform1i(U['uN'] ?? null, reach.length);
    gl.uniform4fv(U['uL'] ?? null, L);
    gl.uniform2fv(U['uLs'] ?? null, Ls);
    const sh = shadowOf(reach, f, box, f.depth - farthest + GROUND_GAP);
    // the shadow at a point is the ink a shift back toward the light: sample there (the texture's v runs up the page)
    gl.uniform4f(U['uShadow'] ?? null, (-sh[0] * fw) / w, (sh[1] * fh) / h, sh[2], sh[3] * (fw / w / 0.5));
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
  }
  gl.bindVertexArray(null);
}

/** The lights that reach a field, strongest first, as many as the pass reads; shade included. */
function lightsFor(lights: readonly Light[], box: readonly number[]): Light[] {
  const cx = ((box[0] ?? 0) + (box[2] ?? 0)) / 2;
  const cy = ((box[1] ?? 0) + (box[3] ?? 0)) / 2;
  const half = Math.hypot((box[2] ?? 0) - cx, (box[3] ?? 0) - cy);
  // a light falls only on nearer ink, or ink at its own depth that it is not part of (a warm drop's own light lights others)
  return lights
    .filter((l) => l.strength > 0 && l.radius > 0 && Math.hypot(l.x - cx, l.y - cy) < l.radius + half)
    .map((l) => ({ l, s: l.strength * (1 - Math.min(1, Math.hypot(l.x - cx, l.y - cy) / (l.radius + half))) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, LIGHTS)
    .map((x) => x.l);
}

/** Where a field's soft shadow falls (in CSS px, away from its strongest light in front), and how dark it is. */
function shadowOf(
  reach: readonly Light[],
  f: Field,
  box: readonly number[],
  gap: number,
): [number, number, number, number] {
  const cx = ((box[0] ?? 0) + (box[2] ?? 0)) / 2;
  const cy = ((box[1] ?? 0) + (box[3] ?? 0)) / 2;
  const amb = ambientShadow(f.lift);
  const key = reach.find((l) => l.sign > 0 && l.depth > f.depth);
  // with no light in front, a lifted thing still shadows the ground just beneath it (the ambient shadow)
  if (!key) return [0, amb.offset, amb.strength, amb.blur];
  const dz = (key.depth - f.depth) * DEPTH_PX;
  const dx = key.x - cx;
  const dy = key.y - cy;
  const n = Math.hypot(dx, dy, dz) || 1;
  const [sx, sy] = shadowShift([dx / n, dy / n, dz / n], gap + LIFT_DEPTH * f.lift);
  const a = key.strength * Math.max(0, 1 - Math.hypot(dx, dy) / key.radius);
  // the key moves the shadow as much as it is felt here, so a light coming within reach never makes it jump
  const k = Math.min(1, a * 1.5);
  return [sx * k, amb.offset + (sy - amb.offset) * k, Math.max(SHADOW * k, amb.strength), amb.blur];
}

/** No WebGL2: the same field on the CPU, on a coarse grid, unlit. */
function drawCanvas(
  g: CanvasRenderingContext2D,
  items: readonly Item[],
  w: number,
  h: number,
  dpr: number,
  p: Colours,
): void {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const cell = 3;
  const nx = Math.ceil(w / cell);
  const ny = Math.ceil(h / cell);
  const off = document.createElement('canvas');
  off.width = nx;
  off.height = ny;
  const og = off.getContext('2d');
  if (!og) return;
  for (const it of items) {
    if ('light' in it) continue;
    const ds = it.field.drops;
    const { pieces, lone } = keptStrips(it.field.key, ds);
    const img = og.createImageData(nx, ny);
    const px = img.data;
    for (let gy = 0; gy < ny; gy++)
      for (let gx = 0; gx < nx; gx++) {
        const x = (gx + 0.5) * cell;
        const y = (gy + 0.5) * cell;
        let F = 0;
        let r = 0;
        let gg = 0;
        let b = 0;
        let wt = 0;
        let wm = 0;
        // the same field the GPU draws: strips' pieces, and drops on their own
        for (const k of lone) {
          const d = ds[k] as PageDrop;
          const v = shareAt(d, x, y);
          if (!v) continue;
          F += v;
          r += v * d.rgb[0];
          gg += v * d.rgb[1];
          b += v * d.rgb[2];
          wt += v * d.weight;
          wm += v * d.warmth;
        }
        for (const pc of pieces) {
          const { v, s } = pieceAt(pc, x, y);
          if (!v) continue;
          const a = ds[pc.i] as PageDrop;
          const c = ds[pc.j] as PageDrop;
          F += v;
          r += v * (a.rgb[0] + (c.rgb[0] - a.rgb[0]) * s);
          gg += v * (a.rgb[1] + (c.rgb[1] - a.rgb[1]) * s);
          b += v * (a.rgb[2] + (c.rgb[2] - a.rgb[2]) * s);
          wt += v * (a.weight + (c.weight - a.weight) * s);
          wm += v * (a.warmth + (c.warmth - a.warmth) * s);
        }
        // its outline: a band of thin ink at its edge, in the field's ink (cruder than the WebGL2 path's 2 px line)
        const line = it.field.drawn.outline * (1 - Math.min(1, Math.max(0, (thickness(F) - 0.08) / 0.2)));
        const a =
          coverage({ F, weight: F > 0 ? wt / F : 0, warmth: 0, grey: 0 }) * Math.max(it.field.drawn.opacity, line);
        if (a <= 0) continue;
        const j = (gy * nx + gx) * 4;
        const ink = it.field.ink;
        // far ink fades into the horizon; the light it gives does not (as the WebGL2 path)
        const give = Math.min(1, Math.max(0, wm / F + it.field.drawn.glow));
        [r / F, gg / F, b / F].forEach((v, k) => {
          const c = v + ((ink[k] ?? 0) - v) * line;
          px[j + k] = c + ((p.ground[k] ?? 0) - c) * it.field.fade * (1 - give);
        });
        px[j + 3] = 255 * a;
      }
    og.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(off, 0, 0, w, h);
  }
}
