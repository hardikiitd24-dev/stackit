// Edit a saved document: draw, highlight, add text, sign; turn, move or delete pages. Saving bakes the marks into the pages.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Image, KeyboardAvoidingView, LayoutChangeEvent, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { confirm, notify } from '../../lib/ask'
import { useLocalSearchParams } from 'expo-router'
import * as Haptics from 'expo-haptics'
import * as ImageManipulator from 'expo-image-manipulator'
import { File } from 'expo-file-system'
import { captureRef } from 'react-native-view-shot'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Svg, { G, Path, Text as SvgText } from 'react-native-svg'
import { ChevronLeft, ChevronRight, Hand, Highlighter, PenLine, RotateCw, Signature, Trash2, Type, Undo2 } from 'lucide-react-native'
import { getDoc, updateDoc, useDocs } from '../../lib/recents'
import { fromBase64 } from '../../lib/pixels'
import { pdfFromJpegs } from '../../scan/engine'
import { Sheet } from '../../ui/Sheet'
import { C, F, themed } from '../../ui/theme'
import { goBack } from '../../lib/nav'

type Tool = 'pen' | 'mark' | 'text' | 'move'
type Mark = { kind: 'line'; tool: 'pen' | 'mark'; color: string; w: number; d: string }
  | { kind: 'text'; x: number; y: number; size: number; color: string; text: string }
  | { kind: 'sign'; x: number; y: number; scale: number; d: string[] }
type PageState = { uri: string; w: number; h: number; marks: Mark[]; changed: boolean }
const INK = ['#10211e', '#1f4bd8', C.bad], HL = '#ffd84a'
const buzz = () => Haptics.selectionAsync().catch(() => {})
const sizeOf = (uri: string) => new Promise<{ w: number; h: number }>((ok, no) => Image.getSize(uri, (w, h) => ok({ w, h }), no))
const pathOf = (pts: number[][]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')

export default function Edit() {
  const { id } = useLocalSearchParams<{ id: string }>()
  useDocs(); const doc = getDoc(id)
  const [pages, setPages] = useState<PageState[] | null>(null)
  const [at, setAt] = useState(0)
  const [tool, setTool] = useState<Tool>('pen')
  const [ink, setInk] = useState(INK[0])
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [live, setLive] = useState<number[][] | null>(null)
  const [typing, setTyping] = useState<{ x: number; y: number } | null>(null)
  const [words, setWords] = useState('')
  const [signing, setSigning] = useState(false)
  const [busy, setBusy] = useState('')
  const [drag, setDrag] = useState<{ i: number; sx: number; sy: number } | null>(null)
  const pageRef = useRef<React.ComponentRef<typeof View>>(null)
  useEffect(() => { if (!doc) return; let ok = true
    Promise.all(doc.images.map(async (uri) => ({ uri, ...(await sizeOf(uri)), marks: [] as Mark[], changed: false }))).then((p) => { if (ok) setPages(p) })
    return () => { ok = false } }, [doc?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const p = pages?.[at]
  const fit = useMemo(() => { if (!p || !box.w) return null; const k = Math.min(box.w / p.w, box.h / p.h); return { k, w: p.w * k, h: p.h * k } }, [p, box])
  const setMarks = (f: (m: Mark[]) => Mark[]) => setPages((ps) => ps && ps.map((q, i) => (i === at ? { ...q, marks: f(q.marks), changed: true } : q)))
  const toImg = (x: number, y: number) => (fit ? [x / fit.k, y / fit.k] : [0, 0])
  const lineW = p ? Math.max(p.w, p.h) / (tool === 'mark' ? 45 : 260) : 4
  // finger on the page: draw, or drag a text or signature in Move
  const pan = Gesture.Pan().runOnJS(true).minDistance(1)
    .onBegin((e) => {
      if (!fit || !p) return
      if (tool === 'pen' || tool === 'mark') setLive([toImg(e.x, e.y)])
      if (tool === 'move') { const [x, y] = toImg(e.x, e.y)
        const i = p.marks.findLastIndex((m) => m.kind !== 'line' && Math.abs(m.x - x) < p.w * 0.2 && Math.abs(m.y - y) < p.h * 0.06)
        if (i >= 0) setDrag({ i, sx: (p.marks[i] as { x: number }).x, sy: (p.marks[i] as { y: number }).y }) }
    })
    .onUpdate((e) => {
      if (!fit) return
      if (live && (tool === 'pen' || tool === 'mark')) setLive((l) => (l ? [...l, toImg(e.x, e.y)] : l))
      if (drag) setMarks((ms) => ms.map((m, i) => (i === drag.i && m.kind !== 'line' ? { ...m, x: drag.sx + e.translationX / fit.k, y: drag.sy + e.translationY / fit.k } : m)))
    })
    .onEnd(() => {
      if (live && live.length > 1) { const pts = live; setMarks((ms) => [...ms, { kind: 'line', tool: tool === 'mark' ? 'mark' : 'pen', color: tool === 'mark' ? HL : ink, w: lineW, d: pathOf(pts) }]) }
      setLive(null); setDrag(null)
    })
  const tap = Gesture.Tap().runOnJS(true).onEnd((e) => { if (tool === 'text' && fit) { const [x, y] = toImg(e.x, e.y); setWords(''); setTyping({ x, y }) } })
  const gestures = Gesture.Exclusive(pan, tap)
  if (!doc) return <SafeAreaView style={st.root}><Text style={st.empty}>This document is no longer on this phone.</Text></SafeAreaView>
  const turn = async () => { if (!p) return
    const r = await (await ImageManipulator.ImageManipulator.manipulate(p.uri).rotate(90).renderAsync()).saveAsync({ format: ImageManipulator.SaveFormat.JPEG, compress: 0.92 })
    setPages((ps) => ps && ps.map((q, i) => (i === at ? { uri: r.uri, w: r.width, h: r.height, marks: [], changed: true } : q))); buzz() }
  const move = (dir: -1 | 1) => { const j = at + dir; if (!pages || j < 0 || j >= pages.length) return
    setPages((ps) => { if (!ps) return ps; const c = [...ps]; [c[at], c[j]] = [c[j], c[at]]; return c.map((q, i) => (i === at || i === j ? { ...q, changed: true } : q)) }); setAt(j); buzz() }
  const del = () => { if (!pages || pages.length < 2) { notify('A document needs at least one page'); return }
    confirm('Delete this page?', '', 'Delete', () => { setPages((ps) => ps && ps.filter((_, i) => i !== at)); setAt((a) => Math.max(0, a - 1)) }) }
  const save = async () => {
    if (!pages) return
    setBusy('Saving your edits')
    try {
      const out: { jpg: Uint8Array; width: number; height: number }[] = []
      for (let i = 0; i < pages.length; i++) {
        const q = pages[i]
        if (q.marks.length) { // bake the marks in: render this page at its full size and keep that picture
          setAt(i); await new Promise((r) => setTimeout(r, 350))
          const b64 = await captureRef(pageRef as never, { format: 'jpg', quality: 0.92, width: q.w, height: q.h, result: 'base64' })
          out.push({ jpg: fromBase64(b64), width: q.w, height: q.h })
        } else out.push({ jpg: Platform.OS === 'web' ? new Uint8Array(await (await fetch(q.uri)).arrayBuffer()) : await new File(q.uri).bytes(), width: q.w, height: q.h })
      }
      const thumbBytes = out[0].jpg // the first page, as saved, is the thumbnail
      await updateDoc(doc.id, out.map((o) => o.jpg), doc.format === 'pdf' ? pdfFromJpegs(out) : undefined, thumbBytes)
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); goBack()
    } catch { notify('Could not save the edits', Platform.OS === 'web' ? 'Saving edits works in the app on your phone.' : 'Please try again.') }
    setBusy('')
  }
  const dirty = !!pages?.some((q) => q.changed) || (pages?.length ?? 0) !== doc.images.length
  const back = () => (dirty ? confirm('Discard your edits?', '', 'Discard', goBack, true, 'Keep editing') : goBack())
  return (
    <SafeAreaView style={st.root} edges={['top', 'bottom']}>
      <View style={st.bar}>
        <Pressable onPress={back} style={st.icon} accessibilityLabel="Back" hitSlop={6}><ChevronLeft size={24} color={C.ink} /></Pressable>
        <Text style={st.title}>Edit</Text>
        <Pressable onPress={save} disabled={!dirty} style={st.saveBtn} accessibilityRole="button"><Text style={[st.saveT, !dirty && { opacity: 0.4 }]}>Save</Text></Pressable>
      </View>
      <View style={st.stage} onLayout={(e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {p && fit && (
          <GestureDetector gesture={gestures}>
            <View ref={pageRef} collapsable={false} style={{ width: fit.w, height: fit.h, backgroundColor: C.card }}>
              <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} resizeMode="stretch" />
              <Svg width={fit.w} height={fit.h} viewBox={`0 0 ${p.w} ${p.h}`} style={StyleSheet.absoluteFill}>
                {p.marks.map((m, i) => m.kind === 'line' ? <Path key={i} d={m.d} stroke={m.color} strokeWidth={m.w} strokeOpacity={m.tool === 'mark' ? 0.4 : 1} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  : m.kind === 'text' ? <SvgText key={i} x={m.x} y={m.y} fontSize={m.size} fill={m.color} fontWeight="600">{m.text}</SvgText>
                  : <G key={i} transform={`translate(${m.x} ${m.y}) scale(${m.scale})`}>{m.d.map((d, j) => <Path key={j} d={d} stroke="#1f2d6b" strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}</G>)}
                {live && <Path d={pathOf(live)} stroke={tool === 'mark' ? HL : ink} strokeWidth={lineW} strokeOpacity={tool === 'mark' ? 0.4 : 1} fill="none" strokeLinecap="round" strokeLinejoin="round" />}
              </Svg>
            </View>
          </GestureDetector>
        )}
        {!pages && <ActivityIndicator color={C.primaryT} />}
      </View>
      {pages && pages.length > 1 && (
        <View style={st.pager}>
          <Pressable onPress={() => setAt((a) => Math.max(0, a - 1))} disabled={at === 0} style={st.pgBtn} accessibilityLabel="Previous page"><ChevronLeft size={20} color={at === 0 ? C.line2 : C.ink} /></Pressable>
          <Text style={st.pgT}>Page {at + 1} of {pages.length}</Text>
          <Pressable onPress={() => setAt((a) => Math.min(pages.length - 1, a + 1))} disabled={at === pages.length - 1} style={st.pgBtn} accessibilityLabel="Next page"><ChevronRight size={20} color={at === pages.length - 1 ? C.line2 : C.ink} /></Pressable>
        </View>
      )}
      {(tool === 'pen' || tool === 'text') && (
        <View style={st.inks}>{INK.map((c) => <Pressable key={c} onPress={() => { setInk(c); buzz() }} accessibilityLabel="Ink colour" style={[st.ink, { backgroundColor: c }, ink === c && st.inkOn]} />)}</View>
      )}
      <View style={st.tools}>
        {([['pen', 'Pen', PenLine], ['mark', 'Highlight', Highlighter], ['text', 'Text', Type], ['move', 'Move', Hand]] as const).map(([k, l, I]) => (
          <Pressable key={k} onPress={() => { setTool(k); buzz() }} style={[st.tool, tool === k && st.toolOn]} accessibilityRole="radio" accessibilityState={{ checked: tool === k }}>
            <I size={20} color={tool === k ? C.primary : C.ink2} /><Text style={[st.toolT, tool === k && { color: C.primaryT }]}>{l}</Text></Pressable>
        ))}
        <Pressable onPress={() => setSigning(true)} style={st.tool} accessibilityRole="button"><Signature size={20} color={C.ink2} /><Text style={st.toolT}>Sign</Text></Pressable>
        <Pressable onPress={() => { setMarks((ms) => ms.slice(0, -1)); buzz() }} disabled={!p?.marks.length} style={[st.tool, !p?.marks.length && { opacity: 0.35 }]} accessibilityRole="button"><Undo2 size={20} color={C.ink2} /><Text style={st.toolT}>Undo</Text></Pressable>
      </View>
      <View style={st.pageActs}>
        <Pressable onPress={turn} style={st.pa}><RotateCw size={17} color={C.ink2} /><Text style={st.paT}>Turn page</Text></Pressable>
        {pages && pages.length > 1 && <Pressable onPress={() => move(-1)} disabled={at === 0} style={[st.pa, at === 0 && { opacity: 0.35 }]}><ChevronLeft size={17} color={C.ink2} /><Text style={st.paT}>Earlier</Text></Pressable>}
        {pages && pages.length > 1 && <Pressable onPress={() => move(1)} disabled={at === pages.length - 1} style={[st.pa, at === pages.length - 1 && { opacity: 0.35 }]}><Text style={st.paT}>Later</Text><ChevronRight size={17} color={C.ink2} /></Pressable>}
        <Pressable onPress={del} style={st.pa}><Trash2 size={17} color={C.bad} /><Text style={[st.paT, { color: C.bad }]}>Delete page</Text></Pressable>
      </View>
      <Modal transparent visible={!!typing} animationType="fade" onRequestClose={() => setTyping(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.modalWrap}>
          <Pressable style={st.scrim} onPress={() => setTyping(null)} accessibilityLabel="Cancel" />
          <View style={st.dialog}>
            <Text style={st.dialogT}>Add text</Text>
            <TextInput value={words} onChangeText={setWords} autoFocus style={st.field} placeholder="Type here" placeholderTextColor={C.ink3} returnKeyType="done"
              onSubmitEditing={() => { if (typing && words.trim() && p) setMarks((ms) => [...ms, { kind: 'text', x: typing.x, y: typing.y, size: p.w / 28, color: ink, text: words.trim() }]); setTyping(null) }} />
            <View style={st.dialogActs}>
              <Pressable onPress={() => setTyping(null)} style={st.dBtn}><Text style={st.dBtnT}>Cancel</Text></Pressable>
              <Pressable onPress={() => { if (typing && words.trim() && p) setMarks((ms) => [...ms, { kind: 'text', x: typing.x, y: typing.y, size: p.w / 28, color: ink, text: words.trim() }]); setTyping(null) }} style={[st.dBtn, { backgroundColor: C.primary }]}><Text style={[st.dBtnT, { color: '#fff' }]}>Add</Text></Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <SignPad open={signing} onClose={() => setSigning(false)} onDone={(d) => { if (p) setMarks((ms) => [...ms, { kind: 'sign', x: p.w * 0.32, y: p.h * 0.7, scale: (p.w * 0.36) / 320, d }]); setSigning(false); setTool('move') }} />
      {!!busy && <View style={st.busy}><ActivityIndicator color="#fff" /><Text style={st.busyT}>{busy}…</Text></View>}
    </SafeAreaView>
  )
}

function SignPad({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (d: string[]) => void }) {
  const [strokes, setStrokes] = useState<number[][][]>([])
  const [live, setLive] = useState<number[][] | null>(null)
  const g = Gesture.Pan().runOnJS(true).minDistance(0)
    .onBegin((e) => setLive([[e.x, e.y]])).onUpdate((e) => setLive((l) => (l ? [...l, [e.x, e.y]] : l)))
    .onEnd(() => { if (live && live.length > 1) setStrokes((s) => [...s, live]); setLive(null) })
  return (
    <Sheet open={open} onClose={onClose}>
      <Text style={st.dialogT}>Draw your signature</Text>
      <GestureDetector gesture={g}>
        <View style={st.pad} collapsable={false}>
          <Svg width={320} height={160}>
            {[...strokes, ...(live ? [live] : [])].map((s, i) => <Path key={i} d={pathOf(s)} stroke="#1f2d6b" strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
          </Svg>
          <View style={st.padLine} pointerEvents="none" />
        </View>
      </GestureDetector>
      <View style={st.dialogActs}>
        <Pressable onPress={() => setStrokes([])} style={st.dBtn}><Text style={st.dBtnT}>Clear</Text></Pressable>
        <Pressable onPress={() => { if (strokes.length) { onDone(strokes.map(pathOf)); setStrokes([]) } }} style={[st.dBtn, { backgroundColor: C.primary }, !strokes.length && { opacity: 0.4 }]}><Text style={[st.dBtnT, { color: '#fff' }]}>Place on page</Text></Pressable>
      </View>
    </Sheet>
  )
}

const st = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.page },
  empty: { fontFamily: F.m, fontSize: 16, color: C.ink2, textAlign: 'center', marginTop: 80 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, height: 52 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: F.s, fontSize: 17, color: C.ink },
  saveBtn: { height: 44, paddingHorizontal: 12, justifyContent: 'center' }, saveT: { fontFamily: F.s, fontSize: 17, color: C.primaryT },
  stage: { flex: 1, marginHorizontal: 16, marginVertical: 8, alignItems: 'center', justifyContent: 'center' },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  pgBtn: { width: 44, height: 36, alignItems: 'center', justifyContent: 'center' }, pgT: { fontFamily: F.m, fontSize: 14, color: C.ink2 },
  inks: { flexDirection: 'row', justifyContent: 'center', gap: 14, paddingTop: 8 },
  ink: { width: 26, height: 26, borderRadius: 13 }, inkOn: { borderWidth: 3, borderColor: '#fff', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  tools: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 8, paddingTop: 10 },
  tool: { alignItems: 'center', gap: 3, minWidth: 52, paddingVertical: 6, borderRadius: 12 }, toolOn: { backgroundColor: C.primaryL },
  toolT: { fontFamily: F.m, fontSize: 11.5, color: C.ink2 },
  pageActs: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 6, paddingTop: 8, paddingBottom: 6 },
  pa: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 36, paddingHorizontal: 10, borderRadius: 10, backgroundColor: C.card }, paT: { fontFamily: F.m, fontSize: 13, color: C.ink2 },
  modalWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  scrim: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: C.scrim },
  dialog: { width: '100%', maxWidth: 360, backgroundColor: C.card, borderRadius: 20, padding: 18, gap: 14 },
  dialogT: { fontFamily: F.s, fontSize: 18, color: C.ink },
  field: { height: 48, borderRadius: 12, borderWidth: 1.5, borderColor: C.line2, paddingHorizontal: 12, fontFamily: F.r, fontSize: 16, color: C.ink },
  dialogActs: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end' },
  dBtn: { height: 44, paddingHorizontal: 16, borderRadius: 12, justifyContent: 'center', backgroundColor: C.soft }, dBtnT: { fontFamily: F.s, fontSize: 15, color: C.ink },
  pad: { alignSelf: 'center', width: 320, height: 160, borderRadius: 14, backgroundColor: C.soft },
  padLine: { position: 'absolute', left: 24, right: 24, bottom: 36, height: 1, backgroundColor: C.line2 },
  busy: { position: 'absolute', alignSelf: 'center', top: '45%', flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 18, paddingVertical: 13, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.8)' },
  busyT: { fontFamily: F.m, fontSize: 15, color: '#fff' },
}))
