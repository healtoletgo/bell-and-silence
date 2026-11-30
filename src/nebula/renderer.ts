// One WebGL2 context for every nebula drawn (browsers allow only a few contexts at once): the
// player and every still picture share it. `render` returns the same canvas each time, so the
// caller draws it before the next render.
import { pack } from './pack.ts';
import { FRAGMENT, VERTEX } from './shader.ts';
import type { Frame, Nebula } from './types.ts';

/** The nebula is drawn at this share of the canvas's CSS size, and smoothed up: gas is soft. */
const RES = 0.5;

export interface NebulaRenderer {
  /** 'none' when this browser cannot draw nebulae (no WebGL2, the shader failed, or the context is lost) */
  backend(): 'webgl2' | 'none';
  /** what went wrong, when building the shader failed; null when nothing did (no WebGL2, or a context lost for a while, is not a failure) */
  problem: Error | null;
  /** Draw these nebulae over a clear canvas; null when the backend is 'none'. */
  render(nebulae: readonly Nebula[], frame: Frame): HTMLCanvasElement | null;
}

interface Program {
  gl: WebGL2RenderingContext;
  prog: WebGLProgram;
  at: (name: string) => WebGLUniformLocation | null;
}

function build(gl: WebGL2RenderingContext): Program {
  const stage = (type: number, text: string): WebGLShader => {
    const s = gl.createShader(type);
    if (!s) throw new Error('WebGL could not make a shader');
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost())
      throw new Error(`the nebula shader did not compile: ${gl.getShaderInfoLog(s) ?? 'no log'}`);
    return s;
  };
  const prog = gl.createProgram();
  if (!prog) throw new Error('WebGL could not make a program');
  gl.attachShader(prog, stage(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(prog, stage(gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost())
    throw new Error(`the nebula shader did not link: ${gl.getProgramInfoLog(prog) ?? 'no log'}`);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  // one triangle covering the whole target
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(prog, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const cache = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string): WebGLUniformLocation | null => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(prog, name));
    return cache.get(name) ?? null;
  };
  return { gl, prog, at };
}

export function createNebulaRenderer(): NebulaRenderer {
  const canvas = document.createElement('canvas');
  let program: Program | null = null;
  let lost = false;
  const r: NebulaRenderer = {
    problem: null,
    backend: () => (program && !lost ? 'webgl2' : 'none'),
    render(nebulae, frame) {
      if (!program || lost) return null;
      const { gl, at } = program;
      const w = Math.max(1, Math.round(frame.W * RES));
      const h = Math.max(1, Math.round(frame.H * RES));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program.prog);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(at('size'), w, h);
      gl.uniform2f(at('canvasCss'), frame.W, frame.H);
      for (const n of nebulae) {
        const p = pack(n, frame);
        gl.uniform4fv(at('place'), p.place);
        gl.uniform1f(at('angle'), p.angle);
        gl.uniform4fv(at('forms'), p.forms);
        gl.uniform1i(at('formCount'), p.formCount);
        gl.uniform4fv(at('knots'), p.knots);
        gl.uniform1i(at('knotCount'), p.knotCount);
        gl.uniform4fv(at('turbulence'), p.turbulence);
        gl.uniform1f(at('strandAngle'), p.strandAngle);
        gl.uniform3fv(at('outer'), p.outer);
        gl.uniform3fv(at('inner'), p.inner);
        gl.uniform3fv(at('tone'), p.tone);
        gl.uniform1f(at('time'), p.time);
        gl.uniform2fv(at('drift'), p.drift);
        gl.uniform1f(at('seed'), p.seed);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      return canvas;
    },
  };
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
    antialias: false,
    depth: false,
    stencil: false,
  });
  // no WebGL2: the backend is 'none', which is not a failure
  if (!gl) return r;
  const start = (): void => {
    try {
      program = build(gl);
      r.problem = null;
    } catch (err) {
      program = null;
      // lost while building: it is built again when the context comes back, quietly
      if (gl.isContextLost()) lost = true;
      else r.problem = err instanceof Error ? err : new Error(String(err));
    }
  };
  // a lost context (the GPU reset, the tab put away) falls back quietly until it is restored
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    start();
  });
  start();
  return r;
}
