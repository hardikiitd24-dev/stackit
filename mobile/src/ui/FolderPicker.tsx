// Choose a folder (or make a new one inside the chosen one). Used when saving and when moving a document.
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { Check, Folder, FolderPlus, Inbox } from 'lucide-react-native'
import { addFolder, folderName, useLibrary } from '../lib/recents'
import { Sheet } from './Sheet'
import { C, F, themed } from './theme'
export function FolderPicker({ open, value, onPick, onClose, title = 'Choose a folder' }: { open: boolean; value: string; onPick: (path: string) => void; onClose: () => void; title?: string }) {
  const { folders } = useLibrary()
  const [sel, setSel] = useState(value)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [lastOpen, setLastOpen] = useState(open)
  if (open !== lastOpen) { setLastOpen(open); if (open) { setSel(value); setAdding(false); setName('') } }
  const make = () => { const p = addFolder(sel, name); if (p) { setSel(p); setAdding(false); setName('') } }
  return (
    <Sheet open={open} onClose={onClose}>
      <Text style={st.title}>{title}</Text>
      <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={st.list}>
        <Row path="" label="Documents (no folder)" depth={0} sel={sel} setSel={setSel} />
        {folders.map((f) => <Row key={f} path={f} label={folderName(f)} depth={f.split('/').length - 1} sel={sel} setSel={setSel} />)}
      </ScrollView>
      {adding ? (
        <View style={st.newRow}>
          <TextInput value={name} onChangeText={setName} autoFocus placeholder={sel ? `New folder in ${folderName(sel)}` : 'New folder'} placeholderTextColor={C.ink3} style={st.input} returnKeyType="done" onSubmitEditing={make} />
          <Pressable onPress={make} style={st.add}><Text style={st.addT}>Add</Text></Pressable>
        </View>
      ) : (
        <Pressable onPress={() => setAdding(true)} style={st.newBtn} accessibilityRole="button"><FolderPlus size={19} color={C.primaryT} strokeWidth={1.8} /><Text style={st.newT}>{sel ? `New folder in ${folderName(sel)}` : 'New folder'}</Text></Pressable>
      )}
      <Pressable onPress={() => onPick(sel)} style={({ pressed }) => [st.main, pressed && { transform: [{ scale: 0.98 }] }]} accessibilityRole="button"><Text style={st.mainT}>{sel ? `Use ${folderName(sel)}` : 'Use Documents'}</Text></Pressable>
    </Sheet>
  )
}
function Row({ path, label, depth, sel, setSel }: { path: string; label: string; depth: number; sel: string; setSel: (p: string) => void }) {
  return (
    <Pressable onPress={() => setSel(path)} style={({ pressed }) => [st.row, { paddingLeft: 12 + depth * 22 }, pressed && { backgroundColor: C.soft }]} accessibilityRole="radio" accessibilityState={{ checked: sel === path }}>
      {path ? <Folder size={19} color={C.primaryT} strokeWidth={1.8} /> : <Inbox size={19} color={C.primaryT} strokeWidth={1.8} />}
      <Text style={[st.rowT, sel === path && { fontFamily: F.s }]}>{label}</Text>
      {sel === path && <Check size={18} color={C.primaryT} />}
    </Pressable>
  )
}
const st = themed(() => StyleSheet.create({
  title: { fontFamily: F.s, fontSize: 20, color: C.ink },
  list: { borderRadius: 14, backgroundColor: C.page, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, paddingRight: 14 },
  rowT: { flex: 1, fontFamily: F.r, fontSize: 16, color: C.ink },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44 }, newT: { fontFamily: F.m, fontSize: 15, color: C.primaryT },
  newRow: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, height: 46, borderRadius: 12, borderWidth: 1.5, borderColor: C.line2, paddingHorizontal: 12, fontFamily: F.r, fontSize: 16, color: C.ink },
  add: { height: 46, paddingHorizontal: 16, borderRadius: 12, backgroundColor: C.primary, justifyContent: 'center' }, addT: { fontFamily: F.s, fontSize: 15, color: '#fff' },
  main: { height: 52, borderRadius: 14, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }, mainT: { fontFamily: F.s, fontSize: 16, color: '#fff' },
}))
