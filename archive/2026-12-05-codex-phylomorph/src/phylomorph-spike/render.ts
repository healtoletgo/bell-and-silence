import type { Carrier, Colour, Field, Light, Material, Mesh, Piece, Thing, Vec } from './ink.ts';

export interface View {
  x: number;
  y: number;
  cx: number;
  cy: number;
}

export interface Lighting {
  position: Vec;
  colour: Colour;
  ambient: number;
  intensity: number;
  behind: number;
}

export function camera(width: number, height: number): View {
  const halfY = Math.max(1.05, (height / width) * 1.34);
  return { x: (width / height) * halfY, y: halfY, cx: 0, cy: 0.91 };
}

const meshVertex = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in float thickness;
uniform vec4 view;
out vec3 world;
out vec3 normal;
out float thick;
void main() {
  world = p; normal = n; thick = thickness;
  gl_Position = vec4((p.xy - view.zw) / view.xy, -p.z * .7, 1.);
}`;

const lightingGLSL = `
uniform vec3 sun;
uniform vec3 sunColour;
uniform vec3 tint;
uniform float ambient, intensity, behind, transmission;
uniform vec4 lamps[4], lampInks[4];
uniform int lampCount;
vec3 localLight(vec3 p) {
  vec3 light = vec3(0.);
  for (int i=0; i<lampCount; i++) {
    vec4 source = lamps[i];
    float d = length((p-source.xyz)*vec3(1.,1.,.5))/source.w;
    light += lampInks[i].rgb * lampInks[i].a * pow(max(0.,1.-d),2.) * 1.45;
  }
  return light;
}
vec3 throughLight(vec3 p, float thickness) {
  float distanceToLight = length((p.xy - sun.xy) * vec2(.65, .51));
  float diffuse = exp(-distanceToLight * distanceToLight * 1.4);
  return sunColour * tint * diffuse * transmission * behind *
    (0.19 + 0.85 * pow(clamp(1. - thickness, 0., 1.), 1.7));
}`;

const meshFragment = `#version 300 es
precision highp float;
in vec3 world;
in vec3 normal;
in float thick;
uniform vec3 colour;
uniform float opacity, glow, textureStrength, litAmount;
uniform int hasCut;
uniform vec4 cutAxis;
uniform vec2 cutValues;
layout(location=0) out vec4 outColour;
layout(location=1) out vec4 outMaterial;

${lightingGLSL}
void main() {
  vec3 n = normalize(normal);
  if (!gl_FrontFacing) n = -n;
  vec3 l = normalize(vec3(sun.xy - world.xy, mix(1.15, -1.1, behind)));
  float facing = max(0., dot(n, l));
  float frontal = abs(n.z);
  float rim = pow(1. - frontal, 2.) * (.15 + .85 * max(0., dot(n.xy, l.xy)));
  float grain = sin(world.x*217. + sin(world.y*121.)*1.1) * sin(world.y*194. + world.z*83.);
  float fibre = .94 + .06 * sin(world.x*478. + world.y*264.);
  vec3 lit = colour * (ambient + intensity * (.14 + .48*facing + .23*frontal));
  lit *= 1. + textureStrength * (.10*grain + (fibre-1.)*.63);
  lit += throughLight(world, thick) * (.95 + .29*rim);
  lit += sunColour * rim * (.055 + .15*behind) * intensity;
  lit += colour * glow * .40;
  lit += localLight(world) * (.38 + .62*frontal);
  lit = mix(colour*(1.+glow*.17),lit,litAmount);
  if (hasCut == 1) {
    float grain = sin(world.x*31. + world.y*23.) * sin(world.y*17. - world.z*27.) * .027;
    float release = clamp((dot(world,cutAxis.xyz)-cutAxis.w)/max(.001,cutValues.x)+grain,.045,.92);
    float support = smoothstep(cutValues.y-.021,cutValues.y+.024,release);
    if (support < .004) discard;
    outColour = vec4(lit*support,support);
    outMaterial = vec4(opacity,0.,0.,1.);
  } else {
    outColour = vec4(lit * opacity, opacity);
    outMaterial = vec4(opacity,0.,0.,1.);
  }
}`;

const tileVertex = `#version 300 es
layout(location=0) in vec2 corner;
uniform vec4 view, box;
uniform float depth;
out vec3 world;
void main() {
  world = vec3(mix(box.xy, box.zw, corner), depth);
  gl_Position = vec4((world.xy-view.zw)/view.xy, -depth*.7, 1.);
}`;

const fieldFragment = `#version 300 es
precision highp float;
in vec3 world;
uniform vec4 drops[96], pigments[96];
uniform int count, hasCarrier;
uniform float cohesion;
uniform sampler2D carrierColour, carrierMaterial, carrierDepth;
uniform vec3 colour;
uniform float opacity, glow, outline, pixelSize;
out vec4 outColour;
${lightingGLSL}
void main() {
  float density = 0.;
  vec2 slope = vec2(0.);
  vec3 pigment = vec3(0.);
  float dropOpacity = 0.;
  for (int i=0; i<count; i++) {
    vec4 d = drops[i];
    vec2 v = world.xy - d.xy;
    float r2 = max(d.z*d.z,.0000001);
    float q = dot(v,v)/r2 + .18;
    if (q > 18.) continue;
    float qInv = 1./q;
    float power = mix(1.95,.91,cohesion);
    float strength = max(0.,pow(qInv,power)-pow(.056,power))*1.16*d.w;
    density += strength;
    slope += v/r2 * strength*qInv;
    pigment += pigments[i].rgb*strength;
    dropOpacity += pigments[i].a*strength;
  }

  float support = 0.;
  float nearest = 1.;
  float coatOpacity = 0.;
  vec3 coat = vec3(0.);
  if (hasCarrier == 1) {
    vec2 px = 1./vec2(textureSize(carrierColour,0));
    vec2 uv = gl_FragCoord.xy * px;
    vec4 here = texture(carrierColour,uv);
    if (here.a > .001) {
      nearest = texture(carrierDepth,uv).r;
      coatOpacity = texture(carrierMaterial,uv).r;
    }
    vec4 blur = (
      texture(carrierColour,uv+vec2(px.x*2.,0.)) + texture(carrierColour,uv-vec2(px.x*2.,0.)) +
      texture(carrierColour,uv+vec2(0.,px.y*2.)) + texture(carrierColour,uv-vec2(0.,px.y*2.))
    )*.25;
    support = max(here.a*1.34,blur.a*.56);
    coat = (here.rgb+blur.rgb*.5) / max(here.a+blur.a*.5,.0001);
  }

  float field = density+support;
  float aa = clamp(fwidth(field)*.5 + pixelSize*8., .13, .35);
  float fill = smoothstep(.94-aa, .94+aa, field);
  float band = fill*(1.-smoothstep(1.02,1.62,field));
  float thin = 1.-smoothstep(.68,3.2,field);
  float rim = clamp(.68 + dot(normalize(slope+vec2(.0001)),normalize(sun.xy-world.xy))*.27,0.,1.);
  vec3 base = density>.0001 ? pigment/density : colour;
  vec3 liquid = base*(ambient+.37*intensity+.26*rim+.34*glow);
  liquid += throughLight(world,1.-thin) + localLight(world)*.57;
  liquid += mix(base,sunColour,.16)*band*glow*.25;
  vec3 surface = mix(liquid,coat,support / max(field,.0001));
  float materialAlpha = (dropOpacity + support*coatOpacity)/max(field,.0001);
  float alpha = (fill*(1.-outline)+band*outline)*materialAlpha;
  float halo = (smoothstep(.075,.52,field)-fill*.62)*glow*.26;
  halo *= max(.18,thin)*materialAlpha;
  halo *= 1.-smoothstep(.36,1.33,support);
  vec3 haloColour = mix(base,sunColour,.13);
  if (alpha+halo < .002) discard;
  gl_FragDepth = nearest<1. ? nearest : gl_FragCoord.z;
  outColour = vec4(surface*alpha+haloColour*halo*(1.-alpha),alpha+halo*(1.-alpha));
}`;

const lightFragment = `#version 300 es
precision highp float;
in vec3 world;
uniform vec4 source;
uniform vec3 colour;
uniform float strength;
out vec4 outColour;
void main() {
  float r = length(world.xy-source.xy)/source.z;
  float falloff = (1.-smoothstep(0.,1.,r))*exp(-3.8*r*r);
  float a = falloff*strength;
  outColour = vec4(colour*a, a);
}`;

type GL = WebGL2RenderingContext;
type Uniforms = Record<string, WebGLUniformLocation | null>;
interface Pass {
  program: WebGLProgram;
  u: Uniforms;
}

function pass(gl: GL, vertex: string, fragment: string, names: string[]): Pass {
  function compile(type: number, source: string): WebGLShader {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Could not create a shader.');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader compilation failed.');
    return shader;
  }
  const program = gl.createProgram();
  if (!program) throw new Error('Could not create the ink program.');
  const vs = compile(gl.VERTEX_SHADER, vertex);
  const fs = compile(gl.FRAGMENT_SHADER, fragment);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program) ?? 'Shader link failed.');
  return { program, u: Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)])) };
}

const shaded = [
  'view',
  'colour',
  'opacity',
  'glow',
  'sun',
  'sunColour',
  'ambient',
  'intensity',
  'behind',
  'tint',
  'transmission',
  'lamps[0]',
  'lampInks[0]',
  'lampCount',
];
interface Geometry {
  vao: WebGLVertexArrayObject;
  points: WebGLBuffer;
  normals: WebGLBuffer;
  thickness: WebGLBuffer;
  version: number;
}

export function renderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true });
  if (!gl) throw new Error('This explorer needs WebGL 2.');
  const surfaces = pass(gl, meshVertex, meshFragment, [
    ...shaded,
    'textureStrength',
    'litAmount',
    'hasCut',
    'cutAxis',
    'cutValues',
  ]);
  const fields = pass(gl, tileVertex, fieldFragment, [
    ...shaded,
    'box',
    'depth',
    'drops[0]',
    'pigments[0]',
    'hasCarrier',
    'carrierColour',
    'carrierMaterial',
    'carrierDepth',
    'cohesion',
    'count',
    'outline',
    'pixelSize',
  ]);
  const lights = pass(gl, tileVertex, lightFragment, ['view', 'box', 'depth', 'colour', 'source', 'strength']);
  const geometries = new WeakMap<Mesh, Geometry>();
  const dropBuffer = new Float32Array(96 * 4);
  const colours = new Float32Array(96 * 4);
  let wetTarget:
    | {
        colours: WebGLTexture;
        material: WebGLTexture;
        depth: WebGLTexture;
        frame: WebGLFramebuffer;
        w: number;
        h: number;
      }
    | undefined;

  const target = () => {
    const w = canvas.width,
      h = canvas.height;
    if (wetTarget?.w === w && wetTarget.h === h) return wetTarget;
    if (wetTarget) {
      gl.deleteFramebuffer(wetTarget.frame);
      for (const texture of [wetTarget.colours, wetTarget.material, wetTarget.depth]) gl.deleteTexture(texture);
    }
    const frame = gl.createFramebuffer();
    if (!frame) throw new Error('Could not allocate the ink carrier.');
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    const attach = (format: number, slot: number, sampling: number) => {
      const texture = gl.createTexture();
      if (!texture) throw new Error('Could not allocate an ink texture.');
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, sampling);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, sampling);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, slot, gl.TEXTURE_2D, texture, 0);
      return texture;
    };
    const colourTarget = attach(gl.RGBA8, gl.COLOR_ATTACHMENT0, gl.LINEAR);
    const material = attach(gl.RGBA8, gl.COLOR_ATTACHMENT1, gl.LINEAR);
    const depth = attach(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, gl.NEAREST);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error('The ink carrier is incomplete.');
    wetTarget = { colours: colourTarget, material, depth, frame, w, h };
    return wetTarget;
  };
  const lampPositions = new Float32Array(4 * 4);
  const lampColours = new Float32Array(4 * 4);
  let lampCount = 0;
  const tile = gl.createVertexArray();
  gl.bindVertexArray(tile);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const initMesh = (surface: Mesh): Geometry => {
    const vao = gl.createVertexArray();
    const points = gl.createBuffer();
    const normals = gl.createBuffer();
    const thickness = gl.createBuffer();
    if (!vao || !points || !normals || !thickness) throw new Error('Could not reserve the mesh buffers.');
    gl.bindVertexArray(vao);
    const attributes = [
      [points, 3],
      [normals, 3],
      [thickness, 1],
    ] as const;
    for (const [index, [buffer, size]] of attributes.entries()) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, size, gl.FLOAT, false, 0, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, surface.indices, gl.STATIC_DRAW);
    const value = { vao, points, normals, thickness, version: -1 };
    geometries.set(surface, value);
    return value;
  };

  function pose(u: Uniforms, view: View): void {
    gl?.uniform4f(u['view'] ?? null, view.x, view.y, view.cx, view.cy);
  }

  const setMaterial = (u: Uniforms, material: Material, light: Lighting): void => {
    gl.uniform3f(u['colour'] ?? null, ...material.colour);
    gl.uniform1f(u['opacity'] ?? null, material.opacity ?? 1);
    gl.uniform1f(u['glow'] ?? null, material.glow ?? 0);
    gl.uniform1f(u['outline'] ?? null, material.outline ?? 0);
    gl.uniform1f(u['textureStrength'] ?? null, material.texture ?? 0);
    gl.uniform1f(u['litAmount'] ?? null, material.lit ?? 1);
    gl.uniform1f(u['transmission'] ?? null, material.transmission ?? 0);
    gl.uniform3f(u['tint'] ?? null, ...(material.tint ?? material.colour));
    gl.uniform3f(u['sun'] ?? null, ...light.position);
    gl.uniform3f(u['sunColour'] ?? null, ...light.colour);
    gl.uniform1f(u['ambient'] ?? null, light.ambient);
    gl.uniform1f(u['intensity'] ?? null, light.intensity);
    gl.uniform1f(u['behind'] ?? null, light.behind);
    gl.uniform1i(u['lampCount'] ?? null, lampCount);
    if (lampCount) {
      gl.uniform4fv(u['lamps[0]'] ?? null, lampPositions, 0, lampCount * 4);
      gl.uniform4fv(u['lampInks[0]'] ?? null, lampColours, 0, lampCount * 4);
    }
  };

  const drawMesh = (surface: Mesh, material: Material, view: View, lighting: Lighting, carrier?: Carrier): void => {
    const data = geometries.get(surface) ?? initMesh(surface);
    gl.bindVertexArray(data.vao);
    if (data.version !== surface.version) {
      const attributes = [
        [data.points, surface.points],
        [data.normals, surface.normals],
        [data.thickness, surface.thickness],
      ] as const;
      for (const [buffer, values] of attributes) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        if (data.version < 0) gl.bufferData(gl.ARRAY_BUFFER, values, gl.DYNAMIC_DRAW);
        else gl.bufferSubData(gl.ARRAY_BUFFER, 0, values);
      }
      data.version = surface.version;
    }
    if (surface.closed && (material.opacity ?? 1) < 0.995) gl.enable(gl.CULL_FACE);
    else gl.disable(gl.CULL_FACE);
    gl.useProgram(surfaces.program);
    pose(surfaces.u, view);
    setMaterial(surfaces.u, material, lighting);
    gl.uniform1i(surfaces.u['hasCut'] ?? null, carrier ? 1 : 0);
    if (carrier) {
      gl.uniform4f(surfaces.u['cutAxis'] ?? null, ...carrier.cut.axis, carrier.cut.start);
      gl.uniform2f(surfaces.u['cutValues'] ?? null, carrier.cut.extent, carrier.cut.progress);
    }
    gl.drawElements(gl.TRIANGLES, surface.indices.length, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.CULL_FACE);
  };

  const drawField = (field: Field, material: Material, view: View, lighting: Lighting): void => {
    const count = Math.min(field.drops.length, 96);
    if (!count && !field.carrier) return;
    const backing = field.carrier ? target() : undefined;
    if (backing && field.carrier) {
      for (let i = 0; i < 3; i++) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, backing.frame);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      for (const { shape, material: skin } of field.carrier.pieces) {
        if ((skin.opacity ?? 1) > 0.001) drawMesh(shape, skin, view, lighting, field.carrier);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
    }
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < count; i++) {
      const drop = field.drops[i];
      if (!drop) continue;
      const [x, y] = drop.point;
      const r = drop.radius * 4.25;
      dropBuffer.set([x, y, drop.radius, drop.weight], i * 4);
      colours.set([...(drop.colour ?? material.colour), drop.opacity ?? material.opacity ?? 1], i * 4);
      x0 = Math.min(x0, x - r);
      x1 = Math.max(x1, x + r);
      y0 = Math.min(y0, y - r);
      y1 = Math.max(y1, y + r);
    }
    if (backing) {
      x0 = view.cx - view.x;
      y0 = view.cy - view.y;
      x1 = view.cx + view.x;
      y1 = view.cy + view.y;
    }
    gl.useProgram(fields.program);
    gl.bindVertexArray(tile);
    const u = fields.u;
    pose(u, view);
    setMaterial(u, material, lighting);
    gl.uniform4f(u['box'] ?? null, x0, y0, x1, y1);
    gl.uniform1f(u['depth'] ?? null, field.depth);
    gl.uniform1i(u['count'] ?? null, count);
    gl.uniform1f(u['pixelSize'] ?? null, (2 * view.y) / canvas.height);
    gl.uniform1i(u['hasCarrier'] ?? null, backing ? 1 : 0);
    gl.uniform1f(u['cohesion'] ?? null, field.cohesion ?? 0.55);
    if (count) {
      gl.uniform4fv(u['drops[0]'] ?? null, dropBuffer, 0, count * 4);
      gl.uniform4fv(u['pigments[0]'] ?? null, colours, 0, count * 4);
    }
    if (backing) {
      const inputs = [backing.colours, backing.material, backing.depth];
      for (const [i, name] of ['carrierColour', 'carrierMaterial', 'carrierDepth'].entries()) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, inputs[i] ?? null);
        gl.uniform1i(u[name] ?? null, i);
      }
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  return (scene: ReadonlyMap<string, Thing>, view: View, lighting: Lighting): void => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const pieces = Array.from(scene.values()).flatMap((thing) => thing.pieces);
    const activeLights = pieces.flatMap(({ shape, material }) =>
      shape.kind === 'light' ? ([{ shape, material }] satisfies { shape: Light; material: Material }[]) : [],
    );
    lampCount = Math.min(activeLights.length, 4);
    for (let i = 0; i < lampCount; i++) {
      const entry = activeLights[i];
      if (!entry) continue;
      lampPositions.set([...entry.shape.point, entry.shape.radius], i * 4);
      lampColours.set([...entry.material.colour, entry.shape.strength], i * 4);
    }
    const later: Piece[] = [];
    for (const piece of pieces) {
      const { shape, material } = piece;
      if ((material.opacity ?? 1) <= 0.001) continue;
      if (shape.kind === 'mesh' && (material.opacity ?? 1) >= 0.995) drawMesh(shape, material, view, lighting);
      else later.push(piece);
    }
    gl.depthMask(false);
    const depthOf = ({ shape, order }: Piece): number => {
      if (order !== undefined) return order;
      if (shape.kind === 'field') return shape.depth;
      if (shape.kind === 'light') return shape.point[2];
      // Centre of depth extent, evaluated once per mesh per frame.
      let near = -Infinity;
      let far = Infinity;
      for (let i = 2; i < shape.points.length; i += 3) {
        const z = shape.points[i] ?? 0;
        near = Math.max(near, z);
        far = Math.min(far, z);
      }
      return (near + far) / 2;
    };
    const ordered = later.map((piece) => ({ piece, depth: depthOf(piece) })).sort((a, b) => a.depth - b.depth);
    for (const {
      piece: { shape, material },
    } of ordered) {
      if (shape.kind === 'mesh') drawMesh(shape, material, view, lighting);
      else if (shape.kind === 'field') drawField(shape, material, view, lighting);
      else {
        const [x, y, z] = shape.point;
        const r = shape.radius;
        gl.useProgram(lights.program);
        gl.bindVertexArray(tile);
        const u = lights.u;
        pose(u, view);
        gl.uniform4f(u['box'] ?? null, x - r, y - r, x + r, y + r);
        gl.uniform1f(u['depth'] ?? null, z);
        gl.uniform4f(u['source'] ?? null, x, y, r, 0);
        gl.uniform3f(u['colour'] ?? null, ...material.colour);
        gl.uniform1f(u['strength'] ?? null, shape.strength);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
    gl.depthMask(true);
    gl.bindVertexArray(null);
  };
}
