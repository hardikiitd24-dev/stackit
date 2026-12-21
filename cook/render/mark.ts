// Offline still for the closing: "DocDrop" in polished metal, a studio horizon reflected in it.
import * as THREE from 'three'
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js'
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js'
import fontJson from 'three/examples/fonts/helvetiker_bold.typeface.json'
const canvas = document.getElementById('c') as HTMLCanvasElement
const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
r.setPixelRatio(2); r.setSize(1600, 400, false); r.setClearColor(0x000000, 0)
r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.outputColorSpace = THREE.SRGBColorSpace
const scene = new THREE.Scene()
// environment: a sky-to-ground gradient with a hot horizon line, a softbox and a lime kicker
const ec = document.createElement('canvas'); ec.width = 16; ec.height = 512; const eg = ec.getContext('2d')!
const gr = eg.createLinearGradient(0, 0, 0, 512)
gr.addColorStop(0, '#16171a'); gr.addColorStop(0.25, '#55575d'); gr.addColorStop(0.4, '#c9cad0'); gr.addColorStop(0.46, '#ffffff'); gr.addColorStop(0.475, '#3d3a36'); gr.addColorStop(0.55, '#121110'); gr.addColorStop(1, '#030303')
eg.fillStyle = gr; eg.fillRect(0, 0, 16, 512)
const sky = new THREE.CanvasTexture(ec); sky.colorSpace = THREE.SRGBColorSpace
const studio = new THREE.Scene()
studio.add(new THREE.Mesh(new THREE.SphereGeometry(20, 64, 32), new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide })))
const box = (w: number, h: number, x: number, y: number, z: number, c: string, k: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m) }
box(2, 10, -9, 3, 8, '#ffffff', 4); box(1.2, 8, 10, 0, 4, '#c9f27a', 2.2)
scene.environment = new THREE.PMREMGenerator(r).fromScene(studio, 0.01).texture
const font = new FontLoader().parse(fontJson as any)
const geo = new TextGeometry('DocDrop', { font, size: 1, depth: 0.22, curveSegments: 18, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.05, bevelSegments: 10 })
geo.computeBoundingBox(); const bb = geo.boundingBox!; geo.translate(-(bb.max.x + bb.min.x) / 2, -(bb.max.y + bb.min.y) / 2, 0)
const metal = new THREE.MeshPhysicalMaterial({ color: '#f2f2f2', metalness: 1, roughness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.08, envMapIntensity: 1.25 })
const mesh = new THREE.Mesh(geo, metal); mesh.rotation.set(-0.3, 0.05, 0); scene.add(mesh)
const w = bb.max.x - bb.min.x
const cam = new THREE.PerspectiveCamera(22, 4, 0.1, 100); cam.position.set(0, 0.9, (w / 2) / (4 * Math.tan((11 * Math.PI) / 180)) * 1.32); cam.lookAt(0, 0, 0)
r.render(scene, cam)
;(window as any).done = true
