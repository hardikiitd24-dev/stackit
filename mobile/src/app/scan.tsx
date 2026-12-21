// The scanner. Modes: Document (any number of pages), ID card (front and back on one page), Book (a spread split in two).
// Capture → crop → filter → more pages → save as PDF or JPG.
// All processing happens on the phone. The camera, motion sensors, torch and haptics are the phone's own.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Image, LayoutChangeEvent, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, useLocalSearchParams } from 'expo-router'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as ImagePicker from 'expo-image-picker'
import * as Haptics from 'expo-haptics'
import { DeviceMotion } from 'expo-sensors'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Svg, { Circle, Path, Polygon, Rect } from 'react-native-svg'
import { BlurView } from 'expo-blur'
import { Camera, ChevronLeft, ChevronRight, Folder, Images, Plus, RotateCcw, RotateCw, Scan as ScanIcon, X, Zap, ZapOff } from 'lucide-react-native'
import Animated, { Easing, FadeIn, FadeOut, LinearTransition, cancelAnimation, useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming, useReducedMotion } from 'react-native-reanimated'
import { EASE_OUT, T } from '../ui/motion'
import { Sheet } from '../ui/Sheet'
import { BLURRY, FILTERS, GLARY, applyFilter, composeId, detect, glare, pdfFromJpegs, resize, rotate90, sharpness, splitBook, suggest, tiltQuad, warp, type FilterId, type Img, type Pt, type Quad } from '../scan/engine'
import { dataUri, load, toJpeg } from '../lib/pixels'
import { addDoc, folderName } from '../lib/recents'
import { FolderPicker } from '../ui/FolderPicker'
import { C, F, themed } from '../ui/theme'
import { goBack } from '../lib/nav'

type Mode = 'doc' | 'id' | 'book'
type Step = 'camera' | 'crop' | 'filter'
const MODES: [Mode, string][] = [['doc', 'Document'], ['id', 'ID card'], ['book', 'Book']]
type Shot = { uri: string; img: Img }
type Meta = { tilt: { b: number; g: number } | null; shaken: boolean } // what the sensors saw at the moment of the shot
type Checks = { blurry: boolean; shaken: boolean; glare: boolean; tilted: boolean }
// Filtered pages, made once. Previews keep only a small JPEG each; full-size pages keep the pixels, but only the last
// two, so a low-memory phone never holds eleven 2200 px copies at once.
const PREVIEWS = new WeakMap<Img, Map<FilterId, string>>(), FULL = new WeakMap<Img, Map<FilterId, Img>>()
function previewUri(view: Img, id: FilterId) {
  let m = PREVIEWS.get(view); if (!m) { m = new Map(); PREVIEWS.set(view, m) }
  let u = m.get(id); if (!u) { u = dataUri(toJpeg(applyFilter(view, id), 86)); m.set(id, u) }
  return u
}
const hasPreview = (view: Img, id: FilterId) => !!PREVIEWS.get(view)?.has(id)
function fullPage(page: Img, id: FilterId) {
  let m = FULL.get(page); if (!m) { m = new Map(); FULL.set(page, m) }
  let im = m.get(id); if (!im) { im = applyFilter(page, id); m.set(id, im); if (m.size > 2) m.delete(m.keys().next().value!) }
  return im
}
const tap = (k: 'light' | 'medium' | 'success' | 'select') => {
  if (Platform.OS === 'web') return
  const h = k === 'success' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : k === 'select' ? Haptics.selectionAsync() : Haptics.impactAsync(k === 'light' ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium)
  h.catch(() => {})
}
const stamp = (w = 'Scan') => { const d = new Date(); return `${w} ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }).replace(':', '.')}` }

export default function Scan() {
  const params = useLocalSearchParams<{ mode?: string }>()
  const [mode, setMode] = useState<Mode>(params.mode === 'id' || params.mode === 'book' ? params.mode : 'doc')
  const [step, setStep] = useState<Step>('camera')
  const [shot, setShot] = useState<Shot | null>(null)
  const [quad, setQuad] = useState<Quad | null>(null)
  const [auto, setAuto] = useState<{ quad: Quad; found: boolean } | null>(null)
  const [page, setPage] = useState<Img | null>(null)
  const [pages, setPages] = useState<Img[]>([])
  const [front, setFront] = useState<Img | null>(null) // ID card: the front, waiting for the back
  const [busy, setBusy] = useState('')
  const [saving, setSaving] = useState<Img[] | null>(null) // pages for the save sheet
  const [checks, setChecks] = useState<Checks>({ blurry: false, shaken: false, glare: false, tilted: false })
  const [handsFree, setHandsFree] = useState(false)
  const [added, setAdded] = useState(0) // pages added hands-free; the camera waits for the page to be turned after each
  const take = useCallback(async (uri: string, meta: Meta = { tilt: null, shaken: false }) => {
    setBusy(handsFree ? 'Checking the page' : 'Reading the photo'); await new Promise((r) => setTimeout(r, 30))
    const img = await load(uri, 2200) // enough detail for small print; detection works on a smaller copy
    setShot({ uri, img })
    const blurry = sharpness(img) < BLURRY || meta.shaken
    const r = detect(img); let q = r.quad, tilted = false
    if (!r.found && meta.tilt && (Math.abs(meta.tilt.b) > 4 || Math.abs(meta.tilt.g) > 4)) { q = tiltQuad(img.width, img.height, meta.tilt.b, meta.tilt.g); tilted = true }
    const shiny = glare(warp(img, q, 700)) > GLARY
    setChecks({ blurry, shaken: meta.shaken, glare: shiny, tilted })
    if (handsFree && mode === 'doc' && r.found && !blurry && !shiny) { // a clean page: straighten, filter and add it without stopping
      const full = warp(img, r.quad, 2200), f = fullPage(full, suggest(full).id)
      setPages((x) => [...x, f]); setAdded((n) => n + 1); setBusy(''); tap('success'); return
    }
    setAuto({ quad: q, found: r.found }); setQuad(q)
    if (r.found) { setPage(warp(img, r.quad, 2200)); setStep('filter') } // edges found: straight to the filters
    else setStep('crop') // no clear edge: place the corners first
    setBusy('')
  }, [mode, handsFree])
  const straighten = async () => { // apply the corners as placed on the crop screen
    if (!shot || !quad) return
    setBusy('Applying the edges'); await new Promise((r) => setTimeout(r, 30))
    setPage(warp(shot.img, quad, 2200)); setStep('filter'); setBusy('')
  }
  // a finished page becomes one or two pages depending on the mode
  const pagesFrom = (p: Img): Img[] => (mode === 'book' ? splitBook(p) : [p])
  const addPage = (p: Img) => {
    if (mode === 'id') { if (!front) { setFront(p); setStep('camera'); return } setPages((x) => [...x, composeId(front, p)]); setFront(null); setStep('camera'); return }
    setPages((x) => [...x, ...pagesFrom(p)]); setStep('camera')
  }
  const done = (p: Img) => {
    if (mode === 'id' && !front) { setFront(p); setStep('camera'); return } // now the back
    const last = mode === 'id' && front ? [composeId(front, p)] : pagesFrom(p)
    setFront(null); setSaving([...pages, ...last])
  }
  const back = () => { if (step === 'camera') goBack(); else setStep('camera') } // back from any step is a retake
  const title = step === 'crop' ? 'Page edges' : step === 'filter' ? (mode === 'id' ? (front ? 'Back of the card' : 'Front of the card') : 'Filter')
    : mode === 'id' ? (front ? 'Back of the card' : 'Front of the card') : pages.length ? `Page ${pages.length + 1}` : mode === 'book' ? 'Book' : 'Scan'
  return (
    <View style={s.root}>
      <Animated.View key={step} entering={FadeIn.duration(T.ui).easing(EASE_OUT)} exiting={FadeOut.duration(T.fast)} style={StyleSheet.absoluteFill}>
        {step === 'camera' && <Capture mode={mode} setMode={(m) => { setMode(m); setFront(null) }} onShot={take} pages={pages} onDone={() => setSaving(pages)} handsFree={handsFree} setHandsFree={setHandsFree} added={added} waitingBack={!!front} />}
        {step === 'crop' && shot && quad && <Crop shot={shot} quad={quad} setQuad={setQuad} found={!!auto?.found} checks={checks} onReset={() => auto && setQuad(auto.quad)} onRetake={() => setStep('camera')} onNext={straighten} />}
        {step === 'filter' && page && <Filter page={page} setPage={setPage} count={pages.length} mode={mode} front={!!front} onAdd={addPage} onDone={done} checks={checks} onEdges={() => setStep('crop')} />}
      </Animated.View>
      <SafeAreaView edges={['top']} style={s.barWrap} pointerEvents="box-none">
        <View style={s.bar} pointerEvents="box-none">
          <Round onPress={back} label={step === 'camera' ? 'Close the scanner' : 'Back'}>{step === 'camera' ? <X size={22} color="#fff" /> : <ChevronLeft size={24} color="#fff" />}</Round>
          <Text style={s.title}>{title}</Text>
          <View style={{ width: 44 }} />
        </View>
      </SafeAreaView>
      <SaveSheet pages={saving} onClose={() => setSaving(null)} setBusy={setBusy} mode={mode} />
      {!!busy && <Animated.View entering={FadeIn.duration(T.fast)} exiting={FadeOut.duration(T.fast)} style={s.busy}><ActivityIndicator color={C.mint} /><Text style={s.busyT}>{busy}…</Text></Animated.View>}
    </View>
  )
}

function Round({ onPress, label, children, active }: { onPress: () => void; label: string; children: React.ReactNode; active?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={({ pressed }) => [s.roundBtn, active && { backgroundColor: 'rgba(11,95,84,0.9)' }, pressed && { transform: [{ scale: 0.92 }] }]}>{children}</Pressable>
  )
}

/* ---------------------------------------------------------------- capture */
const HOLD = 1200
const ACircle = Animated.createAnimatedComponent(Circle)
function useMotion() { // tilt for the level, and whether the phone is being held still
  // The bubble moves on the UI thread (shared values eased between sensor readings), so the camera screen itself only
  // re-renders when "level" or "steady" flips, not ten times a second.
  const [hasTilt, setHasTilt] = useState(false)
  const [level, setLevel] = useState(false)
  const [steady, setSteady] = useState(false)
  const spread = useRef(0) // how much the phone is moving right now, read at the moment of a shot
  const tiltRef = useRef<{ b: number; g: number } | null>(null)
  const bx = useSharedValue(0), by = useSharedValue(0)
  useEffect(() => {
    let sub: { remove: () => void } | null = null, alive = true
    ;(async () => {
      if (Platform.OS === 'web' || !(await DeviceMotion.isAvailableAsync())) return
      try { await DeviceMotion.requestPermissionsAsync() } catch { /* Android needs none */ }
      if (!alive) return
      DeviceMotion.setUpdateInterval(100)
      const mags: number[] = [], clamp = (v: number) => Math.max(-26, Math.min(26, v * 1.6)), ease = { duration: 110, easing: Easing.linear }
      sub = DeviceMotion.addListener((m) => {
        const deg = (v: number) => Math.abs(v) > 6.3 ? v : (v * 180) / Math.PI // radians on most phones
        if (m.rotation) { const t = { b: deg(m.rotation.beta), g: deg(m.rotation.gamma) }; tiltRef.current = t
          bx.set(withTiming(clamp(t.g), ease)); by.set(withTiming(clamp(t.b), ease))
          setHasTilt(true); setLevel(Math.abs(t.b) < 12 && Math.abs(t.g) < 12) }
        const a = m.accelerationIncludingGravity; if (a) { mags.push(Math.hypot(a.x, a.y, a.z)); if (mags.length > 10) mags.shift(); if (mags.length >= 6) { spread.current = Math.max(...mags) - Math.min(...mags); setSteady(spread.current < 0.5) } }
      })
    })()
    return () => { alive = false; sub?.remove() }
  }, [bx, by])
  return { hasTilt, level, steady, spread, tiltRef, bx, by }
}
function Bubble({ bx, by, level }: { bx: { value: number }; by: { value: number }; level: boolean }) {
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: bx.value }, { translateY: by.value }] }))
  return <Animated.View style={[s.bubble, level && { backgroundColor: C.mint }, st]} />
}
function HoldRing({ armed, r }: { armed: boolean; r: number }) { // fills on the UI thread while the phone is held level and still
  const k = useSharedValue(0), Cn = 2 * Math.PI * r
  useEffect(() => { if (armed) k.set(withTiming(1, { duration: HOLD, easing: Easing.linear })); else { cancelAnimation(k); k.set(withTiming(0, { duration: 120 })) } }, [armed, k])
  const props = useAnimatedProps(() => ({ strokeDashoffset: Cn * (1 - k.value) }))
  return <ACircle cx={42} cy={42} r={r} stroke={C.mint} strokeWidth={4} fill="none" strokeLinecap="round" strokeDasharray={`${Cn}`} animatedProps={props} transform="rotate(-90 42 42)" />
}
// the largest photo size on offer: named presets ('Photo' is the full sensor on iPhone) or 'WxH' sizes on Android
function bestSize(sizes: string[]): string | undefined {
  if (sizes.includes('Photo')) return 'Photo'
  const px = (s: string) => { const m = s.match(/(\d+)x(\d+)/); return m ? +m[1] * +m[2] : 0 }
  const sorted = [...sizes].sort((a, b) => px(b) - px(a))
  return px(sorted[0]) ? sorted[0] : undefined
}
function Brackets({ on, mode }: { on: boolean; mode: Mode }) { // four corner guides, mint when the phone is level and still
  const c = on ? C.mint : 'rgba(255,255,255,0.85)', L = 34, w = 4
  const corner = (st: object, d: string) => <Svg width={L} height={L} style={[{ position: 'absolute' }, st]}><Path d={d} stroke={c} strokeWidth={w} fill="none" strokeLinecap="round" /></Svg>
  return (
    <View pointerEvents="none" style={[s.frame, mode === 'id' && s.frameId, mode === 'book' && s.frameBook]}>
      {corner({ left: 0, top: 0 }, `M2 ${L}V10a8 8 0 0 1 8-8H${L}`)}
      {corner({ right: 0, top: 0 }, `M0 2H${L - 10}a8 8 0 0 1 8 8V${L}`)}
      {corner({ right: 0, bottom: 0 }, `M${L - 2} 0V${L - 10}a8 8 0 0 1-8 8H0`)}
      {corner({ left: 0, bottom: 0 }, `M${L} ${L - 2}H10a8 8 0 0 1-8-8V0`)}
    </View>
  )
}
function Capture({ mode, setMode, onShot, pages, onDone, handsFree, setHandsFree, added, waitingBack }: { mode: Mode; setMode: (m: Mode) => void; onShot: (uri: string, meta?: Meta) => void; pages: Img[]; onDone: () => void; handsFree: boolean; setHandsFree: (v: boolean) => void; added: number; waitingBack: boolean }) {
  const [perm, ask] = useCameraPermissions()
  const cam = useRef<CameraView>(null)
  const [ready, setReady] = useState(false)
  const [torch, setTorch] = useState(false)
  const [lens, setLens] = useState<string | undefined>(undefined)
  const [size, setSize] = useState<string | undefined>(undefined)
  const [auto, setAuto] = useState(true)
  const { hasTilt, level, steady, spread, tiltRef, bx, by } = useMotion()
  const canAuto = (auto || (handsFree && mode === 'doc')) && hasTilt // auto-capture needs the motion sensors
  const [armedFor, setArmedFor] = useState(added)
  const waiting = handsFree && added !== armedFor // a page was just added: give time to turn to the next one
  useEffect(() => { if (!waiting) return; const t = setTimeout(() => setArmedFor(added), 3500); return () => clearTimeout(t) }, [waiting, added])
  const shooting = useRef(false)
  const shoot = useCallback(async () => {
    if (!cam.current || !ready || shooting.current) return
    shooting.current = true; tap('medium')
    const before = spread.current, t = tiltRef.current
    try {
      const p = await cam.current.takePictureAsync({ quality: 0.9, shutterSound: true })
      const shaken = Math.max(before, spread.current) > 1.2 // the phone moved while the shutter was open
      if (p?.uri) onShot(p.uri, { tilt: t, shaken })
    } finally { shooting.current = false }
  }, [ready, onShot, spread, tiltRef])
  const armed = canAuto && level && steady && !waiting
  useEffect(() => { // level and still for a moment: take it
    if (!armed) return
    const id = setTimeout(shoot, HOLD) // the ring fills over the same time, on the UI thread
    return () => clearTimeout(id)
  }, [armed, shoot])
  const pickPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 })
    if (!r.canceled) onShot(r.assets[0].uri, { tilt: null, shaken: false })
  }
  const thumb = useMemo(() => (pages.length ? dataUri(toJpeg(resize(pages[pages.length - 1], 120), 80)) : ''), [pages])
  if (!perm) return <View style={{ flex: 1, backgroundColor: '#000' }} />
  // browsers only allow the camera on https pages or on this computer (localhost); anywhere else they refuse without asking
  const insecure = Platform.OS === 'web' && typeof window !== 'undefined' && !window.isSecureContext
  const what = mode === 'id' ? (waitingBack ? 'the back of the card' : 'the front of the card') : mode === 'book' ? 'both pages of the book' : 'the page'
  const status = !hasTilt ? `Fit ${what} inside the corners`
    : !level ? 'Hold the phone flat over the page'
    : waiting ? `Page ${pages.length} added. Turn to the next page`
    : handsFree ? (steady ? 'Hold still. The next page is taken by itself' : 'Hold the phone still')
    : mode === 'id' && waitingBack ? (steady ? 'Now the back. Hold still' : 'Turn the card over')
    : canAuto ? (steady ? 'Hold still' : 'Hold the phone still') : 'Tap the button to take it'
  const R = 37
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {perm.granted && !insecure ? <CameraView ref={cam} style={StyleSheet.absoluteFill} facing="back" enableTorch={torch}
        // iPhone: autofocus is off unless asked for, and the default lens can switch to the ultra-wide close-up mode;
        // keep focusing all the time on the main wide lens, at the largest photo size the phone offers
        autofocus="on" selectedLens={lens} pictureSize={size}
        onAvailableLensesChanged={(e) => { const main = e.lenses.find((l) => l.deviceType === 'AVCaptureDeviceTypeBuiltInWideAngleCamera'); if (main) setLens(main.deviceType) }}
        onCameraReady={async () => { setReady(true); try { const sizes = await cam.current?.getAvailablePictureSizesAsync(); if (sizes?.length) setSize(bestSize(sizes)) } catch { /* the phone's default size is used */ } }} /> : (
        <View style={s.none}>
          <View style={s.noneIcon}><Camera size={30} color="#fff" /></View>
          <Text style={s.noneT}>StackIt needs the camera to scan</Text>
          <Text style={s.noneS}>{insecure ? 'This browser only allows the camera on secure (https) pages. Open StackIt in the Expo Go app to scan, or choose a photo below.'
            : perm.canAskAgain ? 'Photos stay on this phone. Nothing is uploaded.' : 'Camera access is off for this app. Turn on Camera in Settings, then come back.'}</Text>
          {!insecure && <Btn label={perm.canAskAgain ? 'Allow the camera' : 'Open Settings'} onPress={async () => {
            // once access was refused, the phone will not ask again: send people to Settings instead of doing nothing
            if (!perm.canAskAgain) { Linking.openSettings(); return }
            try { const r = await ask(); if (!r.granted && !r.canAskAgain) Linking.openSettings() } catch { /* the browser refused outright */ }
          }} />}
          <Btn ghost label="Choose a photo instead" onPress={pickPhoto} />
        </View>
      )}
      {perm.granted && <Brackets on={armed} mode={mode} />}
      {perm.granted && hasTilt && ( // a level in the middle: the bubble sits in the ring when the phone is flat
        <View pointerEvents="none" style={s.level}>
          <View style={[s.levelRing, level && { borderColor: C.mint }]} />
          <Bubble bx={bx} by={by} level={level} />
        </View>
      )}
      <SafeAreaView edges={['top']} style={s.flashWrap} pointerEvents="box-none">
        <View style={s.flashRow} pointerEvents="box-none"><Round onPress={() => { setTorch((t) => !t); tap('light') }} label={torch ? 'Turn the flash off' : 'Turn the flash on'} active={torch}>{torch ? <Zap size={20} color="#fff" /> : <ZapOff size={20} color="#fff" />}</Round></View>
      </SafeAreaView>
      <SafeAreaView edges={['top']} style={s.topTools} pointerEvents="box-none">
        <View style={s.toolsRow} pointerEvents="box-none">
          {hasTilt && !handsFree && <Pressable onPress={() => { setAuto((a) => !a); tap('light') }} style={[s.chip, auto && s.chipOn]} accessibilityRole="switch" accessibilityState={{ checked: auto }}><Text style={s.chipT}>{auto ? 'Auto' : 'Manual'}</Text></Pressable>}
          {mode === 'doc' && hasTilt && <Pressable onPress={() => { setHandsFree(!handsFree); tap('light') }} style={[s.chip, handsFree && s.chipOn]} accessibilityRole="switch" accessibilityState={{ checked: handsFree }} accessibilityLabel="Hands-free: takes each page by itself after you turn it"><Text style={s.chipT}>Hands-free</Text></Pressable>}
        </View>
      </SafeAreaView>
      <View style={s.bottom}>
        <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
        {perm.granted && <Animated.View layout={LinearTransition} style={[s.status, armed && { backgroundColor: 'rgba(11,95,84,0.95)' }]}><Text style={s.statusT}>{status}</Text></Animated.View>}
        <View style={s.modes}>
          {MODES.map(([m, label]) => (
            <Pressable key={m} onPress={() => { setMode(m); tap('select') }} style={s.mode} accessibilityRole="radio" accessibilityState={{ checked: mode === m }}>
              <Text style={[s.modeT, mode === m && { color: '#fff' }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <SafeAreaView edges={['bottom']}>
          <View style={s.controls}>
            <Round onPress={pickPhoto} label="Choose a photo you already have"><Images size={22} color="#fff" /></Round>
            <Pressable onPress={shoot} disabled={!ready} accessibilityLabel="Take the photo" style={({ pressed }) => [s.shutter, pressed && { transform: [{ scale: 0.93 }] }, !ready && { opacity: 0.4 }]}>
              <Svg width={84} height={84} style={StyleSheet.absoluteFill} viewBox="0 0 84 84">
                <Circle cx={42} cy={42} r={R} stroke="rgba(255,255,255,0.95)" strokeWidth={4} fill="none" />
                <HoldRing armed={armed} r={R} />
              </Svg>
              <View style={s.shutterIn} />
            </Pressable>
            {pages.length && thumb ? (
              <Pressable onPress={onDone} accessibilityLabel={`Finish: ${pages.length} ${pages.length === 1 ? 'page' : 'pages'} so far`} style={s.thumbStack}>
                <View style={s.thumbBack} /><Image source={{ uri: thumb }} style={s.thumbImg} /><View style={s.badge}><Text style={s.badgeT}>{pages.length}</Text></View>
              </Pressable>
            ) : <View style={{ width: 52 }} />}
          </View>
        </SafeAreaView>
      </View>
    </View>
  )
}

/* ---------------------------------------------------------------- shared: fit a picture in a box, map points both ways */
function useFit(W: number, H: number) {
  const [box, setBox] = useState({ w: 0, h: 0 })
  const onLayout = (e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })
  const k = box.w ? Math.min(box.w / W, box.h / H) : 0, ox = (box.w - W * k) / 2, oy = (box.h - H * k) / 2
  return { onLayout, k, ox, oy, w: box.w, h: box.h, ready: k > 0, toScreen: (p: Pt) => ({ x: ox + p.x * k, y: oy + p.y * k }), toImg: (x: number, y: number) => ({ x: Math.min(W, Math.max(0, (x - ox) / k)), y: Math.min(H, Math.max(0, (y - oy) / k)) }) }
}

/* ---------------------------------------------------------------- crop: corners and sides, placed for you */
function Crop({ shot, quad, setQuad, found, checks, onReset, onRetake, onNext }: { shot: Shot; quad: Quad; setQuad: (q: Quad) => void; found: boolean; checks: Checks; onReset: () => void; onRetake: () => void; onNext: () => void }) {
  const W = shot.img.width, H = shot.img.height, fit = useFit(W, H)
  const [drag, setDrag] = useState<{ kind: 'c' | 'e'; i: number; start: Quad } | null>(null)
  // while a finger is down the edges live here, so only this view redraws; the scanner gets them once, on release
  const [live, setLive] = useState<Quad | null>(null)
  const q = live ?? quad
  const clamp = (p: Pt) => ({ x: Math.min(W, Math.max(0, p.x)), y: Math.min(H, Math.max(0, p.y)) })
  const pan = Gesture.Pan().runOnJS(true).minDistance(0)
    .onBegin((e) => { // the nearest corner or side within reach of the finger
      const cands = [...q.map((p, i) => ({ kind: 'c' as const, i, p: fit.toScreen(p) })), ...q.map((p, i) => { const b = q[(i + 1) % 4]; return { kind: 'e' as const, i, p: fit.toScreen({ x: (p.x + b.x) / 2, y: (p.y + b.y) / 2 }) } })]
      let best: (typeof cands)[number] | null = null, bd = 44
      for (const c of cands) { const d = Math.hypot(c.p.x - e.x, c.p.y - e.y) + (c.kind === 'e' ? 6 : 0); if (d < bd) { bd = d; best = c } }
      if (best) { setDrag({ kind: best.kind, i: best.i, start: q }); tap('light') }
    })
    .onUpdate((e) => {
      const gr = drag; if (!gr) return
      const dx = e.translationX / fit.k, dy = e.translationY / fit.k, n = [...gr.start] as Quad
      if (gr.kind === 'c') n[gr.i] = clamp({ x: gr.start[gr.i].x + dx, y: gr.start[gr.i].y + dy })
      else { const j = (gr.i + 1) % 4; n[gr.i] = clamp({ x: gr.start[gr.i].x + dx, y: gr.start[gr.i].y + dy }); n[j] = clamp({ x: gr.start[j].x + dx, y: gr.start[j].y + dy }) }
      setLive(n)
    })
    .onFinalize(() => { if (live) setQuad(live); setLive(null); setDrag(null) })
  const sp = q.map(fit.toScreen)
  const pts = sp.map((p) => `${p.x},${p.y}`).join(' ')
  const lp = drag?.kind === 'c' ? q[drag.i] : null, Z = 2.4, L = 108
  return (
    <SafeAreaView edges={['top', 'bottom']} style={s.screen}>
      <Text style={[s.note, found && { color: C.mint }]}>{found ? 'Drag a corner or a side to move the page edges.'
        : checks.tilted ? 'No page edge found, so the slant was straightened using how the phone was tilted. Drag the corners to fine-tune.'
        : 'No clear page edge found. Drag the corners or sides onto the page.'}</Text>
      <GestureDetector gesture={pan}><View style={s.stage} onLayout={fit.onLayout} collapsable={false}>
        {(checks.blurry || checks.glare) && <Warn checks={checks} />}
        {fit.ready && <Image source={{ uri: shot.uri }} style={{ position: 'absolute', left: fit.ox, top: fit.oy, width: W * fit.k, height: H * fit.k }} />}
        {fit.ready && (
          <Svg width={fit.w} height={fit.h} style={StyleSheet.absoluteFill} pointerEvents="none">
            <Path d={`M0 0H9999V9999H0Z M${sp.map((p) => `${p.x} ${p.y}`).join(' L')}Z`} fill="rgba(0,0,0,0.5)" fillRule="evenodd" />
            <Polygon points={pts} fill="none" stroke={C.mint} strokeWidth={2} strokeLinejoin="round" />
            {sp.map((p, i) => { const b = sp[(i + 1) % 4], mx = (p.x + b.x) / 2, my = (p.y + b.y) / 2, a = Math.atan2(b.y - p.y, b.x - p.x) * 180 / Math.PI
              return <Rect key={'e' + i} x={mx - 13} y={my - 2.5} width={26} height={5} rx={2.5} fill="#fff" transform={`rotate(${a} ${mx} ${my})`} /> })}
            {sp.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={drag?.kind === 'c' && drag.i === i ? 15 : 12} fill={drag?.kind === 'c' && drag.i === i ? 'rgba(127,224,201,0.35)' : 'transparent'} stroke="#fff" strokeWidth={2.5} />)}
          </Svg>
        )}
        {lp && fit.ready && ( // a magnifier so the corner lands exactly on the page edge
          <View pointerEvents="none" style={s.loupe}>
            <Image source={{ uri: shot.uri }} style={{ position: 'absolute', width: W * fit.k * Z, height: H * fit.k * Z, left: -(lp.x * fit.k * Z - L / 2), top: -(lp.y * fit.k * Z - L / 2) }} />
            <View style={s.loupeDot} />
          </View>
        )}
      </View></GestureDetector>
      <View style={s.dock}>
        <Tool label="Retake" onPress={onRetake}><RotateCcw size={20} color="#fff" /></Tool>
        <Tool label="Auto edges" onPress={() => { onReset(); tap('light') }}><ScanIcon size={20} color="#fff" /></Tool>
        <Btn label="Done" onPress={onNext} />
      </View>
    </SafeAreaView>
  )
}

/* ---------------------------------------------------------------- filter: one is suggested and already on */
// The page fades from one filter to the next (two layers, ~200 ms) instead of blinking; the chosen
// thumbnail's ring moves with it. The suggestion is one quiet line, not a badge on every option.
function Filter({ page, setPage, count, mode, front, onAdd, onDone, checks, onEdges }: { page: Img; setPage: (p: Img) => void; count: number; mode: Mode; front: boolean; onAdd: (p: Img) => void; onDone: (p: Img) => void; checks: Checks; onEdges: () => void }) {
  const reduce = useReducedMotion()
  const view = useMemo(() => resize(page, 1100), [page]) // previews use a lighter copy; the full page is filtered once, when you keep it
  const pick = useMemo(() => suggest(view), [view])
  const [chosen, setChosen] = useState<FilterId>(pick.id)
  const thumbs = useMemo(() => { const sm = resize(view, 200); return Object.fromEntries(FILTERS.map((f) => [f.id, dataUri(toJpeg(applyFilter(sm, f.id), 82))])) as Record<FilterId, string> }, [view])
  const full = useCallback((id: FilterId) => fullPage(page, id), [page])
  const [layers, setLayers] = useState<{ under: string; over: string }>({ under: '', over: '' })
  const fade = useSharedValue(1)
  useEffect(() => { const t = setTimeout(() => { const uri = previewUri(view, chosen); setLayers((l) => ({ under: l.over || uri, over: uri })); fade.set(reduce ? 1 : 0); fade.set(withTiming(1, { duration: 200, easing: EASE_OUT })) }, 0); return () => clearTimeout(t) }, [chosen, view, fade, reduce])
  // While the page sits still, quietly get ahead: the full-size page for the chosen filter first (so Done is instant),
  // then the other previews one at a time (so switching filters is instant). Each step yields to taps in between.
  useEffect(() => {
    let alive = true; const order = [chosen, ...FILTERS.map((f) => f.id).filter((id) => id !== chosen)]
    const steps: (() => void)[] = [() => full(chosen), ...order.filter((id) => !hasPreview(view, id)).map((id) => () => previewUri(view, id))]
    let t = setTimeout(function next() { const f = steps.shift(); if (!alive || !f) return; f(); t = setTimeout(next, 90) }, 600)
    return () => { alive = false; clearTimeout(t) }
  }, [chosen, view, full])
  const overStyle = useAnimatedStyle(() => ({ opacity: fade.value }))
  const primary = mode === 'id' && !front ? 'Next: back' : count ? `Done (${count + (mode === 'book' ? 2 : 1)})` : 'Done'
  return (
    <SafeAreaView edges={['top', 'bottom']} style={s.screen}>
      <View style={s.stage}>
        {(checks.blurry || checks.glare) && <Warn checks={checks} />}
        {!!layers.under && <Image source={{ uri: layers.under }} style={[StyleSheet.absoluteFill, s.pageImg]} resizeMode="contain" />}
        {!!layers.over && <Animated.View style={[StyleSheet.absoluteFill, overStyle]}><Image source={{ uri: layers.over }} style={[StyleSheet.absoluteFill, s.pageImg]} resizeMode="contain" /></Animated.View>}
        {mode === 'book' && <View pointerEvents="none" style={s.spine} />}
      </View>
      <Text style={s.why} numberOfLines={1}>Suggested: {FILTERS.find((f) => f.id === pick.id)!.name} · {pick.why}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.list} style={{ flexGrow: 0 }}>
        {FILTERS.map((f) => (
          <Pressable key={f.id} onPress={() => { if (f.id !== chosen) { setChosen(f.id); tap('select') } }} style={s.opt} accessibilityRole="radio" accessibilityState={{ checked: chosen === f.id }} accessibilityLabel={f.name + (f.id === pick.id ? ', suggested' : '')}>
            <View style={[s.thumbWrap, chosen === f.id && s.thumbWrapOn]}><View style={s.thumb}><Image source={{ uri: thumbs[f.id] }} style={{ flex: 1 }} resizeMode="contain" /></View></View>
            <Text style={[s.optT, chosen === f.id && s.optOn]} numberOfLines={1}>{f.name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={s.dock}>
        <Tool label="Edges" onPress={onEdges}><ScanIcon size={20} color="#fff" /></Tool>
        <Tool label="Turn" onPress={() => { setPage(rotate90(page)); tap('light') }}><RotateCw size={20} color="#fff" /></Tool>
        {!(mode === 'id' && !front) && <Tool label={mode === 'id' ? 'Add card' : 'Add page'} onPress={() => { onAdd(full(chosen)); tap('light') }}><Plus size={21} color="#fff" /></Tool>}
        <Btn label={primary} onPress={() => onDone(full(chosen))} />
      </View>
    </SafeAreaView>
  )
}

/* ---------------------------------------------------------------- save: name it, PDF or JPG, then it opens */
function SaveSheet({ pages, onClose, setBusy, mode }: { pages: Img[] | null; onClose: () => void; setBusy: (s: string) => void; mode: Mode }) {
  const [folder, setFolder] = useState('')
  const [picking, setPicking] = useState(false)
  const [name, setName] = useState(stamp())
  const [fmt, setFmt] = useState<'pdf' | 'jpg'>('pdf')
  const [small, setSmall] = useState(false)
  const [lastPages, setLastPages] = useState(pages)
  if (pages && pages !== lastPages) { setLastPages(pages); setName(stamp(mode === 'id' ? 'ID card' : mode === 'book' ? 'Book' : 'Scan')); setFolder('') } // a new set of pages gets a fresh name
  const build = useCallback(() => {
    if (!pages) return null
    const q = small ? 62 : 85, side = small ? 1240 : 2200
    const ims = pages.map((p) => resize(p, side)), jpgs = ims.map((im) => toJpeg(im, q))
    return { jpgs, pdf: fmt === 'pdf' ? pdfFromJpegs(ims.map((im, i) => ({ jpg: jpgs[i], width: im.width, height: im.height }))) : undefined, thumb: toJpeg(resize(pages[0], 360), 80) }
  }, [pages, fmt, small])
  const [measured, setMeasured] = useState<{ for: typeof build; n: number } | null>(null)
  useEffect(() => { if (!pages) return; const t = setTimeout(() => { const b = build(); if (b) setMeasured({ for: build, n: b.pdf ? b.pdf.length : b.jpgs.reduce((s, j) => s + j.length, 0) }) }, T.sheet + 80); return () => clearTimeout(t) }, [build, pages]) // measured after the sheet settles
  const size = measured?.for === build ? measured.n : null
  const kb = (b: number) => (b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`)
  const n = pages?.length ?? 0
  const save = async () => {
    const b = build(); if (!b) return
    onClose(); setBusy('Saving'); await new Promise((r) => setTimeout(r, 30))
    const doc = await addDoc({ name, format: fmt, pdf: b.pdf, images: b.jpgs, thumb: b.thumb, folder })
    setBusy(''); tap('success'); router.replace({ pathname: '/doc/[id]', params: { id: doc.id, fresh: '1' } })
  }
  return (
    <Sheet open={!!pages} onClose={onClose}>
      <Text style={s.sheetT}>Save {n > 1 ? `${n} pages` : 'scan'}</Text>
      <View style={s.nameRow}>
        <TextInput value={name} onChangeText={setName} style={s.nameIn} selectTextOnFocus returnKeyType="done" accessibilityLabel="File name" />
        <Text style={s.ext}>.{fmt}</Text>
      </View>
      <View style={s.seg}>
        {([['pdf', 'PDF'], ['jpg', 'JPG']] as const).map(([k, t]) => (
          <Pressable key={k} onPress={() => { setFmt(k); tap('select') }} style={[s.segB, fmt === k && s.segOn]} accessibilityRole="radio" accessibilityState={{ checked: fmt === k }}><Text style={[s.segT, fmt === k && s.segTOn]}>{t}</Text></Pressable>
        ))}
      </View>
      <Text style={s.cap}>{fmt === 'pdf' ? (n > 1 ? `One file, ${n} pages` : 'One file, best for sending and printing') : (n > 1 ? `${n} images, one per page` : 'One image')}{size == null ? '' : ` · ${kb(size)}`}</Text>
      <Pressable onPress={() => setPicking(true)} style={s.folderRow} accessibilityRole="button" accessibilityLabel="Choose a folder">
        <Folder size={19} color={C.primary} strokeWidth={1.8} /><Text style={s.folderT}>Folder</Text>
        <Text style={s.folderV} numberOfLines={1}>{folder ? folder.split('/').join(' › ') : 'Documents'}</Text><ChevronRight size={18} color={C.ink3} />
      </Pressable>
      <View style={s.rowSw}>
        <View style={{ flex: 1 }}><Text style={s.swT}>Smaller file</Text><Text style={s.swS}>For email and upload limits</Text></View>
        <Switch value={small} onValueChange={(v) => { setSmall(v); tap('select') }} trackColor={{ true: C.primary, false: '#b9c3bf' }} ios_backgroundColor="#b9c3bf" />
      </View>
      <Pressable onPress={save} style={({ pressed }) => [s.sheetMain, pressed && { transform: [{ scale: 0.98 }] }]} accessibilityRole="button">
        <Text style={s.sheetMainT}>{fmt === 'pdf' ? 'Save PDF' : n > 1 ? `Save ${n} images` : 'Save image'}</Text>
      </Pressable>
      <FolderPicker open={picking} value={folder} onClose={() => setPicking(false)} onPick={(f) => { setFolder(f); setPicking(false) }} title={`Save in${folder ? ` ${folderName(folder)}` : ''}…`} />
    </Sheet>
  )
}

function Warn({ checks }: { checks: Checks }) {
  return (
    <Animated.View entering={FadeIn.duration(T.ui).easing(EASE_OUT)} style={s.warn} pointerEvents="none">
      <View style={s.warnDot} />
      <Text style={s.warnT}>{checks.blurry ? (checks.shaken ? 'The phone moved. Retake for sharper text' : 'Looks blurry. Retake for sharper text') : 'Glare on the page. Tilt the phone a little'}</Text>
    </Animated.View>
  )
}
function Btn({ label, onPress, ghost, icon }: { label: string; onPress: () => void; ghost?: boolean; icon?: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.btn, ghost ? s.btnGhost : s.btnMain, pressed && { transform: [{ scale: 0.97 }] }]}>
      <Text style={[s.btnT, !ghost && { color: C.primaryD }]}>{label}</Text>{icon}
    </Pressable>
  )
}
function Tool({ label, onPress, children, disabled }: { label: string; onPress: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.tool, disabled && { opacity: 0.35 }, pressed && { transform: [{ scale: 0.94 }] }]}>
      <View style={s.toolIcon}>{children}</View><Text style={s.toolT}>{label}</Text>
    </Pressable>
  )
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.dark },
  screen: { flex: 1, backgroundColor: C.dark, paddingTop: 52 },
  barWrap: { position: 'absolute', left: 0, right: 0, top: 0 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, height: 52 },
  title: { fontFamily: F.s, fontSize: 17, color: '#fff', letterSpacing: -0.2 },
  roundBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  // capture
  frame: { position: 'absolute', left: '7%', right: '7%', top: '16%', bottom: '30%' },
  frameId: { left: '10%', right: '10%', top: '30%', bottom: '44%' },
  frameBook: { left: '4%', right: '4%', top: '24%', bottom: '36%' },
  level: { position: 'absolute', alignSelf: 'center', top: '40%', width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  levelRing: { position: 'absolute', width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: 'rgba(255,255,255,0.7)' },
  bubble: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#ffb07a' },
  flashWrap: { position: 'absolute', right: 0, top: 0 }, flashRow: { height: 52, justifyContent: 'center', paddingRight: 12 },
  topTools: { position: 'absolute', right: 0, top: 0 },
  toolsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 12, height: 52 + 56, paddingTop: 52 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 99, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center' }, chipOn: { backgroundColor: 'rgba(11,95,84,0.9)' },
  chipT: { fontFamily: F.s, fontSize: 13, color: '#fff' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 14, overflow: 'hidden', backgroundColor: Platform.OS === 'android' ? 'rgba(11,20,18,0.85)' : 'rgba(11,20,18,0.35)' },
  status: { position: 'absolute', top: -52, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 9, borderRadius: 99, backgroundColor: 'rgba(0,0,0,0.6)' },
  statusT: { fontFamily: F.m, fontSize: 14, color: '#fff' },
  modes: { flexDirection: 'row', alignSelf: 'center', gap: 22 },
  mode: { alignItems: 'center', gap: 5, paddingHorizontal: 4, minHeight: 32 },
  modeT: { fontFamily: F.m, fontSize: 15, color: 'rgba(255,255,255,0.55)' },
  modeDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.mint },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 28, paddingTop: 10, paddingBottom: 6 },
  thumbStack: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  thumbBack: { position: 'absolute', width: 40, height: 50, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.35)', transform: [{ rotate: '-8deg' }] },
  thumbImg: { width: 40, height: 50, borderRadius: 6, borderWidth: 2, borderColor: '#fff' },
  badge: { position: 'absolute', right: -4, top: -4, minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 5, backgroundColor: C.mint, alignItems: 'center', justifyContent: 'center' },
  badgeT: { fontFamily: F.b, fontSize: 12, color: '#07332d' },
  shutter: { width: 84, height: 84, alignItems: 'center', justifyContent: 'center' },
  shutterIn: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#fff' },
  done: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 40, paddingHorizontal: 14, borderRadius: 99, backgroundColor: '#fff' },
  doneT: { fontFamily: F.s, fontSize: 15, color: C.primaryD },
  privateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingBottom: 8 },
  private: { fontFamily: F.r, fontSize: 12, color: 'rgba(255,255,255,0.55)' },
  none: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 },
  noneIcon: { width: 64, height: 64, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  noneT: { fontFamily: F.b, fontSize: 21, color: '#fff', textAlign: 'center' }, noneS: { fontFamily: F.r, fontSize: 15, color: 'rgba(255,255,255,0.7)', textAlign: 'center', marginBottom: 8 },
  // crop, filter, count
  warn: { position: 'absolute', zIndex: 5, top: 10, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.66)' },
  warnDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#f5b544' },
  warnT: { fontFamily: F.m, fontSize: 14, color: '#fff' }, warnS: { fontFamily: F.r, fontSize: 13, lineHeight: 17, color: 'rgba(255,255,255,0.75)', marginTop: 2 },
  warnB: { height: 36, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#fff', justifyContent: 'center' }, warnBT: { fontFamily: F.s, fontSize: 14, color: '#a63c06' },
  note: { fontFamily: F.r, fontSize: 14, color: 'rgba(255,255,255,0.75)', textAlign: 'center', marginHorizontal: 20, marginBottom: 10 },
  stage: { flex: 1, marginHorizontal: 12 },
  loupe: { position: 'absolute', top: 8, left: 8, width: 108, height: 108, borderRadius: 54, overflow: 'hidden', borderWidth: 3, borderColor: '#fff', backgroundColor: '#000' },
  loupeDot: { position: 'absolute', left: 47, top: 47, width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: C.mint },
  dock: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 8 },
  tool: { alignItems: 'center', gap: 4, minWidth: 56 },
  toolIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  toolT: { fontFamily: F.m, fontSize: 11, color: 'rgba(255,255,255,0.75)' },
  pageImg: { borderRadius: 2 },
  spine: { position: 'absolute', left: '50%', top: '6%', bottom: '6%', width: 0, borderLeftWidth: 1.5, borderColor: 'rgba(127,224,201,0.8)', borderStyle: 'dashed' },
  why: { fontFamily: F.r, fontSize: 13, color: 'rgba(255,255,255,0.6)', textAlign: 'center', marginHorizontal: 24, marginTop: 12 },
  list: { gap: 6, paddingHorizontal: 16, paddingTop: 10, paddingRight: 28 },
  opt: { width: 76, alignItems: 'center', gap: 5 },
  thumbWrap: { padding: 3, borderRadius: 12, borderWidth: 2, borderColor: 'transparent' }, thumbWrapOn: { borderColor: C.mint },
  thumb: { width: 58, height: 76, borderRadius: 7, overflow: 'hidden', backgroundColor: '#1d2a27' },
  thumbRing: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 9, borderWidth: 2.5, borderColor: '#fff' },
  optT: { fontFamily: F.m, fontSize: 11.5, color: 'rgba(255,255,255,0.6)', textAlign: 'center' }, optOn: { color: '#fff', fontFamily: F.s },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'transparent' },
  // save sheet
  sheetT: { fontFamily: F.s, fontSize: 20, color: C.ink, letterSpacing: -0.3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', height: 52, borderRadius: 14, borderWidth: 1.5, borderColor: C.line2, paddingHorizontal: 14 },
  nameIn: { flex: 1, fontFamily: F.m, fontSize: 16, color: C.ink }, ext: { fontFamily: F.m, fontSize: 16, color: C.ink3 },
  seg: { flexDirection: 'row', padding: 3, borderRadius: 11, backgroundColor: C.soft },
  segB: { flex: 1, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' }, segOn: { backgroundColor: '#fff', shadowColor: '#092e28', shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segT: { fontFamily: F.m, fontSize: 15, color: C.ink2 }, segTOn: { fontFamily: F.s, color: C.ink },
  cap: { fontFamily: F.r, fontSize: 13, color: C.ink3, marginTop: -6 },
  folderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.page },
  folderT: { fontFamily: F.r, fontSize: 16, color: C.ink }, folderV: { flex: 1, textAlign: 'right', fontFamily: F.m, fontSize: 15, color: C.ink2 },
  formats: { flexDirection: 'row', gap: 10 },
  fmt: { flex: 1, flexDirection: 'row', gap: 10, padding: 14, borderRadius: 14, borderWidth: 1.5, borderColor: C.line2 },
  fmtOn: { borderColor: C.primary, backgroundColor: C.primaryL },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: C.line2, alignItems: 'center', justifyContent: 'center', marginTop: 1 }, radioOn: { borderColor: C.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.primary },
  fmtT: { fontFamily: F.b, fontSize: 16, color: C.ink }, fmtS: { fontFamily: F.r, fontSize: 12.5, lineHeight: 16, color: C.ink3, marginTop: 2 },
  rowSw: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  swT: { fontFamily: F.s, fontSize: 16, color: C.ink }, swS: { fontFamily: F.r, fontSize: 13, color: C.ink3, marginTop: 2 },
  sheetMain: { height: 54, borderRadius: 14, backgroundColor: C.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  sheetMainT: { fontFamily: F.s, fontSize: 17, color: '#fff' }, sheetMainS: { fontFamily: F.m, fontSize: 14, color: 'rgba(255,255,255,0.7)' },
  saveNote: { fontFamily: F.r, fontSize: 12.5, color: C.ink3, textAlign: 'center' },
  // shared
  busy: { position: 'absolute', alignSelf: 'center', top: '45%', flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 18, paddingVertical: 13, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.8)' },
  busyT: { fontFamily: F.m, fontSize: 15, color: '#fff' },
  btn: { height: 50, paddingHorizontal: 18, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  btnMain: { backgroundColor: '#fff' }, btnGhost: { backgroundColor: 'rgba(255,255,255,0.1)' },
  btnT: { fontFamily: F.s, fontSize: 15, color: '#fff' },
}))
