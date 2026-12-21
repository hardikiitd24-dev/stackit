// Every tool, grouped the way people look for them, with the same filters as the website.
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { notify } from '../lib/ask'
import { photosToPdf } from '../lib/convert'
import { engineWorks } from '../lib/engine'
import { SoonSheet, WORKING } from '../ui/Soon'
import { router } from 'expo-router'
import * as DocumentPicker from 'expo-document-picker'
import * as Haptics from 'expo-haptics'
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react-native'
import { CATS, TOOLS, type Family } from '../data'
import { ToolIcon } from '../ui/icons'
import { C, F, themed } from '../ui/theme'
import { goBack } from '../lib/nav'

const TABS: { id: 'all' | Family; name: string }[] = [
  { id: 'all', name: 'All tools' }, { id: 'pdf', name: 'PDF tools' }, { id: 'office', name: 'Office tools' }, { id: 'images', name: 'Image tools' }, { id: 'read', name: 'Summarise and translate' },
]
const POPULAR = ['compress', 'img-pdf', 'sign', 'pdf-word', 'merge', 'heic-pdf'] // same order as home, from published usage data // most used, from published PDF-tool usage

export default function Tools() {
  const [tab, setTab] = useState<'all' | Family>('all')
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const groups = useMemo(() => CATS.filter((c) => tab === 'all' || c.family === tab)
    .map((c) => ({ cat: c, tools: TOOLS.filter((t) => t.cat === c.id && (!needle || `${t.name} ${t.desc}`.toLowerCase().includes(needle))) }))
    .filter((g) => g.tools.length), [tab, needle])
  const [soon, setSoon] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const open = async (toolId: string) => {
    Haptics.selectionAsync().catch(() => {})
    if (!WORKING.has(toolId)) { if (engineWorks(toolId)) router.push({ pathname: '/tool/[id]', params: { id: toolId } }); else setSoon(toolId); return } // say so now, not after a file picker
    const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true, type: toolId === 'heic-pdf' ? ['image/heic', 'image/heif'] : ['image/jpeg', 'image/png'] })
    if (r.canceled) return
    try { setBusy(true); const doc = await photosToPdf(r.assets.map((a) => a.uri), r.assets.length > 1 ? 'Photos' : r.assets[0].name.replace(/\.[^.]+$/, ''))
      router.replace({ pathname: '/doc/[id]', params: { id: doc.id, fresh: '1' } }) } catch { notify('Could not make the PDF', 'One of the photos could not be read.') } finally { setBusy(false) }
    return
  }
  const shown = groups.reduce((n, g) => n + g.tools.length, 0)
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.page }} edges={['top']}>
      <View style={st.bar}>
        <Pressable onPress={goBack} style={st.back} accessibilityLabel="Back" hitSlop={8}><ChevronLeft size={24} color={C.ink} /></Pressable>
        <Text style={st.title}>All tools</Text>
        <View style={{ width: 44 }} />
      </View>
      <View style={st.find}><Search size={18} color={C.ink3} /><TextInput value={q} onChangeText={setQ} placeholder="Find a tool, like rotate or Excel" placeholderTextColor={C.ink3} style={st.input} autoCorrect={false} clearButtonMode="while-editing" /></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.tabs} style={{ flexGrow: 0 }}>
        {TABS.map((t) => (
          <Pressable key={t.id} onPress={() => { setTab(t.id); Haptics.selectionAsync().catch(() => {}) }} style={[st.tab, tab === t.id && st.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t.id }}>
            <Text style={[st.tabT, tab === t.id && { color: '#fff' }]}>{t.name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView contentContainerStyle={st.list} keyboardShouldPersistTaps="handled">
        {tab === 'all' && !needle && (
          <View style={st.group}>
            <Text style={st.groupT}>Popular</Text>
            <View style={st.card}>
              {POPULAR.map((tid, i) => { const t = TOOLS.find((x) => x.id === tid)!
                return (
                  <Pressable key={tid} onPress={() => open(tid)} style={({ pressed }) => [st.row, i > 0 && st.rowLine, pressed && { backgroundColor: C.primaryL }]} accessibilityRole="button" accessibilityLabel={t.name}>
                    <ToolIcon cat={t.cat} tool={tid} /><Text style={[st.rowT, { flex: 1 }]}>{t.name}</Text><ChevronRight size={18} color={C.ink3} />
                  </Pressable>
                ) })}
            </View>
          </View>
        )}
        {!shown && <Text style={st.empty}>No tool matches “{q}”. Try a file type, like Excel, or an action, like rotate.</Text>}
        {groups.map((g) => (
          <Animated.View key={g.cat.id} entering={FadeIn.duration(220)} layout={LinearTransition} style={st.group}>
            <Text style={st.groupT}>{g.cat.name}</Text>
            <View style={st.card}>
              {g.tools.map((t, i) => {
                return (
                  <Pressable key={t.id} onPress={() => open(t.id)} style={({ pressed }) => [st.row, i > 0 && st.rowLine, pressed && { backgroundColor: C.primaryL }]} accessibilityRole="button" accessibilityLabel={`${t.name}. ${t.desc}`}>
                    <ToolIcon cat={t.cat} tool={t.id} />
                    <View style={{ flex: 1 }}><Text style={st.rowT}>{t.name}</Text></View>
                    <ChevronRight size={18} color={C.ink3} />
                  </Pressable>
                ) })}
            </View>
          </Animated.View>
        ))}
        <Text style={st.foot}>Pick a tool, then choose the file.</Text>
      </ScrollView>
      <SoonSheet tool={soon} onClose={() => setSoon(null)} />
      {busy && <View style={st.busy}><View style={st.busyCard}><Text style={st.busyT}>Making the PDF…</Text></View></View>}
    </SafeAreaView>
  )
}
const st = themed(() => StyleSheet.create({
  busy: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' },
  busyCard: { backgroundColor: C.card, borderRadius: 16, paddingHorizontal: 22, paddingVertical: 16 }, busyT: { fontFamily: F.m, fontSize: 15, color: C.ink },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, height: 52 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: F.s, fontSize: 17, color: C.ink },
  find: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, height: 48, paddingHorizontal: 14, borderRadius: 14, backgroundColor: C.card },
  input: { flex: 1, fontFamily: F.r, fontSize: 16, color: C.ink },
  tabs: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 99, backgroundColor: C.card },
  tabOn: { backgroundColor: C.primary },
  tabT: { fontFamily: F.s, fontSize: 14, color: C.ink }, tabN: { fontFamily: F.m, fontSize: 12, color: C.ink3 },
  list: { paddingHorizontal: 16, paddingBottom: 48 },
  empty: { fontFamily: F.r, fontSize: 15, color: C.ink2, textAlign: 'center', marginTop: 32 },
  group: { marginTop: 12 },
  groupT: { fontFamily: F.r, fontSize: 13, color: C.ink3, marginBottom: 6, marginLeft: 4 },
  card: { backgroundColor: C.card, borderRadius: 16, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 56 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line2 },
  tag: { width: 32, height: 38, borderRadius: 5, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 4 },
  tagT: { fontFamily: F.b, fontSize: 8, color: '#fff' },
  rowT: { fontFamily: F.r, fontSize: 16, color: C.ink },
  foot: { fontFamily: F.r, fontSize: 13, color: C.ink3, textAlign: 'center', marginTop: 20 },
}))
