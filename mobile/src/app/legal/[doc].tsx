// The privacy policy, terms of use (word for word from the website) and open-source credits, readable offline.
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import { ChevronLeft } from 'lucide-react-native'
import { LEGAL, type LegalDoc } from '../../engine/legal'
import { C, F, themed } from '../../ui/theme'
import { goBack } from '../../lib/nav'

const CREDITS: LegalDoc = {
  title: 'Open-source credits',
  sections: [
    { h: '', p: ['StackIt is built with free, open-source software. Thank you to everyone who makes it. Each is used under its own licence.'] },
    { h: 'Documents and PDF', p: ['• PDF.js by Mozilla (Apache 2.0)', '• pdf-lib and fontkit, Cantoo editions (MIT)', '• docx (MIT)', '• mammoth (BSD 2-Clause)', '• PptxGenJS (MIT)', '• SheetJS (Apache 2.0)', '• fflate (MIT)'] },
    { h: 'Text recognition and translation', p: ['• Tesseract.js and its English data (Apache 2.0)', '• Bergamot translator, made for Firefox (Mozilla Public License 2.0)', '• Firefox translation models by Mozilla (Creative Commons Attribution-ShareAlike 4.0)'] },
    { h: 'Pictures', p: ['• heic2any (MIT)', '• jpeg-js (BSD 3-Clause)'] },
    { h: 'Fonts', p: ['• Noto fonts by Google (SIL Open Font License 1.1)', '• Liberation Sans (SIL Open Font License 1.1)', '• Instrument Sans (SIL Open Font License 1.1)'] },
    { h: 'The app', p: ['• React and React Native by Meta (MIT)', '• Expo (MIT)', '• Lucide icons (ISC)', '• react-native-svg, Reanimated, Gesture Handler, WebView (MIT)'] },
  ],
}

export default function Legal() {
  const { doc } = useLocalSearchParams<{ doc: string }>()
  const d = doc === 'privacy' || doc === 'terms' ? LEGAL[doc] : CREDITS
  return (
    <SafeAreaView style={st.root} edges={['top', 'bottom']}>
      <View style={st.head}>
        <Pressable onPress={goBack} style={st.back} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}><ChevronLeft size={22} color={C.ink} /></Pressable>
        <Text style={st.title} numberOfLines={1}>{d.title}</Text><View style={st.back} />
      </View>
      <ScrollView contentContainerStyle={st.body}>
        <Text style={st.h1} accessibilityRole="header">{d.title}</Text>
        {d.sections.map((s, i) => (
          <View key={i} style={st.sec}>
            {!!s.h && <Text style={st.h2} accessibilityRole="header">{s.h}</Text>}
            {s.p.map((p, j) => <Text key={j} style={[st.p, p.startsWith('Last updated') && st.date]} selectable>{p}</Text>)}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  )
}

const st = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.page },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, height: 52 },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: F.s, fontSize: 17, color: C.ink },
  body: { paddingHorizontal: 22, paddingTop: 8, paddingBottom: 56, gap: 18 },
  h1: { fontFamily: F.b, fontSize: 28, color: C.ink, letterSpacing: -0.4 },
  sec: { gap: 8 },
  h2: { fontFamily: F.s, fontSize: 18, color: C.ink, marginTop: 4 },
  p: { fontFamily: F.r, fontSize: 15.5, lineHeight: 23, color: C.ink2 },
  date: { fontFamily: F.m, fontSize: 13.5, color: C.ink3 },
}))
