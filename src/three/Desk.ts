import * as THREE from 'three'
import { buildEnvironment, chamferBox, woodMat } from './wood'
import { drawDocument, drawFace, paperCanvas, paperMaterial, sheetGeometry, type Mood } from './paper'

// The hero: a desk in late-afternoon window light. 1 unit = 10 cm.
// Light reaches the desk only through a window in an unseen wall, so the
// working area sits in a sun patch crossed by the window bars, and the rest
// of the desk falls into soft room shade (where the page's words sit).

const A4 = { w: 2.1, d: 2.97 }
const TRAY = { x: 0.9, z: 0.5, w: 2.62, d: 3.46, wall: 0.13, h: 0.3, base: 0.07 }

type Falling = { mesh: THREE.Group; from: THREE.Vector3; to: THREE.Vector3; r0: THREE.Euler; r1: THREE.Euler; t: number; dur: number; s0?: number; s1?: number }
export type DeskSample = { label: string; name: string; kind: string | null }
export type DeskOpts = { samples?: DeskSample[]; onPick?: (label: string) => void; onHover?: (label: string | null, x: number, y: number) => void }

// where the sample files lie on the desk, in the lamp's pool and around it
const SPOTS: [number, number, number][] = [[3.35, 2.45, 0.16], [5.0, 1.05, -0.26], [3.65, -0.55, 0.3], [5.25, -0.75, 0.14], [1.05, -3.45, -0.1], [4.7, -3.6, 0.12], [-0.9, -3.0, 0.22]]
export type DeskFile = { name: string; kind: string | null }

export class Desk {
  renderer: THREE.WebGLRenderer
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100)
  sun: THREE.SpotLight
  lamp!: THREE.SpotLight
  private faceCanvas: HTMLCanvasElement
  private faceBase: HTMLCanvasElement
  private faceTex: THREE.CanvasTexture
  private mood: Mood = 'idle'
  private look = new THREE.Vector2()
  private lookS = new THREE.Vector2()
  private drawn = ''
  private blinkUntil = 0
  private nextBlink = 2
  private pipPos = new THREE.Vector3(TRAY.x + 2.1, 0.55, -2.75)
  private pipBase = new THREE.Vector3()
  private oak!: THREE.Material
  private stack: THREE.Group[] = []
  private dropped: THREE.Group[] = []
  private falling: Falling[] = []
  private clock = new THREE.Clock()
  private raf = 0
  private running = false
  private reduce: boolean
  private exposure = 1
  private exposureTo = 1
  private offset = 0
  private seed = 1
  cam = { x: 2.4, y: 11.4, z: 11.2, lx: 2.0, ly: 0.2, lz: -1.0 }
  camN = { x: 0.2, y: 11.5, z: 9.5, lx: 0.2, ly: 0.2, lz: -0.3 }

  private samples: { label: string; obj: THREE.Group; home: THREE.Vector3; rot: THREE.Euler; lift: number }[] = []
  private picked = -1
  private hovered = -1
  private ray = new THREE.Raycaster()
  private ndc = new THREE.Vector2(9, 9)
  private pointerDirty = false
  private lastClient = { x: 0, y: 0 }

  constructor(private canvas: HTMLCanvasElement, private opts: DeskOpts = {}) {
    this.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' })
    r.setPixelRatio(Math.min(1.5, devicePixelRatio))
    r.toneMapping = THREE.ACESFilmicToneMapping
    r.toneMappingExposure = 1
    r.outputColorSpace = THREE.SRGBColorSpace
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFSoftShadowMap
    r.setClearColor(0x0d0907, 1)
    this.renderer = r

    const env = buildEnvironment(r)
    this.scene.environment = env
    ;(this.scene as any).environmentIntensity = 0.16
    this.scene.background = new THREE.Color('#0d0907')

    // room bounce: warm from the desk, cool-neutral from above
    this.scene.add(new THREE.HemisphereLight('#9fb0d8', '#2a180c', 0.32))

    // evening: moonlight through the window, cool and faint, projecting the panes
    const sun = new THREE.SpotLight('#9db6ff', 150, 40, 0.62, 0.0, 1.6)
    sun.position.set(-9, 10, 3)
    sun.target.position.set(1.4, 0, -0.4)
    sun.map = windowCookie()
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.bias = -0.0002
    sun.shadow.normalBias = 0.02
    sun.shadow.radius = 4
    this.scene.add(sun, sun.target)
    this.sun = sun

    // the desk lamp: a warm pool over the tray, the brightest thing in the room
    const lamp = new THREE.SpotLight('#ffd9b0', 560, 30, 0.6, 1, 1.5)
    lamp.position.set(3.4, 9.5, 1.2)
    lamp.target.position.set(1.7, 0, -0.5)
    lamp.castShadow = true
    lamp.shadow.mapSize.set(2048, 2048)
    lamp.shadow.bias = -0.0003
    lamp.shadow.normalBias = 0.02
    this.scene.add(lamp, lamp.target)
    this.lamp = lamp

    this.buildDesk()
    this.buildTray()
    this.buildProps()

    // Pip, a folded place card
    this.faceBase = paperCanvas(512, 352, '#f8f4ec')
    this.faceCanvas = document.createElement('canvas')
    this.faceCanvas.width = 512
    this.faceCanvas.height = 352
    this.faceTex = new THREE.CanvasTexture(this.faceCanvas)
    this.buildPip()

    // a resting stack in the tray
    for (let i = 0; i < 3; i++) {
      const s = this.sheet(blankDoc(i + 3), i * 3 + 2, i === 2 ? 0.05 : 0)
      s.position.set(TRAY.x + (i - 1) * 0.04, TRAY.base + 0.006 + i * 0.02, TRAY.z + (i % 2 ? 0.04 : -0.03))
      s.rotation.y = (i - 1) * 0.025
      this.scene.add(s)
      this.stack.push(s)
    }

    // sample files lying on the desk: click one to try it
    ;(opts.samples ?? []).forEach((smp, i) => {
      const spot = SPOTS[i % SPOTS.length]
      const g = this.sheet(drawDocument(smp.name, smp.kind, 40 + i, false, true), 40 + i, 0.035)
      g.scale.setScalar(0.66)
      g.position.set(spot[0], 0.004 + i * 0.0005, spot[1])
      g.rotation.y = spot[2]
      g.userData.file = { name: smp.name, kind: smp.kind }
      this.scene.add(g)
      this.samples.push({ label: smp.label, obj: g, home: g.position.clone(), rot: g.rotation.clone(), lift: 0 })
    })
    canvas.addEventListener('pointermove', this.onMove)
    canvas.addEventListener('pointerleave', this.onLeave)
    canvas.addEventListener('click', this.onClick)

    // contact shadows: soft dark pools where things meet the desk
    this.contact(TRAY.x, TRAY.z, TRAY.w + 0.9, TRAY.d + 0.9, 0.5, -0.04)
    this.contact(this.pipBase.x, this.pipBase.z, 2.3, 1.1, 0.42, 0.32)
    this.contact(6.1, -2.2, 1.3, 1.3, 0.55, 0)
    this.contact(-0.85, 2.65, 2.1, 0.32, 0.38, -0.55)

    this.resize()
    this.drawFace(true)
  }

  /* ---------------- building ---------------- */

  private contact(x: number, z: number, w: number, d: number, strength: number, rot: number) {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64)
    grd.addColorStop(0, `rgba(0,0,0,${strength})`)
    grd.addColorStop(0.55, `rgba(0,0,0,${strength * 0.45})`)
    grd.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 128, 128)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }))
    m.rotation.x = -Math.PI / 2
    m.rotation.z = rot
    m.position.set(x, 0.002, z)
    m.renderOrder = -1
    this.scene.add(m)
  }

  private buildDesk() {
    const oak = woodMat(this.renderer, { pale: 0x76513a, dark: 0x2a180d, rough: 0.5, grain: 1.1, axis: 0, ringFreq: 20, offAxis: 1.5, bump: 0.08, rays: 0.45, checks: 0.06 })
    this.oak = oak
    ;(oak as any).clearcoat = 0.38
    ;(oak as any).clearcoatRoughness = 0.32
    const top = chamferBox(34, 0.5, 22, 0.03, oak)
    top.position.set(0, -0.25, -2)
    top.castShadow = false
    this.scene.add(top)
  }

  private buildTray() {
    const walnut = () => woodMat(this.renderer, { pale: 0xdcc296, dark: 0x9a774d, rough: 0.5, grain: 1.4, axis: 2, ringFreq: 16, offAxis: 1.4, bump: 0.09, rays: 0.5 })
    const { x, z, w, d, wall, h, base } = TRAY
    const g = new THREE.Group()
    const b = chamferBox(w + wall * 2, base, d + wall * 2, 0.02, walnut())
    b.position.set(0, base / 2, 0)
    g.add(b)
    const long = (sx: number) => { const m = chamferBox(wall, h, d + wall * 2, 0.025, walnut()); m.position.set(sx * (w / 2 + wall / 2), h / 2, 0); return m }
    const short = (sz: number) => { const m = chamferBox(w, h * 0.82, wall, 0.025, walnut()); m.position.set(0, (h * 0.82) / 2, sz * (d / 2 + wall / 2)); return m }
    g.add(long(-1), long(1), short(-1), short(1))
    g.position.set(x, 0, z)
    g.rotation.y = -0.04
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
    this.scene.add(g)
  }

  private buildProps() {
    // mug
    const pts: THREE.Vector2[] = []
    const R = 0.43, H = 0.98, T = 0.035
    pts.push(new THREE.Vector2(0, 0), new THREE.Vector2(R - 0.05, 0), new THREE.Vector2(R, 0.04), new THREE.Vector2(R + 0.01, H - 0.02), new THREE.Vector2(R, H), new THREE.Vector2(R - T, H), new THREE.Vector2(R - T - 0.005, 0.1), new THREE.Vector2(0, 0.08))
    const glaze = new THREE.MeshPhysicalMaterial({ color: '#efe8dc', roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.18 })
    const mug = new THREE.Group()
    const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 64), glaze)
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.052, 18, 40, Math.PI * 1.15), glaze)
    handle.position.set(R + 0.02, 0.5, 0)
    handle.rotation.z = -Math.PI * 0.575
    const coffee = new THREE.Mesh(new THREE.CircleGeometry(R - T - 0.004, 48), new THREE.MeshPhysicalMaterial({ color: '#2b170b', roughness: 0.08, clearcoat: 1 }))
    coffee.rotation.x = -Math.PI / 2
    coffee.position.y = H - 0.16
    mug.add(body, handle, coffee)
    mug.position.set(6.1, 0, -2.2)
    mug.rotation.y = 2.4
    mug.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
    this.scene.add(mug)

    // pencil
    const pencil = new THREE.Group()
    const paint = new THREE.MeshPhysicalMaterial({ color: '#e2a92e', roughness: 0.38, clearcoat: 0.55, clearcoatRoughness: 0.3 })
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6), paint)
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.05, 0.24, 6), new THREE.MeshStandardMaterial({ color: '#dcb88f', roughness: 0.85 }))
    cone.position.y = 0.87
    const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.013, 0.06, 12), new THREE.MeshStandardMaterial({ color: '#2a2a2c', roughness: 0.45, metalness: 0.3 }))
    lead.position.y = 0.97
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.053, 0.053, 0.12, 28), new THREE.MeshStandardMaterial({ color: '#c8bfa8', roughness: 0.28, metalness: 1 }))
    ferrule.position.y = -0.81
    const eraser = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.11, 28), new THREE.MeshStandardMaterial({ color: '#e39b92', roughness: 0.92 }))
    eraser.position.y = -0.925
    pencil.add(shaft, cone, lead, ferrule, eraser)
    pencil.rotation.z = Math.PI / 2
    const holder = new THREE.Group()
    holder.add(pencil)
    holder.position.set(-0.85, 0.05, 2.65)
    holder.rotation.y = -0.55
    holder.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
    this.scene.add(holder)
  }

  private buildPip() {
    const W = 1.95, H = 1.34, lean = 0.3
    const mat = paperMaterial(this.faceTex, { rough: 0.88 })
    const backMat = paperMaterial(new THREE.CanvasTexture(paperCanvas(256, 176, '#f4efe4')))
    const geo = new THREE.PlaneGeometry(W, H, 24, 16)
    // a slight bow, as card does
    const p = geo.attributes.position
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / W + 0.5) * Math.PI) * 0.03)
    geo.computeVertexNormals()
    const front = new THREE.Mesh(geo, mat)
    const back = new THREE.Mesh(geo.clone(), backMat)
    const g = new THREE.Group()
    const hinge = new THREE.Group()
    front.position.y = H / 2
    back.position.y = H / 2
    const fA = new THREE.Group(); fA.add(front); fA.rotation.x = -lean
    const bA = new THREE.Group(); bA.add(back); bA.rotation.x = lean; bA.rotation.y = Math.PI
    // both faces share the top fold; place each face's bottom edge on the desk
    const half = Math.sin(lean) * H
    fA.position.z = half
    bA.position.z = -half
    hinge.add(fA, bA)
    g.add(hinge)
    g.position.set(this.pipPos.x, 0, this.pipPos.z)
    g.rotation.y = -0.14
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
    this.scene.add(g)
    this.pipBase.set(this.pipPos.x, 0, this.pipPos.z)
    this.pipPos.set(this.pipPos.x, H * Math.cos(lean) * 0.62, this.pipPos.z + half * 0.5)
  }

  private sheet(c: HTMLCanvasElement, seed: number, lift: number) {
    const tex = new THREE.CanvasTexture(c)
    const mat = paperMaterial(tex)
    const geo = sheetGeometry(A4.w, A4.d, lift, seed)
    const front = new THREE.Mesh(geo, mat)
    const under = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#d9d1c1', roughness: 0.95 }))
    under.position.y = -0.006
    front.castShadow = true; front.receiveShadow = true
    under.castShadow = true; under.receiveShadow = true
    const g = new THREE.Group()
    g.add(front, under)
    g.userData.tex = tex
    return g
  }

  /* ---------------- state ---------------- */

  setMood(m: Mood) {
    this.mood = m
    this.exposureTo = m === 'curious' ? 1.14 : m === 'happy' ? 1.08 : 1
    this.drawFace(true)
  }
  setLook(x: number, y: number) { this.look.set(x, y) }

  /** Files arrive: one printed sheet per file floats down into the tray. */
  drop(files: DeskFile[], fromLabel?: string) {
    this.clearDropped()
    const si = fromLabel ? this.samples.findIndex((x) => x.label === fromLabel) : -1
    if (si >= 0) {
      const smp = this.samples[si]
      this.picked = si
      this.hovered = -1
      const to = new THREE.Vector3(TRAY.x, TRAY.base + 0.006 + this.stack.length * 0.02 + 0.004, TRAY.z)
      const from = smp.obj.position.clone()
      this.falling.push({ mesh: smp.obj, from, to, r0: smp.obj.rotation.clone(), r1: new THREE.Euler(0, -0.05, 0), t: 0, dur: this.reduce ? 0.01 : 0.9, s0: 0.66, s1: 1 })
      this.dropped = []
      return
    }
    const top = this.stack.length
    files.slice(0, 3).forEach((f, i) => {
      this.seed++
      const s = this.sheet(drawDocument(f.name, f.kind, this.seed), this.seed, 0.06)
      const to = new THREE.Vector3(TRAY.x + (i - 1) * 0.06, TRAY.base + 0.006 + (top + i) * 0.02 + 0.004, TRAY.z + i * 0.05)
      const from = to.clone().add(new THREE.Vector3(-1.2 + i * 0.4, 5.5 + i * 0.8, -1.5))
      const r1 = new THREE.Euler(0, -0.09 + i * 0.07, 0)
      const r0 = new THREE.Euler(0.5, -0.9 + i * 0.3, -0.35)
      s.position.copy(this.reduce ? to : from)
      s.rotation.copy(this.reduce ? r1 : r0)
      s.userData.file = f
      this.scene.add(s)
      this.dropped.push(s)
      if (!this.reduce) this.falling.push({ mesh: s, from, to, r0, r1, t: -i * 0.18, dur: 1.15 })
    })
  }

  /** Stamp the top file as done. */
  stamp(on: boolean) {
    const s = this.picked >= 0 ? this.samples[this.picked].obj : this.dropped[this.dropped.length - 1]
    if (!s) return
    const f = s.userData.file as DeskFile
    const tex = s.userData.tex as THREE.CanvasTexture
    tex.image = drawDocument(f.name, f.kind, this.picked >= 0 ? 40 + this.picked : this.seed, on, this.picked >= 0)
    tex.needsUpdate = true
    if (on && !this.reduce) this.falling.push({ mesh: s, from: s.position.clone().add(new THREE.Vector3(0, 0.06, 0)), to: s.position.clone(), r0: s.rotation.clone(), r1: s.rotation.clone(), t: 0, dur: 0.35 })
  }

  clearDropped() {
    if (this.picked >= 0) {
      const smp = this.samples[this.picked]
      const f = smp.obj.userData.file as DeskFile
      const tex = smp.obj.userData.tex as THREE.CanvasTexture
      tex.image = drawDocument(f.name, f.kind, 40 + this.picked, false, true); tex.needsUpdate = true
      this.falling.push({ mesh: smp.obj, from: smp.obj.position.clone(), to: smp.home.clone(), r0: smp.obj.rotation.clone(), r1: smp.rot.clone(), t: 0, dur: this.reduce ? 0.01 : 0.8, s0: 1, s1: 0.66 })
      this.picked = -1
    }
    for (const s of this.dropped) {
      this.scene.remove(s)
      s.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } })
      ;(s.userData.tex as THREE.Texture)?.dispose()
    }
    this.dropped = []
    this.falling = []
  }

  /* ---------------- frame ---------------- */

  resize() {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    // on wide screens, push the desk right so the words sit in the shade on the left
    this.offset = w > 960 ? -w * 0.24 : 0
    if (this.offset) this.camera.setViewOffset(w, h, this.offset, 0, w, h)
    else this.camera.clearViewOffset()
    const narrow = w < 700
    this.camera.fov = narrow ? 40 : 29
    this.camera.updateProjectionMatrix()
  }

  start() {
    if (this.running) return
    this.running = true
    this.canvas.dataset.animationActive = 'true'
    this.clock.getDelta()
    const loop = () => {
      if (!this.running) return
      this.frame(Math.min(1 / 30, this.clock.getDelta()))
      this.raf = requestAnimationFrame(loop)
    }
    this.raf = requestAnimationFrame(loop)
  }
  stop() { this.running = false; cancelAnimationFrame(this.raf); this.canvas.dataset.animationActive = 'false' }

  private frame(dt: number) {
    const t = this.clock.elapsedTime
    // smooth look; gentle parallax
    const k = 1 - Math.exp(-dt * 6)
    this.lookS.lerp(this.look, k)
    const narrow = (this.canvas.clientWidth || 1) < 700
    const c = narrow ? this.camN : this.cam
    const base = new THREE.Vector3(c.x, c.y, c.z)
    const p = this.reduce ? 0 : 1
    this.camera.position.set(base.x + this.lookS.x * 0.35 * p, base.y - this.lookS.y * 0.22 * p, base.z)
    this.camera.lookAt(c.lx, c.ly, c.lz)

    // breath of the light (clouds), very slight
    this.exposure += (this.exposureTo - this.exposure) * k
    this.renderer.toneMappingExposure = this.exposure * (this.reduce ? 1 : 1 + Math.sin(t * 0.35) * 0.015)

    // blink
    if (!this.reduce && t > this.nextBlink) { this.blinkUntil = t + 0.12; this.nextBlink = t + 2.4 + Math.random() * 3 }
    this.drawFace(false, t < this.blinkUntil)

    // falling sheets: drift, flutter, settle
    for (const f of this.falling) {
      f.t += dt
      const u = Math.min(1, Math.max(0, f.t / f.dur))
      const e = 1 - Math.pow(1 - u, 3)
      f.mesh.position.lerpVectors(f.from, f.to, e)
      f.mesh.position.y += Math.sin(u * Math.PI) * 0.15 * (1 - u)
      if (f.s0 !== undefined && f.s1 !== undefined) f.mesh.scale.setScalar(f.s0 + (f.s1 - f.s0) * e)
      f.mesh.rotation.set(
        f.r0.x + (f.r1.x - f.r0.x) * e + Math.sin(u * 9) * 0.12 * (1 - u),
        f.r0.y + (f.r1.y - f.r0.y) * e,
        f.r0.z + (f.r1.z - f.r0.z) * e + Math.cos(u * 7) * 0.1 * (1 - u),
      )
    }
    this.falling = this.falling.filter((f) => f.t < f.dur)

    // hover: the file under the pointer lifts a little toward the lamp
    if (this.pointerDirty) { this.pointerDirty = false; this.pick() }
    this.samples.forEach((smp, i) => {
      if (i === this.picked || this.falling.some((f) => f.mesh === smp.obj)) return
      const want = i === this.hovered ? 1 : 0
      smp.lift += (want - smp.lift) * (1 - Math.exp(-dt * 14))
      smp.obj.position.y = smp.home.y + smp.lift * 0.16
      smp.obj.rotation.x = -smp.lift * 0.08
    })
    this.renderer.render(this.scene, this.camera)
  }

  private drawFace(force: boolean, blink = false) {
    // where the pointer is, relative to Pip on screen
    const sp = this.pipPos.clone().project(this.camera)
    const lx = Math.max(-1, Math.min(1, (this.lookS.x * 1.4 - sp.x) * 0.9))
    const ly = Math.max(-1, Math.min(1, (-this.lookS.y * 1.2 + sp.y) * 0.9 - 0.15))
    const key = `${this.mood}|${lx.toFixed(2)}|${ly.toFixed(2)}|${blink}`
    if (!force && key === this.drawn) return
    this.drawn = key
    drawFace(this.faceCanvas, this.faceBase, this.mood, lx, ly, blink)
    this.faceTex.needsUpdate = true
  }

  /** Render a flat, evenly lit patch of the same oak to an image, for the page below the hero. */
  bakeWood(w = 1800, h = 1200) {
    const sc = new THREE.Scene()
    sc.add(new THREE.HemisphereLight('#fff2e0', '#8a6a48', 2.1))
    const d = new THREE.DirectionalLight('#ffe2c0', 0.6)
    d.position.set(-3, 10, 2)
    sc.add(d)
    const plane = new THREE.Mesh(new THREE.BoxGeometry(18, 0.2, 12), this.oak)
    sc.add(plane)
    const cam = new THREE.OrthographicCamera(-9, 9, 6, -6, 0.1, 30)
    cam.position.set(0, 10, 0)
    cam.up.set(0, 0, -1)
    cam.lookAt(0, 0, 0)
    const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4 })
    this.renderer.setRenderTarget(rt)
    this.renderer.render(sc, cam)
    const buf = new Uint8Array(w * h * 4)
    this.renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf)
    this.renderer.setRenderTarget(null)
    rt.dispose()
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const g = c.getContext('2d')!
    const img = g.createImageData(w, h)
    // render targets hold linear light: encode to sRGB by hand, rows flipped
    const lut = new Uint8ClampedArray(256)
    for (let i = 0; i < 256; i++) { const v = i / 255; lut[i] = 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const si = ((h - 1 - y) * w + x) * 4, di = (y * w + x) * 4
      img.data[di] = lut[buf[si]]; img.data[di + 1] = lut[buf[si + 1]]; img.data[di + 2] = lut[buf[si + 2]]; img.data[di + 3] = 255
    }
    g.putImageData(img, 0, 0)
    return c.toDataURL('image/jpeg', 0.86)
  }

  private onMove = (e: PointerEvent) => {
    const r = this.canvas.getBoundingClientRect()
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    this.lastClient = { x: e.clientX, y: e.clientY }
    this.pointerDirty = true
  }
  private onLeave = () => { this.ndc.set(9, 9); this.pointerDirty = true }
  private onClick = (e: MouseEvent) => {
    this.onMove(e as PointerEvent)
    this.pointerDirty = false
    this.pick()
    if (this.hovered >= 0 && this.hovered !== this.picked) {
      const label = this.samples[this.hovered].label
      this.hovered = -1
      this.canvas.style.cursor = ''
      this.opts.onHover?.(null, 0, 0)
      this.opts.onPick?.(label)
    }
  }
  private pick() {
    let hit = -1
    if (Math.abs(this.ndc.x) <= 1 && Math.abs(this.ndc.y) <= 1) {
      this.ray.setFromCamera(this.ndc, this.camera)
      const hits = this.ray.intersectObjects(this.samples.map((x) => x.obj), true)
      if (hits.length) hit = this.samples.findIndex((x) => x.obj === hits[0].object.parent || x.obj === hits[0].object)
      if (hit === this.picked) hit = -1
    }
    if (hit !== this.hovered) {
      this.hovered = hit
      this.canvas.style.cursor = hit >= 0 ? 'pointer' : ''
      this.opts.onHover?.(hit >= 0 ? this.samples[hit].label : null, this.lastClient.x, this.lastClient.y)
    } else if (hit >= 0) this.opts.onHover?.(this.samples[hit].label, this.lastClient.x, this.lastClient.y)
  }

  dispose() {
    this.canvas.removeEventListener('pointermove', this.onMove)
    this.canvas.removeEventListener('pointerleave', this.onLeave)
    this.canvas.removeEventListener('click', this.onClick)
    this.stop()
    this.clearDropped()
    this.renderer.dispose()
  }
}

function blankDoc(seed: number) {
  return drawDocument(['Meeting notes', 'Invoice March', 'Reading list', 'Draft report', 'Receipts'][seed % 5], null, seed)
}

/** The window as the sun sees it: two tall panes with a bar and a transom, edges softened. */
function windowCookie() {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, 512, 512)
  g.filter = 'blur(5px)'
  g.fillStyle = '#fff'
  const x0 = 96, y0 = 60, pw = 152, ph = 168, bar = 16
  for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) g.fillRect(x0 + cx * (pw + bar), y0 + cy * (ph + bar), pw, ph)
  // a few leaves outside the glass, very faint
  g.filter = 'blur(9px)'
  g.fillStyle = 'rgba(0,0,0,0.35)'
  for (let i = 0; i < 18; i++) { g.beginPath(); g.ellipse(80 + Math.random() * 120, 40 + Math.random() * 140, 18, 9, Math.random() * 3, 0, Math.PI * 2); g.fill() }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
