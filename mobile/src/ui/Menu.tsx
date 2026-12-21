// The ··· menu: a small popover that grows from the button that opened it (top right), not from the middle.
import { useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { FadeOut, withTiming } from 'react-native-reanimated'
import { MoreHorizontal } from 'lucide-react-native'
import { C, F, themed } from './theme'
import { EASE_OUT } from './motion'
// grows from 94% at the button's corner: nothing appears from nothing
const grow = () => { 'worklet'; return { initialValues: { opacity: 0, transform: [{ scale: 0.94 }] }, animations: { opacity: withTiming(1, { duration: 150 }), transform: [{ scale: withTiming(1, { duration: 180, easing: EASE_OUT }) }] } } }
export type Item = { label: string; icon: React.ReactNode; onPress: () => void; danger?: boolean }
export function MoreButton({ items, dark, label = 'More options' }: { items: Item[]; dark?: boolean; label?: string }) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState({ x: 0, y: 0 })
  return (
    <>
      <Pressable onPress={(e) => { setAt({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }); setOpen(true) }} hitSlop={8} accessibilityRole="button" accessibilityLabel={label}
        style={({ pressed }) => [st.btn, dark && { backgroundColor: 'rgba(255,255,255,0.12)' }, pressed && { transform: [{ scale: 0.94 }] }]}>
        <MoreHorizontal size={22} color={dark ? '#fff' : C.ink} />
      </Pressable>
      <Modal transparent visible={open} animationType="none" onRequestClose={() => setOpen(false)}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} accessibilityLabel="Close the menu" />
        {open && (
          <Animated.View entering={grow} exiting={FadeOut.duration(120)}
            style={[st.menu, { top: at.y + 18, right: 12, transformOrigin: 'top right' }]}>
            {items.map((it, i) => (
              <Pressable key={it.label} onPress={() => { setOpen(false); setTimeout(it.onPress, 60) }} accessibilityRole="menuitem"
                style={({ pressed }) => [st.item, i > 0 && st.line, pressed && { backgroundColor: C.soft }]}>
                <Text style={[st.itemT, it.danger && { color: C.bad }]}>{it.label}</Text>
                <View>{it.icon}</View>
              </Pressable>
            ))}
          </Animated.View>
        )}
      </Modal>
    </>
  )
}
const st = themed(() => StyleSheet.create({
  btn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card },
  menu: { position: 'absolute', width: 250, borderRadius: 16, backgroundColor: C.card, overflow: 'hidden', shadowColor: '#06120f', shadowOpacity: 0.22, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 12 },
  item: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 48 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line2 },
  itemT: { fontFamily: F.m, fontSize: 16, color: C.ink },
}))
