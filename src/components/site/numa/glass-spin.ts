/**
 * Turns a front photo of a glass: the drink is wrapped around a cylinder, so
 * the swirls travel round while the rim, the straw and the light stay put.
 * The photo only shows the front, so the back is its mirror image; a turn of
 * `VUELTA` radians lands exactly on the photo again.
 *
 * Every photo is 1000×1400 with the glass in the same spot (axis at x = 500).
 */
const A = 1.1;
export const VUELTA = A * 4;

const VERT = `attribute vec2 p; varying vec2 v; void main(){ v = vec2(p.x*.5+.5, .5-p.y*.5); gl_Position = vec4(p,0.,1.); }`;

const FRAG = `
precision highp float;
varying vec2 v;
uniform sampler2D foto;
uniform float rot;
const float A = ${A.toFixed(2)};
// Half the glass's width at each height, in photo pixels.
float ancho(float y){
  float w = mix(254., 273., smoothstep(420., 500., y));
  w = mix(w, 251., smoothstep(600., 1210., y));
  float k = clamp((y - 1200.) / 192., 0., 1.);
  return w * sqrt(max(1. - k * k * k, .02));
}
float curva(float y){ return mix(68., 105., smoothstep(430., 1300., y)); }
void main(){
  vec4 base = texture2D(foto, v);
  vec2 px = v * vec2(1000., 1400.);
  float u = clamp((px.x - 500.) / ancho(px.y), -1., 1.);
  float th = asin(u);
  float giro = mod(th + rot + A, 4. * A);
  float f = giro < 2. * A ? giro - A : 3. * A - giro;
  float y2 = px.y + curva(px.y) * (cos(f) - cos(th));
  vec2 q = vec2(500. + ancho(y2) * .97 * sin(f), min(y2, 1380.)) / vec2(1000., 1400.);
  vec4 s = texture2D(foto, q);
  vec3 col = s.a > .01 ? s.rgb / s.a : base.rgb / max(base.a, .01);
  col *= .8 + .2 * cos(th);
  float borde = 376. + 72. * cos(th);
  float vuelta = mod(rot + 2. * A, 4. * A) - 2. * A;
  float m = smoothstep(borde, borde + 24., px.y) * smoothstep(.0, .22, abs(vuelta)) * smoothstep(.0, .3, s.a);
  gl_FragColor = mix(base, vec4(col * base.a, base.a), m);
}`;

/** Draws `img` on `canvas`; returns the function that sets the turn, or null without WebGL. */
export function createGlass(canvas: HTMLCanvasElement, img: HTMLImageElement): ((rot: number) => void) | null {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERT],
    [gl.FRAGMENT_SHADER, FRAG],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  const uRot = gl.getUniformLocation(program, "rot");
  return (rot) => {
    if (gl.isContextLost()) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform1f(uRot, rot);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
}
