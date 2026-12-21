// One folder: its folders, then its documents. New folder, rename and delete live here.
import { useState } from 'react'
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { confirm } from '../lib/ask'
import { router, useLocalSearchParams } from 'expo-router'
import { ChevronLeft, ChevronRight, Folder, FolderPlus, Pencil, Trash2 } from 'lucide-react-native'
import { addFolder, childFolders, deleteFolder, folderName, renameFolder, useLibrary } from '../lib/recents'
import { MoreButton } from '../ui/Menu'
import { C, F, themed } from '../ui/theme'
import { Thumb, describe } from '../ui/FilePreview'
import { goBack } from '../lib/nav'
const when = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
export default function FolderScreen() {
  const { path = '' } = useLocalSearchParams<{ path: string }>()
  const { docs, folders } = useLibrary()
  const [dialog, setDialog] = useState<'new' | 'rename' | null>(null)
  const [name, setName] = useState('')
  const subs = childFolders(folders, path), mine = docs.filter((d) => d.folder === path)
  const count = (f: string) => docs.filter((d) => d.folder === f || d.folder?.startsWith(f + '/')).length
  const submit = () => {
    if (dialog === 'new') addFolder(path, name)
    if (dialog === 'rename' && name.trim()) { renameFolder(path, name); const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) + '/' : ''; router.setParams({ path: parent + name.trim().replace(/\//g, '-') }) }
    setDialog(null)
  }
  return (
    <SafeAreaView style={st.root} edges={['top']}>
      <View style={st.bar}>
        <Pressable onPress={goBack} style={st.icon} accessibilityLabel="Back" hitSlop={6}><ChevronLeft size={24} color={C.primaryT} /></Pressable>
        <Text style={st.title} numberOfLines={1}>{folderName(path)}</Text>
        <MoreButton label="Folder options" items={[
          { label: 'New folder', icon: <FolderPlus size={19} color={C.ink} />, onPress: () => { setName(''); setDialog('new') } },
          { label: 'Rename', icon: <Pencil size={18} color={C.ink} />, onPress: () => { setName(folderName(path)); setDialog('rename') } },
          { label: 'Delete folder', icon: <Trash2 size={19} color={C.bad} />, danger: true, onPress: () => confirm(`Delete “${folderName(path)}”?`, 'Its documents are kept and move up one level.', 'Delete', () => { deleteFolder(path); goBack() }) },
        ]} />
      </View>
      <ScrollView contentContainerStyle={st.wrap}>
        {subs.length > 0 && <View style={st.list}>{subs.map((f, i) => (
          <Pressable key={f} onPress={() => router.push({ pathname: '/folder', params: { path: f } })} style={({ pressed }) => [st.row, i > 0 && st.line, pressed && { backgroundColor: C.soft }]} accessibilityRole="button">
            <View style={st.fi}><Folder size={22} color={C.primaryT} strokeWidth={1.8} /></View><Text style={[st.rowT, { flex: 1 }]}>{folderName(f)}</Text><Text style={st.count}>{count(f) || ''}</Text><ChevronRight size={18} color={C.ink3} />
          </Pressable>))}</View>}
        {mine.length > 0 && <View style={st.list}>{mine.map((d, i) => (
          <Pressable key={d.id} onPress={() => router.push({ pathname: '/doc/[id]', params: { id: d.id } })} style={({ pressed }) => [st.row, i > 0 && st.line, pressed && { backgroundColor: C.soft }]} accessibilityRole="button">
            <Thumb d={d} style={st.thumb} /><View style={{ flex: 1 }}><Text style={st.rowT} numberOfLines={1}>{d.name}</Text><Text style={st.rowS}>{describe(d)} · {when(d.at)}</Text></View><ChevronRight size={18} color={C.ink3} />
          </Pressable>))}</View>}
        {!subs.length && !mine.length && <View style={st.empty}><Text style={st.emptyT}>This folder is empty</Text><Text style={st.emptyS}>Choose it when you save a scan, or move a document here from its ··· menu.</Text></View>}
      </ScrollView>
      <Modal transparent visible={!!dialog} animationType="fade" onRequestClose={() => setDialog(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.modalWrap}>
          <Pressable style={st.scrim} onPress={() => setDialog(null)} accessibilityLabel="Cancel" />
          <View style={st.dialog}>
            <Text style={st.dialogT}>{dialog === 'new' ? `New folder in ${folderName(path)}` : 'Rename folder'}</Text>
            <TextInput value={name} onChangeText={setName} autoFocus selectTextOnFocus style={st.field} returnKeyType="done" onSubmitEditing={submit} placeholder="Folder name" placeholderTextColor={C.ink3} />
            <View style={st.acts}>
              <Pressable onPress={() => setDialog(null)} style={st.dBtn}><Text style={st.dBtnT}>Cancel</Text></Pressable>
              <Pressable onPress={submit} style={[st.dBtn, { backgroundColor: C.primary }]}><Text style={[st.dBtnT, { color: '#fff' }]}>{dialog === 'new' ? 'Create' : 'Save'}</Text></Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  )
}
const st = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.page },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 52 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontFamily: F.s, fontSize: 17, color: C.ink, textAlign: 'center' },
  wrap: { padding: 16, gap: 12 },
  list: { backgroundColor: C.card, borderRadius: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingLeft: 12, paddingRight: 14 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line2 },
  fi: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 44, height: 58, borderRadius: 4, backgroundColor: C.soft, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line2 },
  rowT: { fontFamily: F.m, fontSize: 16, color: C.ink }, rowS: { fontFamily: F.r, fontSize: 13, color: C.ink3, marginTop: 2 },
  count: { fontFamily: F.r, fontSize: 15, color: C.ink3 },
  empty: { borderRadius: 14, backgroundColor: C.card, padding: 20, gap: 6 }, emptyT: { fontFamily: F.s, fontSize: 17, color: C.ink }, emptyS: { fontFamily: F.r, fontSize: 14, lineHeight: 20, color: C.ink3 },
  modalWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  scrim: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: C.scrim },
  dialog: { width: '100%', maxWidth: 360, backgroundColor: C.card, borderRadius: 20, padding: 18, gap: 14 },
  dialogT: { fontFamily: F.s, fontSize: 18, color: C.ink },
  field: { height: 48, borderRadius: 12, borderWidth: 1.5, borderColor: C.line2, paddingHorizontal: 12, fontFamily: F.r, fontSize: 16, color: C.ink },
  acts: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end' },
  dBtn: { height: 44, paddingHorizontal: 16, borderRadius: 12, justifyContent: 'center', backgroundColor: C.soft }, dBtnT: { fontFamily: F.s, fontSize: 15, color: C.ink },
}))
