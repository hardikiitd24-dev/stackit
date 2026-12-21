// About StackIt: what it is, the privacy policy and terms (the same words as the website), and the open-source credits.
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import Constants from 'expo-constants'
import { ChevronLeft, ChevronRight, FileText, Heart, ShieldCheck } from 'lucide-react-native'
import { C, F, themed } from '../ui/theme'
import { goBack } from '../lib/nav'

const ROWS = [
  { doc: 'privacy', label: 'Privacy policy', line: 'Your files never leave this phone', Icon: ShieldCheck },
  { doc: 'terms', label: 'Terms of use', line: 'The rules for using StackIt', Icon: FileText },
  { doc: 'credits', label: 'Open-source credits', line: 'The free software StackIt is built with', Icon: Heart },
] as const

export default function About() {
  return (
    <SafeAreaView style={st.root} edges={['top', 'bottom']}>
      <View style={st.head}>
        <Pressable onPress={goBack} style={st.back} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}><ChevronLeft size={22} color={C.ink} /></Pressable>
        <Text style={st.title}>About</Text><View style={st.back} />
      </View>
      <ScrollView contentContainerStyle={st.body}>
        <Text style={st.name}>StackIt</Text>
        <Text style={st.ver}>Version {Constants.expoConfig?.version ?? '1.0.0'}</Text>
        <Text style={st.p}>Scan, convert, compress, sign and translate documents. Every tool runs on this phone: your files are never uploaded, and StackIt has no accounts, analytics or ads.</Text>
        <View style={st.list}>
          {ROWS.map(({ doc, label, line, Icon }, i) => (
            <Pressable key={doc} onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc } })} style={({ pressed }) => [st.row, i > 0 && st.line, pressed && { opacity: 0.6 }]} accessibilityRole="button">
              <Icon size={20} color={C.primaryT} />
              <View style={{ flex: 1 }}><Text style={st.rowT}>{label}</Text><Text style={st.rowS}>{line}</Text></View>
              <ChevronRight size={18} color={C.ink3} />
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const st = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.page },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, height: 52 },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: F.s, fontSize: 17, color: C.ink },
  body: { padding: 20, gap: 10, paddingBottom: 48 },
  name: { fontFamily: F.b, fontSize: 28, color: C.ink, letterSpacing: -0.4 },
  ver: { fontFamily: F.m, fontSize: 14, color: C.ink3 },
  p: { fontFamily: F.r, fontSize: 15.5, lineHeight: 23, color: C.ink2 },
  list: { marginTop: 10, borderRadius: 16, backgroundColor: C.card, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14, minHeight: 64 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.line2 },
  rowT: { fontFamily: F.s, fontSize: 16, color: C.ink }, rowS: { fontFamily: F.r, fontSize: 13.5, color: C.ink3, marginTop: 2 },
}))
