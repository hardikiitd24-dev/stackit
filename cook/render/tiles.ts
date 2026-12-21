// Offline still for the catalogue: four glass file tiles fanned on a dark floor, lime light behind.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
const canvas = document.getElementById('c') as HTMLCanvasElement
const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
r.setPixelRatio(2); r.setSize(1120, 560, false); r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace
const scene = new THREE.Scene(); scene.background = new THREE.Color('#08090a')
const cam = new THREE.PerspectiveCamera(30, 2, 0.1, 50); cam.position.set(0, 1.5, 9); cam.lookAt(0, 0.2, 0)
// studio for reflections
const studio = new THREE.Scene(); studio.background = new THREE.Color('#040405')
const strip = (w: number, h: number, x: number, y: number, z: number, c: string, k: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m) }
strip(1.4, 6, -6, 3, 3, '#ffffff', 6); strip(4, 0.6, -1, 6, 2, '#ffffff', 2); strip(1, 5, 6, 1, -1, '#d6f7a0', 3); strip(5, 3, 0, 1.5, -7, '#c9f27a', 0.8)
scene.environment = new THREE.PMREMGenerator(r).fromScene(studio, 0.02).texture
// light wall behind
const bc = document.createElement('canvas'); bc.width = bc.height = 256; const bg = bc.getContext('2d')!
bg.fillStyle = '#08090a'; bg.fillRect(0, 0, 256, 256); const grd = bg.createRadialGradient(128, 128, 2, 128, 128, 128)
grd.addColorStop(0, 'rgba(214,250,140,.9)'); grd.addColorStop(0.14, 'rgba(170,230,100,.3)'); grd.addColorStop(0.36, 'rgba(90,140,50,.05)'); grd.addColorStop(1, 'rgba(0,0,0,0)')
bg.globalCompositeOperation = 'lighter'; bg.fillStyle = grd; bg.fillRect(0, 0, 256, 256)
const wall = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: Object.assign(new THREE.CanvasTexture(bc), { colorSpace: THREE.SRGBColorSpace }), toneMapped: false }))
wall.position.set(0.3, 0.5, -3.2); wall.scale.set(2.2, 1.1, 1); scene.add(wall)
// floor: glossy black, picks up reflections
const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshBasicMaterial({ color: '#08090a' }))
floor.rotation.x = -Math.PI / 2; floor.position.y = -1.05; void floor
{ const d = new THREE.DirectionalLight('#ffffff', 1.2); d.position.set(-3, 5, 4); scene.add(d) }
// tiles
const kinds = [['PDF', '#f0806f'], ['DOC', '#86a4f5'], ['XLS', '#7ccf9b'], ['JPG', '#e3c46f']]
kinds.forEach(([t, col], i) => {
  const g = new THREE.Group()
  const glass = new THREE.Mesh(new RoundedBoxGeometry(1.3, 1.68, 0.28, 8, 0.12), new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: 0.04, transmission: 1, thickness: 0.6, ior: 1.5, clearcoat: 1, envMapIntensity: 1.5, attenuationColor: new THREE.Color('#eef6ff'), attenuationDistance: 8 }))
  g.add(glass)
  const c = document.createElement('canvas'); c.width = 400; c.height = 520; const x = c.getContext('2d')!
  x.fillStyle = '#f5f3ee'; x.fillRect(0, 0, 400, 520)
  x.fillStyle = 'rgba(30,28,26,.18)'; for (let k = 0; k < 9; k++) x.fillRect(46, 210 + k * 28, k % 4 === 3 ? 170 : 300, 9)
  x.fillStyle = col; x.beginPath(); x.arc(64, 96, 16, 0, 7); x.fill()
  x.fillStyle = '#1f1d1c'; x.font = '700 64px "Helvetica Neue", Arial'; x.fillText(t, 96, 118)
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8
  const page = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 1.27), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#fff', emissiveIntensity: 0.45, roughness: 0.8, transparent: true, depthTest: false }))
  page.renderOrder = 2; g.add(page)
  const n = i - 1.5
  g.position.set(n * 1.62, -0.2 + Math.abs(n) * -0.02, -Math.abs(n) * 0.35)
  g.rotation.set(-0.04, -n * 0.18, n * -0.03)
  if (i === 1) { g.position.y += 0.22; g.position.z += 0.3 } // the one in focus
  scene.add(g)
})
r.render(scene, cam)
;(window as any).done = true
