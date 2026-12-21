import * as THREE from 'three'
import { buildEnvironment } from './wood'
import { fibreField } from './paper'
import { drawDemo, DEMO_PERIOD } from './padDemos'

// The services notepad, in WebGL. Each page is a mesh that really bends as it
// turns: its angle grows along its length (the free edge leads) and one corner
// leads the other, so it curls rather than swinging like a board. Pages cast
// shadows on the page beneath. Scroll sets a target; each page eases toward it
// every frame with a frame-rate-independent filter, so it never steps.

export type PadPage = { title: string; note: string; tools: string[]; more: number; hand: string }

const INK = '#1d1b19'
const PEN = '#1e6466' // teal fountain-pen ink
const SEGS_S = 56 // along the page
const SEGS_X = 28 // across

export class Pad {
  renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100)
  private pages: { mesh: THREE.Mesh; back: THREE.Mesh; geo: THREE.BufferGeometry; t: number; demoU: { value: THREE.Texture } ; staticDemo: THREE.Texture }[] = []
  private target = 0
  private W = 4.6
  private H = 3.3
  private portrait = false
  private live: HTMLCanvasElement
  private liveTex: THREE.CanvasTexture
  private active = -1
  private clock = new THREE.Clock()
  private raf = 0
  private running = false
  private reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private group = new THREE.Group()
  private base0 = 0
  private lastDemo = -1
  private dirty = true

  constructor(private canvas: HTMLCanvasElement, private data: PadPage[]) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    r.setPixelRatio(Math.min(1.5, devicePixelRatio))
    r.toneMapping = THREE.ACESFilmicToneMapping
    r.toneMappingExposure = 1.05
    r.outputColorSpace = THREE.SRGBColorSpace
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFSoftShadowMap
    r.setClearColor(0x000000, 0)
    this.renderer = r
    this.scene.environment = buildEnvironment(r)
    ;(this.scene as any).environmentIntensity = 0.28

    // lamp from above-right, warm; a cool fill from the window side
    const lamp = new THREE.SpotLight('#ffd3a0', 260, 30, 0.7, 0.85, 1.4)
    lamp.position.set(1.8, 9, 3.4)
    lamp.target.position.set(0, 0, 0)
    lamp.castShadow = true
    lamp.shadow.mapSize.set(1536, 1536)
    lamp.shadow.bias = -0.0004
    lamp.shadow.normalBias = 0.015
    this.scene.add(lamp, lamp.target)
    this.scene.add(new THREE.HemisphereLight('#c9d6ff', '#3a2414', 0.35))

    this.live = document.createElement('canvas')
    this.live.width = this.live.height = 512
    this.liveTex = new THREE.CanvasTexture(this.live)
    this.liveTex.colorSpace = THREE.SRGBColorSpace

    this.scene.add(this.group)
    this.build()
    this.resize()
  }

  /* ---------------- building ---------------- */

  private build() {
    // clear old
    for (const o of [...this.group.children]) this.group.remove(o)
    this.pages = []
    const W = this.W, H = this.H, N = this.data.length
    const T = 0.0045 // page thickness
    const stack = N * T

    // shadow catcher on the (CSS) desk
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.42 }))
    catcher.rotation.x = -Math.PI / 2
    catcher.receiveShadow = true
    this.group.add(catcher)
    // soft contact pool under the open notebook
    const pool = contactPool(W * 2 + 1.2, H + 1.0)
    this.group.add(pool)

    const card = new THREE.MeshStandardMaterial({ color: '#7d6448', roughness: 0.95 })
    // back cover under the right-hand pages
    const backCover = new THREE.Mesh(new THREE.BoxGeometry(W + 0.08, 0.04, H + 0.1), card)
    backCover.position.set(W / 2 + 0.02, 0.02, 0)
    // front cover, already turned over to the left
    const frontCover = new THREE.Mesh(new THREE.BoxGeometry(W + 0.08, 0.04, H + 0.1), new THREE.MeshStandardMaterial({ color: '#2f4a43', roughness: 0.7 }))
    frontCover.position.set(-W / 2 - 0.06, 0.02, 0)
    for (const m of [backCover, frontCover]) { m.castShadow = true; m.receiveShadow = true; this.group.add(m) }
    // the edge of the stack of pages on the right
    const edge = new THREE.Mesh(new THREE.BoxGeometry(W, stack, H), new THREE.MeshStandardMaterial({ color: '#e7ddca', roughness: 0.9 }))
    edge.position.set(W / 2, 0.04 + stack / 2, 0)
    edge.receiveShadow = true; edge.castShadow = true
    this.group.add(edge)
    this.base0 = 0.04 + stack + N * T

    // spiral rings along the binding
    const metal = new THREE.MeshStandardMaterial({ color: '#d8d4cc', metalness: 1, roughness: 0.28 })
    const n = Math.round(H / 0.27)
    for (let i = 0; i < n; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.016, 10, 28, Math.PI * 1.6), metal)
      ring.rotation.z = -Math.PI * 0.3
      ring.position.set(0, this.base0 + 0.0, -H / 2 + 0.16 + i * ((H - 0.32) / (n - 1)))
      ring.castShadow = true
      this.group.add(ring)
    }

    // pages, top one first
    const fibre = new THREE.CanvasTexture(fibreField())
    fibre.wrapS = fibre.wrapT = THREE.RepeatWrapping
    fibre.colorSpace = THREE.NoColorSpace
    const backTex = new THREE.CanvasTexture(pageBack(this.portrait))
    backTex.colorSpace = THREE.SRGBColorSpace
    this.data.forEach((d, i) => {
      const geo = new THREE.PlaneGeometry(W, H, SEGS_S, SEGS_X)
      const tex = new THREE.CanvasTexture(drawPage(d, i, N, this.portrait))
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 8
      const sd = document.createElement('canvas'); sd.width = sd.height = 512
      drawDemo(sd.getContext('2d')!, i, DEMO_PERIOD * 0.8)
      const staticDemo = new THREE.CanvasTexture(sd); staticDemo.colorSpace = THREE.SRGBColorSpace
      const demoU = { value: staticDemo as THREE.Texture }
      const mat = new THREE.MeshStandardMaterial({ map: tex, bumpMap: fibre, bumpScale: 0.25, roughness: 0.9, side: THREE.FrontSide })
      const rect = this.portrait ? new THREE.Vector4(0.14, 0.97, 0.94, 0.56) : new THREE.Vector4(0.55, 0.9, 0.96, 0.18)
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uDemo = demoU
        sh.uniforms.uRect = { value: rect }
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D uDemo;\nuniform vec4 uRect;')
          .replace('#include <map_fragment>', `#include <map_fragment>
            {
              vec2 q = vec2((vMapUv.x - uRect.x) / (uRect.z - uRect.x), (vMapUv.y - uRect.w) / (uRect.y - uRect.w));
              if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
                vec4 dm = texture2D(uDemo, q);
                diffuseColor.rgb = mix(diffuseColor.rgb, dm.rgb, dm.a);
              }
            }`)
      }
      mat.customProgramCacheKey = () => 'padpage'
      const mesh = new THREE.Mesh(geo, mat)
      const back = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.95, side: THREE.BackSide }))
      for (const m of [mesh, back]) { m.castShadow = true; m.receiveShadow = true; this.group.add(m) }
      this.pages.push({ mesh, back, geo, t: 0, demoU, staticDemo })
      this.shape(i, 0)
    })
    this.dirty = true
  }

  /** Bend page i to turn amount t (0 flat on the right, 1 turned over onto the left). */
  private shape(i: number, t: number) {
    const { geo } = this.pages[i]
    const p = geo.attributes.position as THREE.BufferAttribute
    const W = this.W, H = this.H, N = this.pages.length
    const T = 0.0045
    // height at the binding: under the unturned stack on the right, on top of the turned stack on the left
    const yRight = this.base0 - i * T
    const yLeft = 0.04 + 0.002 + (i + 1) * T
    const y0 = yRight + (yLeft - yRight) * smooth(0.5, 1, t) + 0.001
    const s = Math.sin(Math.PI * t)
    const theta = Math.PI * t * 0.995
    const bend = 1.35 * s * (1 - 1.5 * t) // the free edge leads, then trails as it lands
    const arch = 0.55 * s // the page bows mid-turn
    const twist = 0.45 * s * (1 - t) // the lower corner leads
    const lift = 0.05 * s
    const ds = W / SEGS_S
    for (let iz = 0; iz <= SEGS_X; iz++) {
      const v = iz / SEGS_X // 0 = far end of the binding, 1 = near end
      const z = -H / 2 + v * H
      let xx = 0, yy = 0
      for (let is = 0; is <= SEGS_S; is++) {
        const k = is / SEGS_S
        // PlaneGeometry(W, H, SEGS_S, SEGS_X): rows are z (top to bottom), columns are x (left to right)
        const idx = iz * (SEGS_S + 1) + is
        p.setXYZ(idx, xx, y0 + yy + lift * Math.sin(Math.PI * Math.min(1, k * 3)), z)
        const phi = theta + bend * k * k + arch * Math.sin(Math.PI * k) * (0.5 - k) + twist * (v - 0.5) * k
        xx += Math.cos(phi) * ds
        yy += Math.sin(phi) * ds
      }
    }
    p.needsUpdate = true
    geo.computeVertexNormals()
    void N
  }

  /* ---------------- state ---------------- */

  /** progress in pages: 0 = first page up, N-1 = last. Pages dwell, then turn. */
  setProgress(p: number) { this.target = p; this.start() }

  get activeIndex() { return this.active }

  resize() {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    const portrait = w / h < 0.9
    if (portrait !== this.portrait) {
      this.portrait = portrait
      ;[this.W, this.H] = portrait ? [3.1, 4.1] : [4.4, 3.2]
      this.build()
    }
    if (portrait) { this.camera.fov = 38; this.camera.position.set(1.5, 6.5, 3.4); this.camera.lookAt(1.5, 0, 0.2) }
    else { this.camera.fov = 31; this.camera.position.set(0.25, 8.6, 5.6); this.camera.lookAt(0.25, 0, 0.95) }
    this.camera.updateProjectionMatrix()
    this.dirty = true
    if (!this.running) this.frame(0)
  }

  start() {
    if (this.running) return
    this.running = true
    this.clock.getDelta()
    const loop = () => {
      if (!this.running) return
      this.frame(Math.min(1 / 30, this.clock.getDelta()))
      this.raf = requestAnimationFrame(loop)
    }
    this.raf = requestAnimationFrame(loop)
  }
  stop() { this.running = false; cancelAnimationFrame(this.raf) }

  private frame(dt: number) {
    const N = this.pages.length
    let moving = false
    for (let i = 0; i < N; i++) {
      const pg = this.pages[i]
      // dwell on each page: the turn happens in the back half of its scroll span
      const raw = i === N - 1 ? 0 : smooth(0.35, 0.95, this.target - i)
      const k = this.reduce ? 1 : 1 - Math.exp(-dt * 5.2)
      const next = pg.t + (raw - pg.t) * k
      if (Math.abs(next - pg.t) > 0.0004 || this.dirty) {
        pg.t = Math.abs(raw - next) < 0.0004 ? raw : next
        this.shape(i, pg.t)
        moving = true
      }
    }
    // the page that is up runs its demo
    const act = Math.min(N - 1, Math.max(0, Math.floor(this.target + 0.5)))
    if (act !== this.active && !this.reduce) {
      if (this.active >= 0) this.pages[this.active].demoU.value = this.pages[this.active].staticDemo
      this.active = act
      this.pages[act].demoU.value = this.liveTex
      this.lastDemo = -1
    }
    const now = performance.now() / 1000
    const step = Math.floor(now * 30) // demo at 30 fps is plenty
    if (step !== this.lastDemo && !this.reduce) {
      this.lastDemo = step
      drawDemo(this.live.getContext('2d')!, this.active, now % DEMO_PERIOD)
      this.liveTex.needsUpdate = true
      moving = true
    }
    if (moving || this.dirty) this.renderer.render(this.scene, this.camera)
    this.dirty = false
  }

  dispose() {
    this.stop()
    this.renderer.dispose()
  }
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

function contactPool(w: number, d: number) {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d')!
  const grd = g.createRadialGradient(64, 64, 10, 64, 64, 64)
  grd.addColorStop(0, 'rgba(0,0,0,.55)'); grd.addColorStop(0.6, 'rgba(0,0,0,.25)'); grd.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128)
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }))
  m.rotation.x = -Math.PI / 2
  m.position.y = 0.002
  return m
}

/* ---------------- page artwork (Canvas 2D) ---------------- */

function ruled(g: CanvasRenderingContext2D, w: number, h: number, margin: number, top: number, gap: number) {
  g.fillStyle = '#f3ede1'
  g.fillRect(0, 0, w, h)
  g.globalAlpha = 0.16
  g.globalCompositeOperation = 'multiply'
  g.drawImage(fibreField(), 0, 0, w, h)
  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
  g.strokeStyle = 'rgba(70,110,150,.28)'
  g.lineWidth = 2
  for (let y = top; y < h - 20; y += gap) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke() }
  g.strokeStyle = 'rgba(200,80,70,.55)'
  g.lineWidth = 2.5
  g.beginPath(); g.moveTo(margin, 0); g.lineTo(margin, h); g.stroke()
  // punched holes along the top
  g.fillStyle = '#2a1e16'
  const n = Math.round(h / 76)
  for (let i = 0; i < n; i++) { g.beginPath(); g.arc(30, 50 + i * ((h - 100) / (n - 1)), 12, 0, Math.PI * 2); g.fill() }
}

function wrapText(g: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number) {
  const words = text.split(' '); let line = ''; let yy = y
  for (const w of words) {
    const t = line ? line + ' ' + w : w
    if (g.measureText(t).width > max && line) { g.fillText(line, x, yy); line = w; yy += lh } else line = t
  }
  g.fillText(line, x, yy)
  return yy
}

function drawPage(d: PadPage, i: number, N: number, portrait: boolean) {
  const c = document.createElement('canvas')
  const [w, h] = portrait ? [1000, 1322] : [1400, 1004]
  c.width = w; c.height = h
  const g = c.getContext('2d')!
  const gap = 56
  ruled(g, w, h, portrait ? 92 : 120, 112, gap)
  g.textBaseline = 'alphabetic'
  g.fillStyle = PEN
  g.font = '700 44px Caveat, cursive'
  g.fillText(`${i + 1} / ${N}`, w - 150, 104)
  const x = portrait ? 130 : 160
  let y = portrait ? 800 : 214
  g.fillStyle = INK
  g.font = '700 66px "Funnel Display", system-ui, sans-serif'
  y = wrapText(g, d.title, x, y, portrait ? 760 : 600, 70)
  g.font = '400 31px "Funnel Sans", system-ui, sans-serif'
  g.fillStyle = '#3d3934'
  y = wrapText(g, d.note, x, y + 56, portrait ? 780 : 600, 40)
  g.fillStyle = INK
  g.font = '600 35px "Funnel Sans", system-ui, sans-serif'
  let ly = Math.ceil((y + 30 - 112) / gap) * gap + 112 + gap - 14
  const shown = d.tools.slice(0, portrait ? 4 : 6)
  for (const t of shown) { g.fillText(t, x, ly); ly += gap }
  if (d.more > 0) { g.fillStyle = PEN; g.font = '700 40px Caveat, cursive'; g.fillText(`and ${d.more + (d.tools.length - shown.length)} more`, x, ly) }
  // the handwritten note
  g.save()
  g.fillStyle = PEN
  g.font = '700 46px Caveat, cursive'
  if (portrait) { g.translate(520, 690); g.rotate(-0.04); g.fillText(d.hand, -300, 0) }
  else { g.translate(800, 930); g.rotate(-0.05); g.fillText(d.hand, 0, 0) }
  g.restore()
  return c
}

function pageBack(portrait: boolean) {
  const c = document.createElement('canvas')
  const [w, h] = portrait ? [500, 661] : [700, 502]
  c.width = w; c.height = h
  const g = c.getContext('2d')!
  ruled(g, w, h, -10, 56, 28)
  return c
}
