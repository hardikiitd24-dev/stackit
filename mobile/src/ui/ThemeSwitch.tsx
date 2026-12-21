// The light/dark switch in the home screen's top bar: the knob slides across, then the app redraws in the
// other colours. The choice is kept on this phone; with no choice, the app follows the phone's own setting.
import { useRef, useState } from 'react'
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import { Moon, Sun } from 'lucide-react-native'
import { C, drawn, switchTheme, themed, useTheme } from './theme'

const W = 58, H = 32, K = 26, TRAVEL = W - K - 6

export function ThemeSwitch() {
  const theme = useTheme(), dark = theme === 'dark'
  const [x] = useState(() => new Animated.Value(dark ? TRAVEL : 0))
  const busy = useRef(false)
  const flip = () => {
    if (busy.current) return
    busy.current = true
    Haptics.selectionAsync().catch(() => undefined)
    Animated.timing(x, { toValue: dark ? 0 : TRAVEL, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true })
      .start(() => { busy.current = false; switchTheme(dark ? 'light' : 'dark') })
  }
  return (
    <Pressable onPress={flip} onLayout={drawn} hitSlop={8} accessibilityRole="switch" accessibilityLabel="Dark mode" accessibilityState={{ checked: dark }} style={st.track}>
      <View style={st.icons} pointerEvents="none"><Sun size={13} color={C.ink3} /><Moon size={13} color={C.ink3} /></View>
      <Animated.View style={[st.knob, { transform: [{ translateX: x }] }]} pointerEvents="none">
        {dark ? <Moon size={15} color={C.primaryT} strokeWidth={2.4} /> : <Sun size={15} color={C.accent} strokeWidth={2.4} />}
      </Animated.View>
    </Pressable>
  )
}

const st = themed(() => StyleSheet.create({
  track: { width: W, height: H, borderRadius: H / 2, backgroundColor: C.soft, borderWidth: 1, borderColor: C.line2, justifyContent: 'center' },
  icons: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  knob: { position: 'absolute', left: 2, width: K, height: K, borderRadius: K / 2, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
}))
