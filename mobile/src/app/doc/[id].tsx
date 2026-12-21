// A saved document or tool result: its pages (or a preview), a ··· menu (share, save to Files or Photos, rename, convert, delete), and the tools that fit it.
import { useEffect, useMemo, useState } from 'react'
import { FlatList, Image, KeyboardAvoidingView, Modal, ScrollView, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { confirm, notify } from '../../lib/ask'
import { router, useLocalSearchParams } from 'expo-router'
import * as Sharing from 'expo-sharing'
import * as Haptics from 'expo-haptics'
import { File } from 'expo-file-system'
import { Asset, requestPermissionsAsync } from 'expo-media-library'
import Animated, { FadeIn, FadeOut, FadeInDown } from 'react-native-reanimated'
import { X, Check, ChevronLeft, ChevronRight, FileText, FolderDown, FolderInput, Star, ImageDown, PenLine, Pencil, Share2, Trash2 } from 'lucide-react-native'
import { suggest } from '../../data'
import { pdfFromJpegs } from '../../scan/engine'
import { addDoc, fileOf, fillPages, getDoc, moveDoc, removeDoc, renameDoc, toggleFav, useDocs, type Doc } from '../../lib/recents'
import { FilePreview, describe } from '../../ui/FilePreview'
import type { Kind } from '../../data'
import { FolderPicker } from '../../ui/FolderPicker'
import { SoonSheet } from '../../ui/Soon'
import { engineWorks, runEngine } from '../../lib/engine'
import { MoreButton } from '../../ui/Menu'
import { C, F, themed } from '../../ui/theme'
import { EASE_OUT, T } from '../../ui/motion'
import { goBack } from '../../lib/nav'

const size = (b: number) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`)
const buzz = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
async function shareFile(f: { uri: string; name: string; mime: string; uti?: string }) {
  if (Platform.OS === 'web') { const a = document.createElement('a'); a.href = f.uri; a.download = f.name; a.click(); return }
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri, { mimeType: f.mime, UTI: f.uti, dialogTitle: f.name })
}
const KIND: Record<string, Kind> = { pdf: 'pdf', jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', gif: 'image', docx: 'word', doc: 'word', pptx: 'ppt', xlsx: 'excel', xls: 'excel', csv: 'csv', json: 'json', txt: 'text', md: 'text', html: 'html', epub: 'epub', zip: 'zip' }
const bytesOf = async (uri: string) => (Platform.OS === 'web' ? new Uint8Array(await (await fetch(uri)).arrayBuffer()) : await new File(uri).bytes())
const dims = (uri: string) => new Promise<{ width: number; height: number }>((ok, no) => Image.getSize(uri, (width, height) => ok({ width, height }), no))

export default function DocScreen() {
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>()
  useDocs() // re-render when the document changes (rename)
  const doc = getDoc(id)
  const { width } = useWindowDimensions()
  const [at, setAt] = useState(0)
  const [pagerH, setPagerH] = useState(0) // the pager's height, so each page can fill it
  const [toast, setToast] = useState(fresh ? 'Saved to Recents' : '')
  const [busy, setBusy] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [moving, setMoving] = useState(false)
  const [soon, setSoon] = useState<string | null>(null)
  const [full, setFull] = useState<string | null>(null) // a page shown full screen
  const [name, setName] = useState(doc?.name ?? '')
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2200); return () => clearTimeout(t) }, [toast])
  const tools = useMemo(() => (doc && KIND[doc.format] ? suggest([{ name: doc.name, size: doc.size, kind: KIND[doc.format], pages: doc.pages || undefined, scanned: !doc.tool }], {}).filter((p) => engineWorks(p.tool.id)).slice(0, 4) : []), [doc]) // only tools that work now
  // a PDF result keeps pictures of its first pages only: draw the rest in the background while the first ones are read
  const laterId = doc && doc.format === 'pdf' && doc.partial && doc.pdf ? doc.id : ''
  useEffect(() => {
    const d = laterId ? getDoc(laterId) : undefined
    if (!d?.pdf) return
    bytesOf(d.pdf).then((b) => runEngine('pdf-jpg', [{ name: d.name + '.pdf', type: 'application/pdf', bytes: b }], { format: 'jpg' }))
      .then((r) => fillPages(d.id, r.files.map((f) => f.bytes))).catch(() => {}) // kept even if this screen closes first
  }, [laterId])
  if (!doc) return <SafeAreaView style={st.root}><Text style={st.missing}>This document is no longer on this phone.</Text></SafeAreaView>
  const pagesDoc = doc.format === 'pdf' || doc.format === 'jpg' // its pages are pictures that can be saved, edited or converted
  /** A PDF result is saved with pictures of its first pages only; draw them all before page-by-page work. */
  const allPages = async (): Promise<Doc> => {
    if (!(doc.format === 'pdf' && doc.partial && doc.pdf)) return doc
    setBusy('Getting every page ready…')
    try { const r = await runEngine('pdf-jpg', [{ name: doc.name + '.pdf', type: 'application/pdf', bytes: await bytesOf(doc.pdf) }], { format: 'jpg' }); await fillPages(doc.id, r.files.map((f) => f.bytes)) }
    finally { setBusy('') }
    return getDoc(doc.id) ?? doc
  }
  const toPhotos = async () => { const doc = await allPages()
    if (Platform.OS === 'web') { doc.images.forEach((u, i) => { const a = document.createElement('a'); a.href = u; a.download = `${doc.name} ${i + 1}.jpg`; a.click() }); return }
    const p = await requestPermissionsAsync(true)
    if (!p.granted) { notify('Photos access is off', 'Turn on Photos for this app in Settings to save pages there.'); return }
    for (const u of doc.images) await Asset.create(u)
    buzz(); setToast(doc.images.length > 1 ? `${doc.images.length} pages saved to Photos` : 'Saved to Photos')
  }
  const share = () => shareFile(fileOf(doc, at))
  const convert = async () => { // the other format, as a new document next to this one
    const doc = await allPages()
    if (doc.format === 'jpg') {
      const pages = await Promise.all(doc.images.map(async (u) => ({ jpg: await bytesOf(u), ...(await dims(u)) })))
      const made = await addDoc({ name: doc.name, format: 'pdf', pdf: pdfFromJpegs(pages), images: pages.map((p) => p.jpg), thumb: await bytesOf(doc.thumb) })
      buzz(); router.replace({ pathname: '/doc/[id]', params: { id: made.id } })
    } else {
      const imgs = await Promise.all(doc.images.map(bytesOf))
      const made = await addDoc({ name: doc.name, format: 'jpg', images: imgs, thumb: await bytesOf(doc.thumb) })
      buzz(); router.replace({ pathname: '/doc/[id]', params: { id: made.id } })
    }
  }
  const del = () => confirm(`Delete “${doc.name}”?`, 'It is removed from this phone. This cannot be undone.', 'Delete', () => { removeDoc(doc.id); goBack() })
  const edit = async () => { await allPages(); router.push({ pathname: '/edit/[id]', params: { id: doc.id } }) }
  const items = [
    { label: 'Save to Files', icon: <FolderDown size={19} color={C.ink} />, onPress: share },
    ...(pagesDoc ? [{ label: doc.pages > 1 ? 'Save pages to Photos' : 'Save to Photos', icon: <ImageDown size={19} color={C.ink} />, onPress: toPhotos }] : []),
    { label: doc.fav ? 'Remove from favourites' : 'Add to favourites', icon: <Star size={19} color={C.ink} fill={doc.fav ? C.ink : 'none'} />, onPress: () => { toggleFav(doc.id); setToast(doc.fav ? 'Removed from favourites' : 'Added to favourites') } },
    { label: 'Move to folder', icon: <FolderInput size={19} color={C.ink} />, onPress: () => setMoving(true) },
    { label: 'Rename', icon: <Pencil size={18} color={C.ink} />, onPress: () => { setName(doc.name); setRenaming(true) } },
    ...(pagesDoc ? [{ label: doc.format === 'pdf' ? 'Save as JPG images' : 'Save as PDF', icon: <FileText size={19} color={C.ink} />, onPress: convert }] : []),
    { label: 'Delete', icon: <Trash2 size={19} color={C.bad} />, onPress: del, danger: true },
  ]
  const pageW = width - 48
  return (
    <SafeAreaView style={st.root} edges={['top', 'bottom']}>
      <View style={st.bar}>
        <Pressable onPress={() => goBack()} style={st.back} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}><ChevronLeft size={24} color={C.ink} /></Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={st.title} numberOfLines={1}>{doc.name}</Text>
          <Text style={st.meta} numberOfLines={1}>{doc.folder ? `${doc.folder.split('/').pop()} · ` : ''}{describe(doc)} · {size(doc.size)}</Text>
        </View>
        <MoreButton items={items} label="Share, save, rename or delete" />
      </View>
      <View style={{ flex: 1 }} onLayout={(e) => setPagerH(e.nativeEvent.layout.height)}>
        {pagerH > 0 && !doc.images.length && <View style={{ padding: 20 }}><FilePreview doc={doc} height={pagerH - 40} /></View>}
        {pagerH > 0 && doc.images.length > 0 && <FlatList data={doc.images} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyExtractor={(u) => u}
          onMomentumScrollEnd={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => (
            <View style={{ width, height: pagerH, paddingHorizontal: 24, paddingVertical: 12 }}>
              <Pressable onPress={() => setFull(item)} accessibilityRole="imagebutton" accessibilityLabel="Show this page full screen">
                <Image source={{ uri: item }} style={[{ width: pageW, height: pagerH - 24 }]} resizeMode="contain" /></Pressable>
            </View>
          )} />}
      </View>
      <Modal visible={!!full} animationType="fade" onRequestClose={() => setFull(null)} supportedOrientations={['portrait', 'landscape']}>
        <View style={st.full}>
          <ScrollView maximumZoomScale={5} minimumZoomScale={1} centerContent contentContainerStyle={st.fullIn} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}>
            {full && <Image source={{ uri: full }} style={{ width, height: width * 1.42 }} resizeMode="contain" accessibilityLabel="Page" />}
          </ScrollView>
          <Pressable onPress={() => setFull(null)} style={st.fullX} accessibilityRole="button" accessibilityLabel="Close" hitSlop={12}><X size={22} color="#fff" /></Pressable>
          <Text style={st.fullHint}>Pinch to zoom</Text>
        </View>
      </Modal>
      {doc.images.length > 1 && <View style={st.counter}><Text style={st.counterT}>{at + 1} of {doc.pages > doc.images.length ? `${doc.images.length} shown (${doc.pages} pages)` : doc.images.length}</Text></View>}
      <View style={st.actions}>
        <Pressable onPress={share} style={({ pressed }) => [st.main, pressed && { transform: [{ scale: 0.98 }] }]} accessibilityRole="button"><Share2 size={18} color="#fff" /><Text style={st.mainT}>Share</Text></Pressable>
        {pagesDoc && <Pressable onPress={edit} style={({ pressed }) => [st.sec, pressed && { transform: [{ scale: 0.98 }] }]} accessibilityRole="button">
          <PenLine size={18} color={C.primaryT} /><Text style={st.secT}>Edit</Text></Pressable>}
      </View>
      <Text style={st.h}>Tools for this file</Text>
      <View style={st.tools}>
        {tools.map((p, i) => (
          <Animated.View key={p.tool.id} entering={FadeInDown.delay(i * 40).duration(T.ui).easing(EASE_OUT)}>
            <Pressable onPress={() => { const f = fileOf(doc); if (engineWorks(p.tool.id) && f.uri) router.push({ pathname: '/tool/[id]', params: { id: p.tool.id, uri: f.uri, name: f.name } }); else setSoon(p.tool.id) }} style={({ pressed }) => [st.tool, i > 0 && st.toolLine, pressed && { backgroundColor: C.soft }]}>
              <View style={{ flex: 1 }}><Text style={st.toolT}>{p.tool.name}</Text>{i === 0 && <Text style={st.toolS}>{p.why}</Text>}</View>
              <ChevronRight size={18} color={C.ink3} />
            </Pressable>
          </Animated.View>
        ))}
      </View>
      {!!busy && <View style={st.busy}><Text style={st.busyT}>{busy}</Text></View>}
      {!!toast && <Animated.View entering={FadeIn.duration(T.fast)} exiting={FadeOut.duration(T.fast)} style={st.toast}><Check size={16} color={C.mint} /><Text style={st.toastT}>{toast}</Text></Animated.View>}
      <SoonSheet tool={soon} onClose={() => setSoon(null)} />
      <FolderPicker open={moving} value={doc.folder ?? ''} title="Move to…" onClose={() => setMoving(false)} onPick={(f) => { moveDoc(doc.id, f); setMoving(false); setToast(f ? `Moved to ${f.split('/').pop()}` : 'Moved to Documents') }} />
      <Modal transparent visible={renaming} animationType="fade" onRequestClose={() => setRenaming(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.modalWrap}>
          <Pressable style={st.scrim} onPress={() => setRenaming(false)} accessibilityLabel="Cancel renaming" />
          <View style={st.dialog}>
            <Text style={st.dialogT}>Rename</Text>
            <TextInput value={name} onChangeText={setName} autoFocus selectTextOnFocus style={st.field} returnKeyType="done" onSubmitEditing={() => { renameDoc(doc.id, name); setRenaming(false) }} />
            <View style={st.dialogActs}>
              <Pressable onPress={() => setRenaming(false)} style={st.dBtn}><Text style={st.dBtnT}>Cancel</Text></Pressable>
              <Pressable onPress={() => { renameDoc(doc.id, name); setRenaming(false) }} style={[st.dBtn, { backgroundColor: C.primary }]}><Text style={[st.dBtnT, { color: '#fff' }]}>Save</Text></Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  )
}
export type { Doc }
const st = themed(() => StyleSheet.create({
  full: { flex: 1, backgroundColor: '#0c1614' }, fullIn: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  fullX: { position: 'absolute', top: 54, right: 18, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  fullHint: { position: 'absolute', bottom: 40, alignSelf: 'center', color: 'rgba(255,255,255,0.6)', fontFamily: F.r, fontSize: 13 },
  root: { flex: 1, backgroundColor: C.page },
  missing: { fontFamily: F.m, fontSize: 16, color: C.ink2, textAlign: 'center', marginTop: 80 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 56 },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: F.s, fontSize: 16, color: C.ink, maxWidth: '90%' }, meta: { fontFamily: F.r, fontSize: 12, color: C.ink3, marginTop: 1 },
  pageImg: { },
  counter: { alignSelf: 'center', marginTop: -36, height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: 'rgba(16,33,30,0.7)', justifyContent: 'center' }, counterT: { fontFamily: F.m, fontSize: 12.5, color: '#fff' },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 12 },
  main: { flex: 1, height: 50, borderRadius: 14, backgroundColor: C.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  mainT: { fontFamily: F.s, fontSize: 16, color: '#fff' },
  sec: { flex: 1, height: 50, borderRadius: 14, backgroundColor: C.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secT: { fontFamily: F.s, fontSize: 16, color: C.primaryT },
  h: { fontFamily: F.r, fontSize: 13, color: C.ink3, marginHorizontal: 24, marginTop: 18, marginBottom: 6 },
  tools: { marginHorizontal: 20, borderRadius: 16, backgroundColor: C.card, overflow: 'hidden', marginBottom: 8 },
  tool: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, minHeight: 56 },
  toolLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line2 },
  toolT: { fontFamily: F.r, fontSize: 16, color: C.ink }, toolS: { fontFamily: F.r, fontSize: 13, color: C.ink3, marginTop: 1 },
  toast: { position: 'absolute', alignSelf: 'center', top: 64, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, height: 40, borderRadius: 99, backgroundColor: C.fill },
  toastT: { fontFamily: F.m, fontSize: 14, color: '#fff' },
  busy: { position: 'absolute', alignSelf: 'center', top: '45%', paddingHorizontal: 18, paddingVertical: 12, borderRadius: 14, backgroundColor: C.fill }, busyT: { fontFamily: F.m, fontSize: 14, color: '#fff' },
  modalWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  scrim: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: C.scrim },
  dialog: { width: '100%', maxWidth: 360, backgroundColor: C.card, borderRadius: 20, padding: 18, gap: 14 },
  dialogT: { fontFamily: F.b, fontSize: 18, color: C.ink },
  field: { height: 48, borderRadius: 12, borderWidth: 1.5, borderColor: C.line2, paddingHorizontal: 12, fontFamily: F.r, fontSize: 16, color: C.ink },
  dialogActs: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end' },
  dBtn: { height: 44, paddingHorizontal: 16, borderRadius: 12, justifyContent: 'center', backgroundColor: C.soft }, dBtnT: { fontFamily: F.s, fontSize: 15, color: C.ink },
}))
