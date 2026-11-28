import { Mesh, Program, Renderer, Triangle } from 'ogl'

const vertex = `attribute vec2 position;
varying vec2 coord;
void main() { coord = position * .5 + .5; gl_Position = vec4(position, 0., 1.); }`

const fragment = `precision highp float;
varying vec2 coord;
uniform float time;
uniform float grooves;
float light(float x) { return exp(-x*x); }
void main() {
  vec2 uv = vec2(coord.x, 1.-coord.y);
  float r = fract(uv.x*grooves);
  float normal = sin((r-.5)*2.65);
  float x = uv.x + normal*.024;
  float drift = sin(time*.19), tilt = sin(time*.13+.8);
  float violet = light((x-.94-drift*.055)/.268);
  float jade = light((x-.045-tilt*.035)/.23);
  float a = uv.y-(-.52+1.04*x+.09*sin(6.*uv.x+time*.20)+.078*drift+normal*.043);
  float b = uv.y-(.79+.55*x+.075*cos(6.*uv.x-time*.17)+.055*tilt-normal*.021);
  float facet = .79+.15*normal+smoothstep(.83,1.,r)*.14;
  float rim = .024+.026*uv.x;
  vec3 lavender = vec3(36.,32.,57.)*light(a/.21)
    + facet*(vec3(69.,42.,69.)*light(a/.081)+vec3(56.,63.,59.)*light((a-rim*.72)/rim));
  vec3 mint = vec3(9.,34.,34.)*light(b/.21)
    + facet*(vec3(38.,74.,66.)*light(b/.081)+vec3(47.,54.,48.)*light((b+rim*.64)/rim));
  float grain = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  gl_FragColor = vec4((vec3(13.,16.,22.)+2.*grain+lavender*violet+mint*jade)/255.,1.);
}`

export function mountGlass(canvas: HTMLCanvasElement, still: boolean) {
  const options = { alpha: false, depth: false, antialias: false, powerPreference: 'low-power' as const }
  if (!canvas.getContext('webgl', options)) return
  const renderer = new Renderer({ canvas, ...options, webgl: 1 })
  const gl = renderer.gl
  const uniforms = { time: { value: 0 }, grooves: { value: 78 } }
  const geometry = new Triangle(gl)
  const program = new Program(gl, { vertex, fragment, uniforms, depthTest: false, depthWrite: false })
  const scene = new Mesh(gl, { geometry, program })
  const holder = canvas.parentElement!
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  let frame = 0, last = 0, lost = false
  function draw() {
    renderer.render({ scene })
    canvas.style.opacity = '1'
  }
  function tick(now: number) {
    const elapsed = now - last
    if (elapsed >= 32) {
      uniforms.time.value += Math.min(elapsed / 1000, .1)
      draw()
      last = now
    }
    frame = requestAnimationFrame(tick)
  }
  function sync() {
    cancelAnimationFrame(frame)
    if (document.hidden || lost) return
    draw()
    last = performance.now()
    if (!still && !reduce.matches) frame = requestAnimationFrame(tick)
  }
  function resize() {
    const w = holder.clientWidth, h = holder.clientHeight
    if (!w || !h) return
    renderer.dpr = Math.min(1.35, devicePixelRatio, Math.sqrt(950000/(w*h)))
    renderer.setSize(w, h)
    uniforms.grooves.value = Math.min(86, Math.max(38, w / 15))
    sync()
  }
  function onLost() {
    lost = true
    cancelAnimationFrame(frame)
    canvas.style.opacity = '0'
  }
  const observer = new ResizeObserver(resize)
  observer.observe(holder)
  document.addEventListener('visibilitychange', sync)
  reduce.addEventListener('change', sync)
  canvas.addEventListener('webglcontextlost', onLost)
  resize()
  return () => {
    cancelAnimationFrame(frame)
    observer.disconnect()
    document.removeEventListener('visibilitychange', sync)
    reduce.removeEventListener('change', sync)
    canvas.removeEventListener('webglcontextlost', onLost)
    if (!lost) {
      geometry.remove()
      program.remove()
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
}
