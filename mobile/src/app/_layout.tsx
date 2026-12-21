import { Buffer } from 'buffer'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { EngineHost } from '../engine/Host'
import { useFonts, InstrumentSans_400Regular, InstrumentSans_500Medium, InstrumentSans_600SemiBold, InstrumentSans_700Bold } from '@expo-google-fonts/instrument-sans'
import { C, useTheme } from '../ui/theme'
import { ThemeFade } from '../ui/ThemeFade'

// jpeg-js expects Node's Buffer when it writes a JPEG
const g = globalThis as unknown as { Buffer?: typeof Buffer }
if (!g.Buffer) g.Buffer = Buffer

export default function Root() {
  const [ready] = useFonts({ InstrumentSans_400Regular, InstrumentSans_500Medium, InstrumentSans_600SemiBold, InstrumentSans_700Bold })
  const theme = useTheme()
  // the window behind the screens, so no light edge shows in dark while a screen slides in
  useEffect(() => { SystemUI.setBackgroundColorAsync(C.page).catch(() => undefined) }, [theme])
  if (!ready) return null
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: C.page }}>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <ThemeFade>
      {/* keyed on the theme, so every screen is drawn again in the new colours */}
      <Stack key={theme} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.page } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', contentStyle: { backgroundColor: C.dark } }} />
      </Stack>
      </ThemeFade>
      <EngineHost />
    </GestureHandlerRootView>
  )
}
