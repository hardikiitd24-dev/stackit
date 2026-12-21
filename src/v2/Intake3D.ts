import * as THREE from 'three'
import { samplePage } from './doc'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

// The hero object: a slab of thick glass standing on black, lit from behind by
// one beam of lime light. A page sits inside it. Drop a file and your own first
// page slides down into the glass; a scan line passes through it; the slab
// settles. The light is the only colour on the page.

const LIME = new THREE.Color('#d8a85c')
const e = (t: number) => 1 - Math.pow(1 - t, 3)

export class Intake3D {
  private r: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.PerspectiveCamera(28, 1, 0.1, 100)
  private slab: THREE.Mesh
  private page: THREE.Mesh
  private pageMat: THREE.MeshStandardMaterial
  private scan: THREE.Mesh
  private beam: THREE.Mesh
  private group = new THREE.Group()
  private look = new THREE.Vector2()
  private lookS = new THREE.Vector2()
  private t0 = performance.now()
  private raf = 0
  private running = false
  private reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private drop = { t: 1, from: 0 } // page drop progress
  private scanT = 1
  private hover = 0
  private hoverTo = 0

  constructor(private canvas: HTMLCanvasElement) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' })
    r.setPixelRatio(Math.min(1.5, devicePixelRatio))
    r.toneMapping = THREE.ACESFilmicToneMapping
    r.toneMappingExposure = 1.0
    r.outputColorSpace = THREE.SRGBColorSpace
    r.setClearColor(0x0b0b0c, 1)
    this.r = r
    r.localClippingEnabled = true
    ;(r as any).transmissionResolutionScale = 1
    this.scene.background = new THREE.Color('#0b0b0c')

    const pm = new THREE.PMREMGenerator(r)
    const studio = new THREE.Scene()
    studio.background = new THREE.Color('#050506')
    const strip = (w: number, h: number, x: number, y: number, z: number, c: string, k: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }))
      m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m)
    }
    strip(1.0, 5, -5, 3.4, 3, '#f4f6ff', 11)      // softbox high on the left: brightest top-left edge
    strip(3, 0.6, -2, 5, 2, '#ffffff', 2.2)    // short top strip, left of centre
    strip(6, 0.5, 0, -4, 3, '#ffffff', 0.25)   // faint floor bounce, so the lower edge stays dark but present
    strip(0.8, 5, 5.5, 0.5, -1, '#ffe3bd', 1.2)     // lime kicker, right
    strip(6, 6, 0, 0, -6, '#d8a85c', 0.6)      // the beam's wall behind
    this.scene.environment = pm.fromScene(studio, 0.02).texture
    ;(this.scene as any).environmentIntensity = 1
    void RoomEnvironment

    // the beam: a soft lime field behind the glass, refracted through it
    // a soft gaussian falloff computed per pixel and dithered, so there are no 8-bit rings
    const N = 512, bc = document.createElement('canvas'); bc.width = bc.height = N
    const g = bc.getContext('2d')!, img = g.createImageData(N, N)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = (x - N / 2) / (N / 2), dy = (y - N / 2) / (N / 2), a = Math.exp(-(dx * dx + dy * dy) * 4.2) * Math.max(0, 1 - Math.hypot(dx, dy)) ** 0.6
      const n = Math.random() - 0.5, i = (y * N + x) * 4
      img.data[i] = 11 + 205 * a + n * 1.6; img.data[i + 1] = 11 + 157 * a + n * 1.6; img.data[i + 2] = 12 + 80 * a + n * 1.6; img.data[i + 3] = 255
    }
    g.putImageData(img, 0, 0)
    const beamTex = new THREE.CanvasTexture(bc); beamTex.colorSpace = THREE.SRGBColorSpace
    // opaque, so the glass's transmission pass sees it and bends it
    this.beam = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: beamTex, toneMapped: false }))
    this.beam.position.set(0.05, 0.05, -2.6)
    this.beam.rotation.z = -0.2
    this.beam.scale.set(0.62, 0.72, 1)
    this.scene.add(this.beam)

    // light that rakes the glass edges
    const key = new THREE.DirectionalLight('#ffffff', 1.4); key.position.set(-3, 4, 3); this.scene.add(key)
    const rim = new THREE.PointLight(LIME, 18, 12); rim.position.set(1.2, 1.4, -1.6); this.scene.add(rim)

    // the page inside the glass
    // drawn after the glass, so the words stay sharp instead of going through the refraction blur
    this.pageMat = new THREE.MeshStandardMaterial({ color: '#f1eadf', roughness: 0.8, metalness: 0, transparent: true, depthTest: false, depthWrite: false })
    this.page = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 2.0), this.pageMat)
    this.page.position.set(0, 0, 0)
    this.page.renderOrder = 2
    this.pageMat.clippingPlanes = [this.clip]
    this.group.add(this.page)

    // the front face's sheen: one soft diagonal streak of the key light, over the page
    const sc = document.createElement('canvas'); sc.width = 256; sc.height = 320
    const sg = sc.getContext('2d')!
    const lg = sg.createLinearGradient(0, 0, 256, 320)
    lg.addColorStop(0, 'rgba(255,255,255,.0)'); lg.addColorStop(0.28, 'rgba(255,255,255,.10)'); lg.addColorStop(0.36, 'rgba(255,255,255,.02)')
    lg.addColorStop(0.5, 'rgba(255,255,255,0)'); lg.addColorStop(0.58, 'rgba(255,255,255,.05)'); lg.addColorStop(0.62, 'rgba(255,255,255,0)')
    sg.fillStyle = lg; sg.fillRect(0, 0, 256, 320)
    const sheen = new THREE.Mesh(new THREE.PlaneGeometry(1.96, 2.56), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))
    sheen.position.z = 0.135; sheen.renderOrder = 4
    this.group.add(sheen)

    // the slab
    const geo = new RoundedBoxGeometry(2.2, 2.8, 0.26, 10, 0.12)
    const glass = new THREE.MeshPhysicalMaterial({
      color: '#ffffff', metalness: 0, roughness: 0.0, transmission: 1, thickness: 0.7, ior: 1.52,
      attenuationColor: new THREE.Color('#f2f8ff'), attenuationDistance: 12,
      clearcoat: 1, clearcoatRoughness: 0.0, specularIntensity: 1, envMapIntensity: 1.6,
      dispersion: 0.06,
    })
    this.slab = new THREE.Mesh(geo, glass)
    this.group.add(this.slab)

    // the scan line, inside the glass
    this.scan = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.035), new THREE.MeshBasicMaterial({ color: LIME, transparent: true, opacity: 0, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false }))
    this.scan.position.z = 0.02
    this.scan.renderOrder = 3
    ;(this.scan.material as THREE.MeshBasicMaterial).depthTest = false
    this.group.add(this.scan)

    this.group.rotation.set(-0.06, -0.32, 0.02)
    this.scene.add(this.group)
    this.cam.position.set(0, 0.1, 7.4)
    this.cam.lookAt(0, 0, 0)
    this.setPage(null)
    this.resize()
    addEventListener('pointermove', this.onMove, { passive: true })
  }

  private clip = new THREE.Plane()
  private onMove = (ev: PointerEvent) => { this.look.set((ev.clientX / innerWidth) * 2 - 1, (ev.clientY / innerHeight) * 2 - 1) }

  /** Put an image (a data URL of the first page) inside the glass, or a blank printed page. */
  setPage(src: string | null, animate = false) {
    const apply = (img: HTMLImageElement | HTMLCanvasElement) => {
      const tex = new THREE.Texture(img); tex.needsUpdate = true; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter
      this.pageMat.map?.dispose(); this.pageMat.map = tex; this.pageMat.emissiveMap = tex; this.pageMat.emissive.set('#ffffff'); this.pageMat.emissiveIntensity = 0.2; this.pageMat.needsUpdate = true
      const ar = (img as HTMLImageElement).naturalWidth ? (img as HTMLImageElement).naturalHeight / (img as HTMLImageElement).naturalWidth : img.height / img.width
      const w = Math.min(1.5, 2.0 / ar)
      this.page.scale.set(w / 1.42, (w * ar) / 2.0, 1)
      if (animate && !this.reduce) { this.drop = { t: 0, from: 3.2 }; this.scanT = -0.25 }
    }
    if (!src) { apply(samplePage('Internship offer letter', 'word')); return }
    const img = new Image(); img.onload = () => apply(img); img.src = src
  }

  setHover(on: boolean) { this.hoverTo = on ? 1 : 0 }

  resize() {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1
    this.r.setSize(w, h, false)
    this.cam.aspect = w / h
    this.cam.position.z = w / h < 0.9 ? 8.6 : 7.4
    this.cam.updateProjectionMatrix()
  }

  start() {
    if (this.running) return
    this.running = true
    let last = performance.now()
    const loop = (now: number) => {
      if (!this.running) return
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now
      this.frame(dt, (now - this.t0) / 1000)
      this.raf = requestAnimationFrame(loop)
    }
    this.raf = requestAnimationFrame(loop)
  }
  stop() { this.running = false; cancelAnimationFrame(this.raf) }

  private frame(dt: number, t: number) {
    const k = 1 - Math.exp(-dt * 4)
    if (!this.reduce) this.lookS.lerp(this.look, k)
    this.hover += (this.hoverTo - this.hover) * (1 - Math.exp(-dt * 8))
    const drift = this.reduce ? 0 : 1
    this.group.rotation.y = -0.32 + this.lookS.x * 0.16 + Math.sin(t * 0.5) * 0.03 * drift
    this.group.rotation.x = -0.06 + this.lookS.y * 0.08 + Math.sin(t * 0.37) * 0.02 * drift
    this.group.position.y = Math.sin(t * 0.6) * 0.04 * drift + this.hover * 0.12
    this.group.scale.setScalar(1 + this.hover * 0.04)
    // the page drops into the glass through its top edge, like a slot
    this.group.updateMatrixWorld(); this.clip.set(new THREE.Vector3(0, -1, 0), 1.3).applyMatrix4(this.group.matrixWorld)
    if (this.drop.t < 1) { this.drop.t = Math.min(1, this.drop.t + dt / 0.9); this.page.position.y = this.drop.from * (1 - e(this.drop.t)) }
    // a scan passes down through it
    if (this.scanT < 1.25) {
      this.scanT += dt / 1.3
      const s = Math.max(0, Math.min(1, this.scanT))
      this.scan.position.y = 1.0 - s * 2.0
      ;(this.scan.material as THREE.MeshBasicMaterial).opacity = this.scanT < 0 ? 0 : Math.sin(Math.PI * s) * 0.95
    }
    ;(this.beam.material as THREE.MeshBasicMaterial).color.setScalar(0.5 + this.hover * 0.25 + Math.sin(t * 0.8) * 0.05 * drift)
    this.r.render(this.scene, this.cam)
  }

  dispose() { this.stop(); removeEventListener('pointermove', this.onMove); this.r.dispose() }
}
