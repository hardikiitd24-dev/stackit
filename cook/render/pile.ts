// Offline still for the catalogue: a loose pile of real printed pages on a dark desk,
// one soft key light from the top left, real soft shadows. No glow.
import * as THREE from 'three'
import { samplePage, slide, photo, sheet } from '../../src/v2/doc'
const canvas = document.getElementById('c') as HTMLCanvasElement
const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
r.setPixelRatio(2); r.setSize(1200, 760, false)
r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0; r.outputColorSpace = THREE.SRGBColorSpace
r.shadowMap.enabled = true; r.shadowMap.type = THREE.VSMShadowMap
const scene = new THREE.Scene(); scene.background = new THREE.Color('#0b0b0c')
const cam = new THREE.PerspectiveCamera(26, 1200 / 760, 0.1, 100); cam.position.set(0.2, 8.4, 7.4); cam.lookAt(0.1, 0, 0.15)
// desk: near-black matte, a hint of sheen
const desk = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.82, metalness: 0 }))
desk.rotation.x = -Math.PI / 2; desk.receiveShadow = true; scene.add(desk)
// light: one soft key from the top left, a faint cool fill, a pale-lime kicker from behind-right
const key = new THREE.DirectionalLight('#ffeedd', 2.6); key.position.set(-5, 9, 3); key.castShadow = true
key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 14; key.shadow.blurSamples = 24; key.shadow.bias = -0.0008
Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 }); scene.add(key)
scene.add(new THREE.HemisphereLight('#c9d4e6', '#060606', 0.35))
const kick = new THREE.SpotLight('#e6c08a', 42, 20, 0.6, 0.9); kick.position.set(5, 3, -5); kick.target.position.set(0, 0, 0); scene.add(kick, kick.target)
function sheetOf(c: HTMLCanvasElement, w: number, border = 0) {
  let src = c
  if (border) { const b = document.createElement('canvas'); b.width = c.width + border * 2; b.height = c.height + border * 2; const g = b.getContext('2d')!; g.fillStyle = '#f6f4ef'; g.fillRect(0, 0, b.width, b.height); g.drawImage(c, border, border); src = b }
  const tex = new THREE.CanvasTexture(src); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16
  const h = w * src.height / src.width
  const geo = new THREE.PlaneGeometry(w, h, 24, 24)
  // a little paper lift at the edges
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i) / (w / 2), y = pos.getY(i) / (h / 2); pos.setZ(i, (x * x * 0.006 + y * y * 0.003) * w) }
  geo.computeVertexNormals()
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide }))
  m.rotation.x = -Math.PI / 2; m.castShadow = true; m.receiveShadow = true
  return m
}
const items: [THREE.Mesh, number, number, number, number][] = [
  [sheetOf(sheet(), 3.3), -1.55, -0.55, 0.30, 0.00],
  [sheetOf(slide(), 3.2), 1.55, -0.85, -0.16, 0.06],
  [sheetOf(photo(), 2.5, 40), 1.75, 0.95, 0.20, 0.12],
  [sheetOf(samplePage('Internship offer letter', 'word'), 2.35), -0.15, 0.35, -0.07, 0.18],
]
for (const [m, x, z, rot, y] of items) { m.position.set(x, y + 0.01, z); m.rotation.z = rot; scene.add(m) }
r.render(scene, cam)
;(window as any).done = true
