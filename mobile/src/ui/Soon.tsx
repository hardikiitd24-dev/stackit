// Shown the moment someone taps a tool that is listed but not built yet: say so plainly, and point to what works now.
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Clock } from 'lucide-react-native'
import { TOOLS } from '../data'
import { CATALOG } from '../engine/catalog'
import { Sheet } from './Sheet'
import { C, F, themed } from './theme'
export const WORKING = new Set(['img-pdf', 'heic-pdf']) // plus the scanner itself
export function SoonSheet({ tool, onClose }: { tool: string | null; onClose: () => void }) {
  const name = TOOLS.find((t) => t.id === tool)?.name ?? 'This tool'
  return (
    <Sheet open={!!tool} onClose={onClose}>
      <View style={st.icon}><Clock size={22} color={C.primaryT} strokeWidth={1.8} /></View>
      <Text style={st.t}>{name} isn’t ready yet</Text>
      <Text style={st.p}>It’s listed so you can see what’s coming. {Object.keys(CATALOG).length} other tools work now, all on this phone.</Text>
      <View style={st.row}>
        <Pressable onPress={onClose} style={[st.btn, st.sec]} accessibilityRole="button"><Text style={st.secT}>OK</Text></Pressable>
        <Pressable onPress={() => { onClose(); router.push('/tools') }} style={[st.btn, st.main]} accessibilityRole="button"><Text style={st.mainT}>See all tools</Text></Pressable>
      </View>
    </Sheet>
  )
}
const st = themed(() => StyleSheet.create({
  icon: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.primaryL, alignItems: 'center', justifyContent: 'center' },
  t: { fontFamily: F.s, fontSize: 20, color: C.ink },
  p: { fontFamily: F.r, fontSize: 15, lineHeight: 21, color: C.ink2 },
  row: { flexDirection: 'row', gap: 10, marginTop: 4 },
  btn: { flex: 1, height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  sec: { backgroundColor: C.soft }, secT: { fontFamily: F.s, fontSize: 16, color: C.ink },
  main: { backgroundColor: C.primary }, mainT: { fontFamily: F.s, fontSize: 16, color: '#fff' },
}))
