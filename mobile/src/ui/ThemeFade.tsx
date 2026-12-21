// The theme switch's crossfade. A picture of the whole screen as it is goes on top, the app redraws in the
// other colours underneath, then the picture fades away. If the picture can't be taken, a layer in the new
// page colour fades in and out instead, so there is always a visible, gentle change. Both fades run on the
// native animation thread, so they stay smooth while the screens redraw.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Animated, Easing, Modal, Platform, StyleSheet, View } from 'react-native'
import { captureScreen } from 'react-native-view-shot'
import { C, setSwitcher, setTheme, whenDrawn, type Theme } from './theme'

const OUT = 450 // the old screen fades out (ease-in-out: one smooth change across the whole screen)
const easeInOut = Easing.inOut(Easing.cubic)

export function ThemeFade({ children }: { children: ReactNode }) {
  const [shot, setShot] = useState<string | null>(null)
  const [veil, setVeil] = useState<string | null>(null) // the fallback layer's colour
  const [fade] = useState(() => new Animated.Value(0))
  const next = useRef<Theme | null>(null)
  const ready = useRef({ shown: false, loaded: false }) // the layer is up and the picture is drawn
  const busy = useRef(false)

  // switch underneath the cover, wait until the new screens are really drawn, then fade the cover away
  const switchThenFade = (t: Theme) => {
    const t0 = Date.now()
    let started = false
    const start = () => {
      if (started) return
      started = true; whenDrawn(null)
      if (__DEV__) console.log('[theme] new screens drawn after', Date.now() - t0, 'ms, fading')
      setTimeout(() => {
        Animated.timing(fade, { toValue: 0, duration: OUT, easing: easeInOut, useNativeDriver: true }).start(() => {
          setShot(null); setVeil(null); busy.current = false
        })
      }, 60) // a frame or two more, so the drawn screen is on the glass before the cover moves
    }
    whenDrawn(start)
    setTheme(t)
    setTimeout(start, 2500) // never leave the cover up
  }

  // fallback: fade a layer of the new page colour in, switch under it, fade it out
  const veilTo = (t: Theme) => {
    setShot(null); setVeil(t === 'dark' ? '#0d1513' : '#edf2ef'); fade.setValue(0)
    Animated.timing(fade, { toValue: 1, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(() => switchThenFade(t))
  }

  // the layer is on screen and the picture is drawn: switch underneath it, then fade it out
  const go = () => {
    const t = next.current
    if (!t || !ready.current.shown || !ready.current.loaded) return
    next.current = null
    if (__DEV__) console.log('[theme] screen picture shown, switching underneath')
    switchThenFade(t)
  }
  // the picture didn't appear in time: use the colour fade, never a sudden switch
  const late = () => {
    const t = next.current
    if (!t) return
    next.current = null
    if (__DEV__) console.log('[theme] screen picture did not show in time, using the colour fade')
    veilTo(t)
  }

  useEffect(() => {
    setSwitcher(async (t) => {
      if (busy.current) return // one switch at a time
      busy.current = true
      let uri: string | null = null
      if (Platform.OS !== 'web') {
        try { uri = await captureScreen({ format: 'jpg', quality: 0.85, result: 'data-uri' }) }
        catch (e) { if (__DEV__) console.log('[theme] screen picture failed, using the colour fade:', String(e)) }
      }
      if (__DEV__) console.log('[theme] switching to', t, uri ? 'with the screen picture' : 'with the colour fade')
      if (uri) {
        next.current = t; ready.current = { shown: false, loaded: false }
        fade.setValue(1); setShot(uri)
        setTimeout(late, 700)
        return
      }
      veilTo(t)
    })
    return () => setSwitcher(null)
  })

  return (
    <View style={st.fill}>
      {children}
      {/* a pop-up layer: the phone always draws it above the app's screens, status bar included */}
      <Modal visible={!!shot || !!veil} transparent animationType="none" statusBarTranslucent navigationBarTranslucent hardwareAccelerated
        onShow={() => { ready.current.shown = true; go() }} onRequestClose={() => undefined}>
        {!!shot && <Animated.Image source={{ uri: shot }} onLoad={() => { ready.current.loaded = true; go() }} onError={late} fadeDuration={0} resizeMode="cover" style={[st.over, { opacity: fade }]} />}
        {!!veil && <Animated.View style={[st.over, { backgroundColor: veil, opacity: fade }]} />}
      </Modal>
    </View>
  )
}

const st = StyleSheet.create({ fill: { flex: 1, backgroundColor: C.page }, over: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 10, elevation: 10 } })
