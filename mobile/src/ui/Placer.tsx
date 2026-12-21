// Point at the page: tap to put text, a note or a checkbox there; drag to draw a box, a highlight or a field;
// draw with your finger for the pen. Gives the tool its "marks": places as fractions of the page (see engine/markup.ts).
import { useEffect, useRef, useState } from 'react'
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type GestureResponderEvent } from 'react-native'
import Svg, { Polyline } from 'react-native-svg'
import * as Haptics from 'expo-haptics'
import { ChevronLeft, ChevronRight, Undo2, X } from 'lucide-react-native'
import { previewFile } from '../lib/engine'
import { toBase64 } from '../lib/pixels'
import { C, F, themed } from './theme'

type Kind = 'text' | 'image' | 'box' | 'highlight' | 'underline' | 'strike' | 'note' | 'ink' | 'field-text' | 'field-check' | 'field-date'
type Mark = { t: Kind; page: number; x: number; y: number; w?: number; h?: number; text?: string; size?: number; color?: string; file?: number; points?: [number, number][] }
const LABEL: Record<Kind, string> = { text: 'Text', image: 'Picture', box: 'White box', highlight: 'Highlight', underline: 'Underline', strike: 'Cross out', note: 'Note', ink: 'Pen', 'field-text': 'Text field', 'field-date': 'Date field', 'field-check': 'Checkbox' }
const DRAG: Kind[] = ['box', 'highlight', 'underline', 'strike', 'field-text', 'field-date', 'image']
const COLOR: Partial<Record<Kind, string>> = { highlight: '#ffdb33', underline: '#d9381e', strike: '#d9381e', ink: '#2f5fb3' }
const INK = ['#111111', '#d9381e', '#2f5fb3', '#1f7a4d']

export function Placer({ pdf, kinds, pictures, value, onChange }: { pdf: { name: string; type: string; bytes: () => Promise<Uint8Array> }; kinds: string[]; pictures: string[]; value: string; onChange: (v: string) => void }) {
  const ks = kinds as Kind[]
  const [pages, setPages] = useState<string[]>([]), [count, setCount] = useState(0), [at, setAt] = useState(0), [wh, setWh] = useState({ w: 1, h: 1 })
  const [mode, setMode] = useState<Kind>(ks[0]), [text, setText] = useState(''), [color, setColor] = useState(INK[0]), [pic, setPic] = useState(1)
  const [live, setLive] = useState<Mark | null>(null), start = useRef<{ x: number; y: number } | null>(null)
  const marks: Mark[] = (() => { try { return JSON.parse(value || '[]') } catch { return [] } })()
  const put = (ms: Mark[]) => onChange(JSON.stringify(ms))
  useEffect(() => {
    let on = true
    pdf.bytes().then((b) => previewFile({ name: pdf.name, type: pdf.type, bytes: b }, 40)).then((pv) => { if (on) { setPages(pv.pages.map((p) => `data:image/jpeg;base64,${toBase64(p)}`)); setCount(pv.count) } })
    return () => { on = false }
  }, [pdf])
  const [aspect, setAspect] = useState(0.707)
  useEffect(() => { if (pages[at]) Image.getSize(pages[at], (w, h) => h && setAspect(w / h), () => {}) }, [pages, at])
  const page = at + 1, needsText = mode === 'text' || mode === 'note', k = wh.w / 595
  const fr = (e: GestureResponderEvent) => ({ x: Math.min(1, Math.max(0, e.nativeEvent.locationX / wh.w)), y: Math.min(1, Math.max(0, e.nativeEvent.locationY / wh.h)) })
  const rect = (a: { x: number; y: number }, b: { x: number; y: number }): Mark => ({ t: mode, page, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y), color: COLOR[mode], ...(mode === 'image' ? { file: pic } : {}) })
  const grant = (e: GestureResponderEvent) => { const p = fr(e); start.current = p; if (mode === 'ink') setLive({ t: 'ink', page, x: 0, y: 0, points: [[p.x, p.y]], color: COLOR.ink, size: 2 }) }
  const move = (e: GestureResponderEvent) => { const s = start.current; if (!s) return; const p = fr(e); if (mode === 'ink') setLive((m) => (m ? { ...m, points: [...m.points!, [p.x, p.y]] } : m)); else if (DRAG.includes(mode)) setLive(rect(s, p)) }
  const release = (e: GestureResponderEvent) => {
    const s = start.current; start.current = null; if (!s) return
    const p = fr(e), moved = Math.hypot(p.x - s.x, p.y - s.y) > 0.015
    let m: Mark | null = null
    if (mode === 'ink') m = live && live.points!.length > 1 ? live : null
    else if (moved && DRAG.includes(mode)) m = rect(s, p)
    else if (needsText) m = text.trim() ? { t: mode, page, x: s.x, y: s.y, text: text.trim(), size: 14, color: mode === 'text' ? color : undefined } : null
    else if (mode === 'field-check') m = { t: mode, page, x: s.x, y: s.y }
    else if (mode === 'image') m = { t: 'image', page, x: s.x, y: s.y, w: 0.3, file: pic }
    else m = rect({ x: s.x - 0.12, y: s.y - 0.015 }, { x: s.x + 0.12, y: s.y + 0.015 })
    setLive(null); if (m) { put([...marks, m]); Haptics.selectionAsync().catch(() => {}) }
  }
  const here = [...marks, ...(live ? [live] : [])].filter((m) => m.page === page)

  return (
    <View style={st.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.tools}>
        {ks.map((x) => <Pressable key={x} onPress={() => setMode(x)} style={[st.chip, mode === x && st.chipOn]} accessibilityRole="button" accessibilityState={{ selected: mode === x }}><Text style={[st.chipT, mode === x && { color: '#fff' }]}>{LABEL[x]}</Text></Pressable>)}
      </ScrollView>
      {needsText && <View style={st.row}>
        <TextInput value={text} onChangeText={setText} placeholder={mode === 'note' ? 'Write the note, then tap the page' : 'Type the text, then tap the page'} placeholderTextColor={C.ink3} style={st.input} />
        {mode === 'text' && INK.map((c) => <Pressable key={c} onPress={() => setColor(c)} style={[st.dot, { backgroundColor: c }, color === c && st.dotOn]} accessibilityLabel={`Colour ${c}`} />)}
      </View>}
      {mode === 'image' && (pictures.length > 1 ? <ScrollView horizontal contentContainerStyle={st.tools}>{pictures.map((n, i) => <Pressable key={n + i} onPress={() => setPic(i + 1)} style={[st.chip, pic === i + 1 && st.chipOn]}><Text style={[st.chipT, pic === i + 1 && { color: '#fff' }]} numberOfLines={1}>{n}</Text></Pressable>)}</ScrollView>
        : !pictures.length && <Text style={st.hint}>Add a JPG or PNG after the PDF to place it.</Text>)}
      <Text style={st.hint}>{needsText ? 'Tap where it should go.' : mode === 'ink' ? 'Draw on the page with your finger.' : mode === 'field-check' ? 'Tap where each checkbox goes.' : mode === 'image' ? 'Tap, or drag the size you want.' : 'Drag over the area.'}</Text>
      <View style={[st.sheet, !pages[at] && st.wait]} onLayout={(e) => setWh({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
        onStartShouldSetResponder={() => !!pages[at]} onMoveShouldSetResponder={() => !!pages[at]} onResponderTerminationRequest={() => false}
        onResponderGrant={grant} onResponderMove={move} onResponderRelease={release}>
        {pages[at] ? <>
          <Image source={{ uri: pages[at] }} style={[st.img, { aspectRatio: aspect }]} resizeMode="contain" pointerEvents="none" />
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {here.map((m, i) => <MarkView key={i} m={m} k={k} wh={wh} />)}
          </View>
        </> : <Text style={st.hint}>Getting the pages ready…</Text>}
      </View>
      <View style={st.nav}>
        <Pressable onPress={() => setAt(at - 1)} disabled={at === 0} style={[st.navB, at === 0 && { opacity: 0.35 }]} accessibilityLabel="Previous page"><ChevronLeft size={18} color={C.ink} /></Pressable>
        <Text style={st.navT}>Page {page} of {count || '…'}</Text>
        <Pressable onPress={() => setAt(at + 1)} disabled={at >= pages.length - 1} style={[st.navB, at >= pages.length - 1 && { opacity: 0.35 }]} accessibilityLabel="Next page"><ChevronRight size={18} color={C.ink} /></Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => put(marks.slice(0, -1))} disabled={!marks.length} style={[st.navB, st.undo, !marks.length && { opacity: 0.35 }]}><Undo2 size={16} color={C.ink} /><Text style={st.navT}>Undo</Text></Pressable>
      </View>
      {marks.length > 0 && <View style={st.list}>{marks.map((m, i) => (
        <View key={i} style={st.item}><Text style={st.itemT} numberOfLines={1}>{LABEL[m.t]}{m.text ? `: ${m.text}` : ''} · page {m.page}</Text>
          <Pressable onPress={() => put(marks.filter((_, j) => j !== i))} hitSlop={10} accessibilityLabel={`Remove ${LABEL[m.t]}`}><X size={16} color={C.ink2} /></Pressable></View>))}</View>}
    </View>
  )
}

function MarkView({ m, k, wh }: { m: Mark; k: number; wh: { w: number; h: number } }) {
  const pos = { left: m.x * wh.w, top: m.y * wh.h }
  if (m.t === 'ink') return <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${wh.w} ${wh.h}`}><Polyline points={m.points!.map(([x, y]) => `${x * wh.w},${y * wh.h}`).join(' ')} fill="none" stroke={m.color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" /></Svg>
  if (m.t === 'text') return <Text style={[st.abs, pos, { fontSize: (m.size ?? 14) * k, color: m.color, fontFamily: undefined }]}>{m.text}</Text>
  if (m.t === 'note') return <View style={[st.abs, pos, st.note]}><Text style={{ fontSize: 12 }}>✎</Text></View>
  if (m.t === 'field-check') return <View style={[st.abs, pos, st.check, { width: 18 * k, height: 18 * k }]} />
  const size = { width: (m.w ?? 0.3) * wh.w, height: m.h != null ? m.h * wh.h : (m.w ?? 0.3) * wh.w * 0.7 }
  const look = m.t === 'box' ? st.box : m.t === 'highlight' ? st.hl : m.t === 'underline' ? st.ul : m.t === 'strike' ? st.box0 : m.t === 'image' ? st.pic : st.field
  return <View style={[st.abs, pos, size, look]}>{m.t === 'strike' && <View style={st.strike} />}{m.t === 'image' && <Text style={st.hint}>Picture</Text>}</View>
}

const st = themed(() => StyleSheet.create({
  wrap: { gap: 10 },
  tools: { gap: 6, paddingVertical: 2 },
  chip: { paddingHorizontal: 14, minHeight: 38, borderRadius: 999, borderWidth: 1.5, borderColor: C.line2, backgroundColor: C.card, justifyContent: 'center', maxWidth: 200 },
  chipOn: { backgroundColor: C.fill, borderColor: C.fill }, chipT: { fontFamily: F.s, fontSize: 14, color: C.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, height: 44, borderRadius: 12, borderWidth: 1.5, borderColor: C.line2, backgroundColor: C.card, paddingHorizontal: 12, fontFamily: F.r, fontSize: 16, color: C.ink },
  dot: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: '#fff' }, dotOn: { borderColor: C.ink },
  hint: { fontFamily: F.r, fontSize: 13, color: C.ink3 },
  sheet: { width: '100%', backgroundColor: '#fff', borderRadius: 4, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  img: { width: '100%' }, wait: { height: 300, alignItems: 'center', justifyContent: 'center' },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  navB: { minWidth: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: C.tint },
  undo: { flexDirection: 'row', gap: 6, paddingHorizontal: 12 }, navT: { fontFamily: F.m, fontSize: 14, color: C.ink },
  list: { gap: 4 }, item: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, backgroundColor: C.card },
  itemT: { flex: 1, fontFamily: F.r, fontSize: 14, color: C.ink },
  abs: { position: 'absolute' },
  note: { width: 22, height: 22, borderRadius: 4, backgroundColor: '#ffd23f', alignItems: 'center', justifyContent: 'center' },
  check: { borderWidth: 1.5, borderColor: '#444', backgroundColor: 'rgba(47,95,179,0.12)' },
  box: { backgroundColor: '#fff', borderWidth: 1, borderStyle: 'dashed', borderColor: '#8a8a8a' }, box0: { justifyContent: 'center' },
  hl: { backgroundColor: 'rgba(255,219,51,0.5)' }, ul: { borderBottomWidth: 2, borderColor: '#d9381e' },
  strike: { height: 2, backgroundColor: '#d9381e' },
  field: { backgroundColor: 'rgba(47,95,179,0.12)', borderWidth: 1, borderColor: 'rgba(47,95,179,0.6)' },
  pic: { backgroundColor: 'rgba(0,0,0,0.06)', borderWidth: 1, borderStyle: 'dashed', borderColor: '#555', alignItems: 'center', justifyContent: 'center' },
}))
