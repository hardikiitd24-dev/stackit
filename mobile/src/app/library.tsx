// Recents: every scan and tool result saved on this phone. Open it for tools, share it, rename it or delete it.
import { useState } from 'react'
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { confirm } from '../lib/ask'
import { router } from 'expo-router'
import * as Sharing from 'expo-sharing'
import * as Haptics from 'expo-haptics'
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated'
import { Camera, ChevronLeft, FolderOpen, Pencil, Share2, Trash2 } from 'lucide-react-native'
import { fileOf, removeRecent, renameRecent, useRecents, type Recent } from '../lib/recents'
import { C, F, shadow, themed } from '../ui/theme'
import { Thumb, describe } from '../ui/FilePreview'
import { goBack } from '../lib/nav'

const size = (b: number) => b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`
const date = (t: number) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export default function Library() {
  const docs = useRecents()
  const [renaming, setRenaming] = useState<Recent | null>(null)
  const [name, setName] = useState('')
  const open = (r: Recent) => { Haptics.selectionAsync().catch(() => {}); router.push({ pathname: '/doc/[id]', params: { id: r.id } }) }
  const share = async (r: Recent) => {
    const f = fileOf(r)
    if (Platform.OS === 'web') { const a = document.createElement('a'); a.href = f.uri; a.download = f.name; a.click(); return }
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri, { mimeType: f.mime, UTI: f.uti, dialogTitle: f.name })
  }
  const del = (r: Recent) => confirm(`Delete ${r.name}?`, 'It is removed from this phone. This cannot be undone.', 'Delete', () => { removeRecent(r.id); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}) })
  const total = docs.reduce((n, d) => n + d.size, 0)
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.page }} edges={['top']}>
      <View style={st.bar}>
        <Pressable onPress={goBack} style={st.back} accessibilityLabel="Back" hitSlop={8}><ChevronLeft size={24} color={C.ink} /></Pressable>
        <Text style={st.title}>Recents</Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={st.list}>
        <Text style={st.sub}>{docs.length ? `${docs.length} document${docs.length === 1 ? '' : 's'} · ${size(total)} · saved on this phone only` : 'Saved on this phone only'}</Text>
        {!docs.length && (
          <View style={st.empty}>
            <View style={st.emptyIcon}><FolderOpen size={28} color={C.primaryT} /></View>
            <Text style={st.emptyT}>No documents yet</Text>
            <Text style={st.emptyS}>Scans you save are kept here.</Text>
            <Pressable onPress={() => router.replace('/scan')} style={st.emptyB}><Camera size={18} color="#fff" /><Text style={st.emptyBT}>Scan a document</Text></Pressable>
          </View>
        )}
        {docs.map((r, i) => (
          <Animated.View key={r.id} entering={FadeInDown.delay(Math.min(i, 8) * 30).duration(260)} layout={LinearTransition} style={[st.card, shadow, { shadowOpacity: 0.06 }]}>
            <Pressable onPress={() => open(r)} style={st.main} accessibilityRole="button" accessibilityLabel={`Open ${r.name}`}>
              <Thumb d={r} style={st.thumb} />
              <View style={{ flex: 1 }}>
                <Text style={st.name} numberOfLines={2}>{r.name.replace(/\.pdf$/, '')}</Text>
                <Text style={st.meta}>{describe(r)} · {size(r.size)}</Text>
                <Text style={st.meta}>{date(r.at)}</Text>
              </View>
            </Pressable>
            <View style={st.acts}>
              <Act label="Share" onPress={() => share(r)}><Share2 size={17} color={C.primaryT} /></Act>
              <Act label="Rename" onPress={() => { setName(r.name.replace(/\.pdf$/, '')); setRenaming(r) }}><Pencil size={17} color={C.primaryT} /></Act>
              <Act label="Delete" onPress={() => del(r)}><Trash2 size={17} color={C.bad} /></Act>
            </View>
          </Animated.View>
        ))}
      </ScrollView>
      <Modal transparent visible={!!renaming} animationType="fade" onRequestClose={() => setRenaming(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.modalWrap}>
          <Pressable style={st.scrim} onPress={() => setRenaming(null)} accessibilityLabel="Cancel renaming" />
          <View style={st.dialog}>
            <Text style={st.dialogT}>Rename</Text>
            <TextInput value={name} onChangeText={setName} autoFocus selectTextOnFocus style={st.field} returnKeyType="done"
              onSubmitEditing={() => { if (renaming) renameRecent(renaming.id, name); setRenaming(null) }} />
            <View style={st.dialogActs}>
              <Pressable onPress={() => setRenaming(null)} style={st.dBtn}><Text style={st.dBtnT}>Cancel</Text></Pressable>
              <Pressable onPress={() => { if (renaming) renameRecent(renaming.id, name); setRenaming(null) }} style={[st.dBtn, { backgroundColor: C.primary }]}><Text style={[st.dBtnT, { color: '#fff' }]}>Save</Text></Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  )
}
function Act({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [st.act, pressed && { backgroundColor: C.primaryL }]}>{children}<Text style={st.actT}>{label}</Text></Pressable>
}
const st = themed(() => StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, height: 52 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: F.b, fontSize: 18, color: C.ink },
  list: { padding: 16, paddingBottom: 48, gap: 12 },
  sub: { fontFamily: F.m, fontSize: 13, color: C.ink3, marginBottom: 2 },
  card: { backgroundColor: C.card, borderRadius: 18, overflow: 'hidden' },
  main: { flexDirection: 'row', gap: 14, padding: 12 },
  thumb: { width: 64, height: 84, borderRadius: 8, backgroundColor: C.soft },
  name: { fontFamily: F.s, fontSize: 16, color: C.ink }, meta: { fontFamily: F.r, fontSize: 13, color: C.ink3, marginTop: 3 },
  acts: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line2 },
  act: { flex: 1, height: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  actT: { fontFamily: F.s, fontSize: 14, color: C.ink2 },
  empty: { alignItems: 'center', gap: 8, padding: 28, marginTop: 24, borderRadius: 20, backgroundColor: C.card },
  emptyIcon: { width: 60, height: 60, borderRadius: 18, backgroundColor: C.primaryL, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  emptyT: { fontFamily: F.b, fontSize: 19, color: C.ink }, emptyS: { fontFamily: F.r, fontSize: 14, color: C.ink3, textAlign: 'center' },
  emptyB: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 18, borderRadius: 14, backgroundColor: C.primary, marginTop: 10 },
  emptyBT: { fontFamily: F.s, fontSize: 15, color: '#fff' },
  modalWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  scrim: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: C.scrim },
  dialog: { width: '100%', maxWidth: 360, backgroundColor: C.card, borderRadius: 20, padding: 18, gap: 14 },
  dialogT: { fontFamily: F.b, fontSize: 18, color: C.ink },
  field: { height: 48, borderRadius: 12, borderWidth: 1.5, borderColor: C.line2, paddingHorizontal: 12, fontFamily: F.r, fontSize: 16, color: C.ink },
  dialogActs: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end' },
  dBtn: { height: 44, paddingHorizontal: 16, borderRadius: 12, justifyContent: 'center', backgroundColor: C.soft }, dBtnT: { fontFamily: F.s, fontSize: 15, color: C.ink },
}))
