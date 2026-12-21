// A bottom sheet that slides up on the iOS drawer curve, with a scrim. Tapping the scrim closes it.
import { useEffect, useState } from 'react'
import { Modal, Pressable, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, runOnJS } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { C, themed } from './theme'
import { EASE_DRAWER, EASE_OUT, T } from './motion'
export function Sheet({ open, onClose, children, dark }: { open: boolean; onClose: () => void; children: React.ReactNode; dark?: boolean }) {
  const reduce = useReducedMotion(), insets = useSafeAreaInsets()
  const [shown, setShown] = useState(open)
  const y = useSharedValue(1), fade = useSharedValue(0)
  if (open && !shown) setShown(true) // mount before animating in
  useEffect(() => {
    if (open) { y.set(withTiming(0, { duration: reduce ? 0 : T.sheet, easing: EASE_DRAWER })); fade.set(withTiming(1, { duration: T.ui, easing: EASE_OUT })) }
    else if (shown) { fade.set(withTiming(0, { duration: T.fast })); y.set(withTiming(1, { duration: reduce ? 0 : 220, easing: EASE_DRAWER }, (f) => { if (f) runOnJS(setShown)(false) })) }
  }, [open, shown, y, fade, reduce])
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: y.value * 520 }] }))
  const scrim = useAnimatedStyle(() => ({ opacity: fade.value }))
  if (!shown) return null
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[st.scrim, scrim]}><Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" /></Animated.View>
      <Animated.View style={[st.sheet, { paddingBottom: 20 + insets.bottom, backgroundColor: dark ? C.dark2 : '#fff' }, sheet]}>
        <View style={[st.grab, dark && { backgroundColor: 'rgba(255,255,255,0.25)' }]} />
        {children}
      </Animated.View>
    </Modal>
  )
}
const st = themed(() => StyleSheet.create({
  scrim: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(6,14,12,0.45)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 10, gap: 14 },
  grab: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: C.line2, marginBottom: 4 },
}))
