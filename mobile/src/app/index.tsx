// Home: one big way to scan, three quick starts, the tools people use most, your folders, then everything you saved.
import { useEffect, useMemo, useState } from 'react'
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { notify } from '../lib/ask'
import { router } from 'expo-router'
import * as DocumentPicker from 'expo-document-picker'
import * as Haptics from 'expo-haptics'
import { BookOpen, Camera, ChevronRight, CreditCard, FileUp, Folder, FolderPlus, Info, LayoutGrid, Search, X } from 'lucide-react-native'
import Animated, { FadeIn, LinearTransition, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { KINDS, TOOLS, suggest, type Pick, type Probe } from '../data'
import { probe } from '../lib/probe'
import { setPicked, usePicked, type Picked } from '../lib/store'
import { addFolder, childFolders, folderName, loadRecents, useLibrary } from '../lib/recents'
import { CONVERTS, photosToPdf } from '../lib/convert'
import { SoonSheet } from '../ui/Soon'
import { engineWorks } from '../lib/engine'
import { Logo } from '../ui/Logo'
import { C, F, shadow, themed } from '../ui/theme'
import { ThemeSwitch } from '../ui/ThemeSwitch'
import { EASE_OUT, T } from '../ui/motion'
import { Thumb, describe } from '../ui/FilePreview'

const size = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`)
const when = (t: number) => { const d = (Date.now() - t) / 60000; return d < 1 ? 'Just now' : d < 60 ? `${Math.round(d)} min ago` : d < 1440 ? `${Math.round(d / 60)} h ago` : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) }
const buzz = () => Haptics.selectionAsync().catch(() => {})
// ranked from published data: Smallpdf usage (compress 34%, sign 19%, PDF to Word 16%) and search demand,
// where "jpg to pdf" is one of the biggest PDF searches; HEIC is the iPhone's own photo format
const POPULAR = ['compress', 'img-pdf', 'sign', 'pdf-word', 'merge', 'heic-pdf'] as const
const PICK_SIGN: string[] = ['application/pdf']
const PICK_TYPE: Record<string, string[]> = { 'img-pdf': ['image/jpeg', 'image/png'], 'heic-pdf': ['image/heic', 'image/heif'], compress: ['application/pdf'], 'pdf-word': ['application/pdf'], merge: ['application/pdf'], sign: PICK_SIGN, 'word-pdf': ['application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'] }

function Press({ onPress, style, children, label, fill }: { onPress: () => void; style?: object; children: React.ReactNode; label: string; fill?: boolean }) {
  const reduce = useReducedMotion(); const s = useSharedValue(1)
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }))
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={fill ? { flex: 1 } : undefined}
      onPressIn={() => { if (!reduce) s.set(withTiming(0.97, { duration: T.press, easing: EASE_OUT })) }}
      onPressOut={() => s.set(withTiming(1, { duration: T.fast, easing: EASE_OUT }))}>
      <Animated.View style={[style, a, fill && { flex: 1 }]}>{children}</Animated.View>
    </Pressable>
  )
}
const Tag = ({ kind }: { kind: string | null }) => { const k = kind ? KINDS[kind as keyof typeof KINDS] : null
  return <View style={[st.tag, { backgroundColor: k?.color ?? C.ink3 }]}><Text style={st.tagT}>{k?.tag ?? 'FILE'}</Text></View> }

export default function Home() {
  const picked = usePicked(), { docs, folders } = useLibrary()
  const [probes, setProbes] = useState<Probe[]>([])
  const [q, setQ] = useState('')
  const [newFolder, setNewFolder] = useState<string | null>(null)
  const [busy, setBusy] = useState('')
  const [soon, setSoon] = useState<string | null>(null)
  useEffect(() => { loadRecents() }, [])
  useEffect(() => { let live = true; (async () => { const r = await Promise.all(picked.map((p) => probe(p.uri, p.name, p.size))); if (live) setProbes(r) })(); return () => { live = false } }, [picked])
  const picks: Pick[] = useMemo(() => {
    if (!probes.length) return []
    const want = picked[0]?.tool, all = suggest(probes, {}), i = want ? all.findIndex((p) => p.tool.id === want) : -1
    if (i > 0) { const [p] = all.splice(i, 1); all.unshift({ ...p, why: 'The tool you picked' }) }
    return all.slice(0, 5)
  }, [probes, picked])
  const choose = async (tool: string | null = null) => {
    if (tool && !CONVERTS.has(tool)) { if (engineWorks(tool)) router.push({ pathname: '/tool/[id]', params: { id: tool } }); else setSoon(tool); return } // say so now, not after a file picker
    const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true, type: (tool && PICK_TYPE[tool]) || '*/*' })
    if (r.canceled) return
    buzz(); const list = r.assets.map((a, i): Picked => ({ name: a.name, size: a.size ?? 0, mime: a.mimeType ?? '', uri: a.uri, from: 'file', tool: i === 0 && tool ? tool : undefined }))
    if (tool && CONVERTS.has(tool)) run(tool, list); else setPicked(list) // a photo-to-PDF pick runs straight away
  }
  const tops = childFolders(folders, ''), inside = (f: string) => docs.filter((d) => d.folder === f || d.folder?.startsWith(f + '/')).length
  const loose = docs.filter((d) => !d.folder)
  const shown = q.trim() ? docs.filter((d) => d.name.toLowerCase().includes(q.trim().toLowerCase())) : loose
  const run = async (id: string, list: Picked[] = picked) => { // photo to PDF runs here on the phone; the rest are shown as suggestions for now
    if (!CONVERTS.has(id)) { if (engineWorks(id) && list[0]) router.push({ pathname: '/tool/[id]', params: { id, uri: list[0].uri, name: list[0].name } }); else setSoon(id); return }
    const photos = list.filter((p) => /^image\//.test(p.mime) || /\.(jpe?g|png|heic|heif)$/i.test(p.name))
    if (!photos.length) return
    try {
      setBusy(photos.length > 1 ? `Making a ${photos.length}-page PDF…` : 'Making the PDF…')
      const doc = await photosToPdf(photos.map((p) => p.uri), photos.length > 1 ? `Photos ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : photos[0].name.replace(/\.[^.]+$/, ''), (i) => setBusy(`Page ${i + 1} of ${photos.length}…`))
      setPicked([]); router.push({ pathname: '/doc/[id]', params: { id: doc.id, fresh: '1' } })
    } catch { notify('Could not make the PDF', 'One of the photos could not be read.') } finally { setBusy('') }
  }
  const make = () => { if (newFolder?.trim()) { addFolder('', newFolder); buzz() } setNewFolder(null) }
  const f = probes[0]
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.page }} edges={['top']}>
      <ScrollView contentContainerStyle={st.wrap} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={st.head}>
          <Logo size={28} /><Text style={st.brand}>StackIt</Text>
          <ThemeSwitch />
          <Pressable onPress={() => router.push('/about')} style={st.headBtn} accessibilityLabel="About, privacy and terms" hitSlop={6}><Info size={20} color={C.ink} /></Pressable>
          <Pressable onPress={() => router.push('/tools')} style={st.headBtn} accessibilityLabel={`All ${TOOLS.length} tools`} hitSlop={6}><LayoutGrid size={20} color={C.ink} /></Pressable>
        </View>

        {!!picked.length && ( // a file you brought in: the tools that fit it come first
          <Animated.View entering={FadeIn.duration(T.ui).easing(EASE_OUT)} layout={LinearTransition.duration(T.ui)} style={[st.card, shadow, { shadowOpacity: 0.08 }]}>
            <View style={st.fileRow}><Tag kind={f?.kind ?? null} />
              <View style={{ flex: 1 }}>
                <Text style={st.fileN} numberOfLines={1}>{picked[0].name}</Text>
                <Text style={st.fileM}>{[f?.kind && KINDS[f.kind].label, size(picked[0].size), f?.pages && `${f.pages} page${f.pages === 1 ? '' : 's'}`, picked.length > 1 && `+${picked.length - 1} more`].filter(Boolean).join(' · ')}</Text>
              </View>
              <Pressable onPress={() => setPicked([])} hitSlop={12} accessibilityLabel="Close this file" style={st.close}><X size={18} color={C.ink3} /></Pressable>
            </View>
            {picks.map((p, i) => (
              <Pressable key={p.tool.id} onPress={() => run(p.tool.id)} style={({ pressed }) => [st.pick, i === 0 && st.pickTop, pressed && { opacity: 0.7 }]}>
                <View style={{ flex: 1 }}><Text style={[st.pickN, i === 0 && { fontSize: 18 }]}>{p.tool.name}</Text><Text style={st.pickD} numberOfLines={1}>{i === 0 ? p.why : p.tool.desc}</Text></View>
                <ChevronRight size={18} color={i === 0 ? C.primary : C.ink3} />
              </Pressable>
            ))}
          </Animated.View>
        )}

        <Press label="Scan a document" onPress={() => { buzz(); router.push('/scan') }} style={st.scan}>
          <View style={st.scanIcon}><Camera size={26} color="#fff" /></View>
          <View style={{ flex: 1 }}><Text style={st.scanT}>Scan a document</Text><Text style={st.scanS}>Finds the edges and cleans up each page</Text></View>
          <ChevronRight size={22} color="rgba(255,255,255,0.8)" />
        </Press>
        <View style={st.three}>
          {([['ID card', 'Front and back on one page', CreditCard, () => router.push({ pathname: '/scan', params: { mode: 'id' } })],
             ['Book', 'Two pages at once, split', BookOpen, () => router.push({ pathname: '/scan', params: { mode: 'book' } })],
             ['Import', 'PDF, Office or photo', FileUp, () => choose()]] as const).map(([t, d, Icon, go]) => (
            <View key={t} style={{ flex: 1 }}><Press fill label={`${t}: ${d}`} onPress={() => { buzz(); go() }} style={st.quick}>
              <Icon size={22} color={C.primaryT} /><Text style={st.quickT}>{t}</Text><Text style={st.quickS}>{d}</Text>
            </Press></View>
          ))}
        </View>

        <View style={st.h2Row}><Text style={st.h2}>Popular tools</Text><Pressable onPress={() => router.push('/tools')} hitSlop={8}><Text style={st.link}>All {TOOLS.length}</Text></Pressable></View>
        <View style={st.list}>
          {POPULAR.map((id, i) => { const t = TOOLS.find((x) => x.id === id)!; const k = KINDS[t.from[0]]
            return (
              <Pressable key={id} onPress={() => choose(id)} style={({ pressed }) => [st.row, i > 0 && st.rowLine, pressed && { backgroundColor: C.soft }]} accessibilityRole="button" accessibilityLabel={`${t.name}. ${t.desc}`}>
                <View style={[st.tagS, { backgroundColor: k.color }]}><Text style={st.tagST}>{k.tag}</Text></View>
                <Text style={[st.rowT, { flex: 1 }]}>{t.name}</Text>
                <ChevronRight size={18} color={C.ink3} />
              </Pressable>
            ) })}
        </View>

        <View style={st.h2Row}><Text style={st.h2}>Folders</Text>
          <Pressable onPress={() => setNewFolder('')} hitSlop={8} style={st.newBtn} accessibilityRole="button" accessibilityLabel="New folder"><FolderPlus size={18} color={C.primaryT} /><Text style={st.link}>New</Text></Pressable></View>
        {tops.length ? (
          <View style={st.list}>
            {tops.map((fd, i) => (
              <Pressable key={fd} onPress={() => router.push({ pathname: '/folder', params: { path: fd } })} style={({ pressed }) => [st.row, i > 0 && st.rowLine, pressed && { backgroundColor: C.soft }]} accessibilityRole="button" accessibilityLabel={`${folderName(fd)} folder`}>
                <View style={st.folderIcon}><Folder size={22} color={C.primaryT} /></View>
                <Text style={[st.rowT, { flex: 1 }]}>{folderName(fd)}</Text><Text style={st.count}>{inside(fd) || ''}</Text>
                <ChevronRight size={18} color={C.ink3} />
              </Pressable>
            ))}
          </View>
        ) : (
          <Pressable onPress={() => setNewFolder('')} style={st.emptyFolder} accessibilityRole="button"><Text style={st.emptyFolderT}>Make a folder to keep scans together</Text></Pressable>
        )}

        <View style={st.h2Row}><Text style={st.h2}>Recents</Text>{docs.length > 4 && <Pressable onPress={() => router.push('/library')} hitSlop={8}><Text style={st.link}>See all</Text></Pressable>}</View>
        {docs.length > 3 && (
          <View style={st.find}><Search size={17} color={C.ink3} /><TextInput value={q} onChangeText={setQ} placeholder="Search your files" placeholderTextColor={C.ink3} style={st.findIn} clearButtonMode="while-editing" /></View>
        )}
        {shown.length || q.trim() ? (
          <View style={st.list}>
            {shown.slice(0, 8).map((d, i) => (
              <Pressable key={d.id} onPress={() => router.push({ pathname: '/doc/[id]', params: { id: d.id } })} style={({ pressed }) => [st.doc, i > 0 && st.rowLine, pressed && { backgroundColor: C.soft }]} accessibilityRole="button" accessibilityLabel={`${d.name}, ${d.pages} pages`}>
                <Thumb d={d} style={st.docImg} />
                <View style={{ flex: 1 }}><Text style={st.rowT} numberOfLines={1}>{d.name}</Text><Text style={st.rowS}>{d.folder ? `${folderName(d.folder)} · ` : ''}{describe(d)} · {when(d.at)}</Text></View>
                <ChevronRight size={18} color={C.ink3} />
              </Pressable>
            ))}
            {!shown.length && <Text style={st.none}>No file called “{q}”.</Text>}
          </View>
        ) : (
          <View style={st.empty}><Text style={st.emptyT}>{docs.length ? 'Everything is in folders' : 'Nothing saved yet'}</Text><Text style={st.emptyS}>Scans and tool results are kept here, on this phone only.</Text></View>
        )}
      </ScrollView>
      {!!busy && <View style={st.busy} pointerEvents="auto"><View style={st.busyCard}><Text style={st.busyT}>{busy}</Text></View></View>}
      <SoonSheet tool={soon} onClose={() => setSoon(null)} />
      <Modal transparent visible={newFolder !== null} animationType="fade" onRequestClose={() => setNewFolder(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.modalWrap}>
          <Pressable style={st.scrim} onPress={() => setNewFolder(null)} accessibilityLabel="Cancel" />
          <View style={st.dialog}>
            <Text style={st.dialogT}>New folder</Text>
            <TextInput value={newFolder ?? ''} onChangeText={setNewFolder} autoFocus style={st.field} placeholder="Folder name" placeholderTextColor={C.ink3} returnKeyType="done" onSubmitEditing={make} />
            <View style={st.acts}>
              <Pressable onPress={() => setNewFolder(null)} style={st.dBtn}><Text style={st.dBtnT}>Cancel</Text></Pressable>
              <Pressable onPress={make} style={[st.dBtn, { backgroundColor: C.primary }]}><Text style={[st.dBtnT, { color: '#fff' }]}>Create</Text></Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  )
}

const st = themed(() => StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 48, gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  brand: { fontFamily: F.b, fontSize: 21, color: C.ink, letterSpacing: -0.5, flex: 1 },
  headBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  scan: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: 22, backgroundColor: C.primary, ...shadow, shadowColor: '#06403a', shadowOpacity: 0.3 },
  scanIcon: { width: 52, height: 52, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  scanT: { fontFamily: F.b, fontSize: 20, color: '#fff', letterSpacing: -0.4 }, scanS: { fontFamily: F.r, fontSize: 13.5, color: 'rgba(255,255,255,0.78)', marginTop: 2 },
  three: { flexDirection: 'row', gap: 10 },
  quick: { backgroundColor: C.card, borderRadius: 18, padding: 14, gap: 4, minHeight: 118 },
  quickT: { fontFamily: F.s, fontSize: 15, color: C.ink, marginTop: 8 }, quickS: { fontFamily: F.r, fontSize: 12, lineHeight: 16, color: C.ink3 },
  h2Row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  h2: { fontFamily: F.b, fontSize: 19, color: C.ink, letterSpacing: -0.3 },
  link: { fontFamily: F.s, fontSize: 15, color: C.primaryT },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 36 },
  list: { backgroundColor: C.card, borderRadius: 18, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 58 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line2 },
  rowT: { fontFamily: F.s, fontSize: 15, color: C.ink }, rowS: { fontFamily: F.r, fontSize: 13, color: C.ink3, marginTop: 1 },
  tagS: { width: 30, height: 36, borderRadius: 5, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 4 }, tagST: { fontFamily: F.b, fontSize: 8, color: '#fff' },
  folderIcon: { width: 30, height: 36, alignItems: 'center', justifyContent: 'center' }, count: { fontFamily: F.r, fontSize: 15, color: C.ink3 },
  emptyFolder: { borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.line2, padding: 16, alignItems: 'center' },
  emptyFolderT: { fontFamily: F.m, fontSize: 14, color: C.primaryT },
  doc: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, paddingRight: 14 },
  docImg: { width: 46, height: 60, borderRadius: 6, backgroundColor: C.soft },
  find: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: C.card },
  findIn: { flex: 1, fontFamily: F.r, fontSize: 15, color: C.ink },
  none: { fontFamily: F.r, fontSize: 14, color: C.ink3, padding: 16, textAlign: 'center' },
  empty: { borderRadius: 18, backgroundColor: C.card, padding: 20, gap: 4 },
  emptyT: { fontFamily: F.s, fontSize: 16, color: C.ink }, emptyS: { fontFamily: F.r, fontSize: 14, lineHeight: 20, color: C.ink3 },
  card: { backgroundColor: C.card, borderRadius: 20, padding: 14, gap: 4 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line2, marginBottom: 4 },
  close: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: C.soft },
  tag: { width: 38, height: 46, borderRadius: 6, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 6 }, tagT: { fontFamily: F.b, fontSize: 10, color: '#fff' },
  fileN: { fontFamily: F.s, fontSize: 16, color: C.ink }, fileM: { fontFamily: F.r, fontSize: 13, color: C.ink3, marginTop: 2 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 10, borderRadius: 12 },
  pickTop: { backgroundColor: C.primaryL },
  pickN: { fontFamily: F.s, fontSize: 15, color: C.ink }, pickD: { fontFamily: F.r, fontSize: 13, color: C.ink2, marginTop: 1 },
  busy: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' },
  busyCard: { backgroundColor: C.card, borderRadius: 16, paddingHorizontal: 22, paddingVertical: 16 }, busyT: { fontFamily: F.m, fontSize: 15, color: C.ink },
  modalWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  scrim: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: C.scrim },
  dialog: { width: '100%', maxWidth: 360, backgroundColor: C.card, borderRadius: 20, padding: 18, gap: 14 },
  dialogT: { fontFamily: F.s, fontSize: 18, color: C.ink },
  field: { height: 48, borderRadius: 12, borderWidth: 1.5, borderColor: C.line2, paddingHorizontal: 12, fontFamily: F.r, fontSize: 16, color: C.ink },
  acts: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end' },
  dBtn: { height: 44, paddingHorizontal: 16, borderRadius: 12, justifyContent: 'center', backgroundColor: C.soft }, dBtnT: { fontFamily: F.s, fontSize: 15, color: C.ink },
}))
