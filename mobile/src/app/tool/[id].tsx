// Run one tool: choose files, set a few options, run it on this phone. Each result is shown as a preview and kept in Recents.
import { useEffect, useMemo, useState } from 'react'
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, useLocalSearchParams } from 'expo-router'
import * as DocumentPicker from 'expo-document-picker'
import * as Haptics from 'expo-haptics'
import { File as FsFile, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { Check, ChevronLeft, ChevronRight, FileText, Plus, Search, Share2, X } from 'lucide-react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { TOOLS } from '../../data'
import { engineTool, engineWorks, previewFile, runEngine, type Out } from '../../lib/engine'
import { addResult, type Doc } from '../../lib/recents'
import { FilePreview } from '../../ui/FilePreview'
import { Placer } from '../../ui/Placer'
import { notify } from '../../lib/ask'
import { C, F, themed } from '../../ui/theme'
import { T, EASE_OUT } from '../../ui/motion'
import { goBack } from '../../lib/nav'

type Picked = { name: string; uri: string; size: number; type: string }
const kb = (b: number) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`)
const extOf = (n: string) => (n.match(/\.([^.]+)$/)?.[1] ?? '').toLowerCase()
async function readBytes(uri: string) { return Platform.OS === 'web' ? new Uint8Array(await (await fetch(uri)).arrayBuffer()) : await new FsFile(uri).bytes() }
function tempFile(o: Out) { const f = new FsFile(Paths.cache, o.name); if (f.exists) f.delete(); f.create(); f.write(o.bytes); return f.uri }

export default function ToolScreen() {
  const { id = '', uri, name } = useLocalSearchParams<{ id: string; uri?: string; name?: string }>()
  const tool = TOOLS.find((t) => t.id === id), meta = engineTool(id)
  const [files, setFiles] = useState<Picked[]>(() => (uri && name ? [{ name, uri, size: 0, type: '' }] : []))
  const [vals, setVals] = useState<Record<string, string | number | boolean>>(() => Object.fromEntries((meta?.options ?? []).map((o) => [o.key, o.default ?? ''])))
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<{ note?: string; text?: string; files: Out[] } | null>(null)
  const [kept, setKept] = useState<Doc[]>([]) // each result, as saved in Recents with its preview
  const [err, setErr] = useState('')
  // the PDF to place things on (marks tools), read once
  const pdfPick = files.find((f) => extOf(f.name) === 'pdf')
  const placeOn = useMemo(() => (pdfPick ? { name: pdfPick.name, type: 'application/pdf', bytes: () => readBytes(pdfPick.uri) } : null), [pdfPick])
  // Translate: get the languages ready as soon as they're picked, so Run starts at once
  const pair = id === 'translate' && vals.from && vals.to && vals.from !== vals.to ? `${vals.from}>${vals.to}` : ''
  const [prepOf, setPrepOf] = useState<{ pair: string; msg: string }>({ pair: '', msg: '' })
  useEffect(() => {
    if (!pair) return
    let on = true; const [from, to] = pair.split('>')
    runEngine('_prepare', [], { from, to }).then(() => on && setPrepOf({ pair, msg: 'Ready. Works offline from now on.' }), (e: Error) => on && setPrepOf({ pair, msg: e.message }))
    return () => { on = false }
  }, [pair])
  const prep = !pair ? '' : prepOf.pair === pair ? prepOf.msg : 'Getting the languages ready…'
  if (!tool || !meta) return <SafeAreaView style={st.root}><Text style={st.p}>This tool isn’t ready yet.</Text></SafeAreaView>
  const min = meta.minFiles ?? 1, max = meta.maxFiles ?? 1
  const choose = async () => {
    const r = await DocumentPicker.getDocumentAsync({ multiple: max > 1, copyToCacheDirectory: true })
    if (r.canceled) return
    const got = r.assets.map((a) => ({ name: a.name, uri: a.uri, size: a.size ?? 0, type: a.mimeType ?? '' }))
    const wrong = got.filter((g) => !meta.accept.includes(extOf(g.name)))
    if (wrong.length) setErr(`${tool.name} works with ${meta.accept.map((e) => e.toUpperCase()).join(', ')} files. ${wrong.map((w) => w.name).join(', ')} can’t be used.`); else setErr('')
    setFiles((f) => [...f, ...got.filter((g) => meta.accept.includes(extOf(g.name)))].slice(0, max)); setRes(null)
  }
  const run = async () => {
    setBusy(true); setErr('')
    try {
      const order = meta.options?.some((o) => o.kind === 'marks') ? [...files].sort((a, b) => +(extOf(b.name) === 'pdf') - +(extOf(a.name) === 'pdf')) : files
      const ins = await Promise.all(order.map(async (f) => ({ name: f.name, type: f.type, bytes: await readBytes(f.uri) })))
      const r = await runEngine(id, ins, vals); setRes(r); setKept([]); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      const docs: Doc[] = []
      for (const o of r.files.slice(0, 30)) { docs.push(await addResult(o, await previewFile(o), id)); setKept([...docs]) } // previews appear one by one
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const share = async (o: Out) => {
    if (Platform.OS === 'web') { const u = URL.createObjectURL(new Blob([o.bytes as BlobPart], { type: o.type })); const a = document.createElement('a'); a.href = u; a.download = o.name; a.click(); return }
    try { await Sharing.shareAsync(tempFile(o), { mimeType: o.type, dialogTitle: o.name }) } catch { notify('Could not share the file') }
  }
  const canRun = files.length >= min && !busy && (meta.options ?? []).every((o) => !o.required || String(vals[o.key] ?? '').trim())
  return (
    <SafeAreaView style={st.root} edges={['top', 'bottom']}>
      <View style={st.bar}>
        <Pressable onPress={goBack} style={st.icon} accessibilityRole="button" accessibilityLabel="Back" hitSlop={6}><ChevronLeft size={24} color={C.ink} /></Pressable>
        <Text style={st.title} numberOfLines={1}>{tool.name}</Text><View style={st.icon} />
      </View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={st.wrap} keyboardShouldPersistTaps="handled">
          <Text style={st.p}>{tool.desc}</Text>
          <View style={st.card}>
            {files.map((f, i) => (
              <View key={f.uri + i} style={[st.file, i > 0 && st.line]}>
                <FileText size={20} color={C.primaryT} strokeWidth={1.8} />
                <View style={{ flex: 1 }}><Text style={st.fileN} numberOfLines={1}>{f.name}</Text><Text style={st.fileS}>{kb(f.size)}</Text></View>
                <Pressable onPress={() => { setFiles((x) => x.filter((_, j) => j !== i)); setRes(null) }} hitSlop={10} accessibilityLabel={`Remove ${f.name}`}><X size={18} color={C.ink3} /></Pressable>
              </View>
            ))}
            {files.length < max && (
              <Pressable onPress={choose} style={[st.add, files.length > 0 && st.line]} accessibilityRole="button">
                <Plus size={20} color={C.primaryT} /><Text style={st.addT}>{files.length ? 'Add another file' : max > 1 ? `Choose files (${meta.accept.slice(0, 3).join(', ').toUpperCase()})` : `Choose a ${meta.accept[0].toUpperCase()} file`}</Text>
              </Pressable>
            )}
          </View>
          {min > 1 && files.length < min && <Text style={st.hint}>Choose at least {min} files.</Text>}
          {(meta.options ?? []).map((o) => o.kind === 'marks' ? (
            <View key={o.key} style={st.opt}>
              <Text style={st.optL}>{o.label}</Text>
              {placeOn ? <Placer pdf={placeOn} kinds={o.marks ?? ['text']} pictures={files.filter((f) => extOf(f.name) !== 'pdf').map((f) => f.name)} value={String(vals[o.key] ?? '')} onChange={(v) => setVals((s) => ({ ...s, [o.key]: v }))} />
                : <Text style={st.hint}>Choose a PDF first, then tap its pages here.</Text>}
            </View>
          ) : (
            <View key={o.key} style={st.opt}>
              <Text style={st.optL}>{o.label}{o.hint ? <Text style={st.hint}>  {o.hint}</Text> : null}</Text>
              {o.kind === 'toggle' ? <Switch value={!!vals[o.key]} onValueChange={(v) => setVals((s) => ({ ...s, [o.key]: v }))} trackColor={{ true: C.primary, false: '#b9c3bf' }} />
                : o.kind === 'select' && (o.choices?.length ?? 0) > 8 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>{o.choices!.map((c) => (
                    <Pressable key={c.value} onPress={() => setVals((s) => ({ ...s, [o.key]: c.value }))} style={[st.segI, st.many, vals[o.key] === c.value && st.manyOn]} accessibilityRole="radio" accessibilityState={{ checked: vals[o.key] === c.value }}>
                      <Text style={[st.segT, vals[o.key] === c.value && { color: '#fff', fontFamily: F.s }]}>{c.label}</Text></Pressable>))}</ScrollView>
                ) : o.kind === 'select' ? (
                  <View style={st.seg}>{o.choices?.map((c) => (
                    <Pressable key={c.value} onPress={() => setVals((s) => ({ ...s, [o.key]: c.value }))} style={[st.segI, vals[o.key] === c.value && st.segOn]} accessibilityRole="radio" accessibilityState={{ checked: vals[o.key] === c.value }}>
                      <Text style={[st.segT, vals[o.key] === c.value && { color: C.ink, fontFamily: F.s }]} numberOfLines={2}>{c.label}</Text></Pressable>))}</View>
                ) : (
                  <TextInput value={String(vals[o.key] ?? '')} onChangeText={(t) => setVals((s) => ({ ...s, [o.key]: o.kind === 'number' ? (t === '' ? '' : Number(t)) : t }))}
                    style={[st.input, o.kind === 'textarea' && { height: 110, textAlignVertical: 'top', paddingTop: 10 }]} multiline={o.kind === 'textarea'} secureTextEntry={o.kind === 'password'}
                    keyboardType={o.kind === 'number' ? 'numeric' : 'default'} placeholder={o.kind === 'pages' ? 'e.g. 1-3, 5' : undefined} placeholderTextColor={C.ink3} autoCapitalize="none" />
                )}
            </View>
          ))}
          {!!prep && <Text style={st.hint}>{prep}</Text>}
          {!!err && <Text style={st.err}>{err}</Text>}
          {res && (
            <Animated.View entering={FadeIn.duration(T.ui).easing(EASE_OUT)} style={st.done}>
              <View style={st.doneRow}><Check size={18} color={C.primaryT} /><Text style={st.doneT}>{res.note ?? 'Done'}</Text></View>
              {!!res.text && <Text style={st.text} selectable>{res.text}</Text>}
              {res.files.map((o, i) => {
                const d = kept[i]
                return (
                  <View key={o.name + i} style={st.out}>
                    {d ? <FilePreview doc={d} height={res.files.length > 1 ? 150 : 220} onOpen={() => router.push({ pathname: '/doc/[id]', params: { id: d.id } })} />
                      : i < 30 && <View style={[st.wait, { height: res.files.length > 1 ? 150 : 220 }]}><Text style={st.fileS}>Making a preview…</Text></View>}
                    <View style={st.outRow}>
                      <View style={{ flex: 1 }}><Text style={st.fileN} numberOfLines={1}>{o.name}</Text><Text style={st.fileS}>{kb(o.bytes.length)}{d ? ' · Saved in Recents' : ''}</Text></View>
                      {d && <Pressable onPress={() => router.push({ pathname: '/doc/[id]', params: { id: d.id } })} style={st.small} accessibilityLabel={`Open ${o.name}`}><Text style={st.smallT}>Open</Text><ChevronRight size={15} color={C.ink} /></Pressable>}
                      <Pressable onPress={() => share(o)} style={[st.small, st.smallMain]} accessibilityLabel={`Share ${o.name}`}><Share2 size={16} color="#fff" /><Text style={[st.smallT, { color: '#fff' }]}>{Platform.OS === 'web' ? 'Download' : 'Share'}</Text></Pressable>
                    </View>
                  </View>
                )
              })}
              {res.files.length > 0 && <NextTool out={res.files[0]} />}
            </Animated.View>
          )}
        </ScrollView>
        <View style={st.dock}>
          <Pressable onPress={run} disabled={!canRun} style={({ pressed }) => [st.run, !canRun && { opacity: 0.45 }, pressed && { transform: [{ scale: 0.98 }] }]} accessibilityRole="button">
            <Text style={st.runT}>{busy ? 'Working…' : res ? 'Run again' : `Run ${tool.name}`}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}
/** Under a result: find the next tool and run it on that result straight away. */
function NextTool({ out }: { out: Out }) {
  const [q, setQ] = useState(''), e = extOf(out.name), needle = q.trim().toLowerCase()
  const fits = TOOLS.filter((t) => engineWorks(t.id) && (engineTool(t.id)?.accept ?? []).includes(e === 'jpeg' ? 'jpg' : e))
  const shown = (needle ? fits.filter((t) => needle.split(/\s+/).every((w) => `${t.name} ${t.desc}`.toLowerCase().includes(w))) : fits).slice(0, needle ? 6 : 4)
  const go = (id: string) => {
    const uri = Platform.OS === 'web' ? URL.createObjectURL(new Blob([out.bytes as BlobPart], { type: out.type })) : tempFile(out)
    router.push({ pathname: '/tool/[id]', params: { id, uri, name: out.name } })
  }
  if (!fits.length) return null
  return (
    <View style={st.next}>
      <Text style={st.nextL}>Use another tool on {out.name}</Text>
      <View style={st.find}><Search size={18} color={C.ink3} /><TextInput value={q} onChangeText={setQ} placeholder="Search tools, like compress or sign" placeholderTextColor={C.ink3} style={st.findI} autoCorrect={false} autoCapitalize="none" clearButtonMode="while-editing" returnKeyType="go" onSubmitEditing={() => shown[0] && go(shown[0].id)} /></View>
      {shown.map((t) => (
        <Pressable key={t.id} onPress={() => go(t.id)} style={({ pressed }) => [st.nextI, pressed && { opacity: 0.6 }]} accessibilityRole="button">
          <View style={{ flex: 1 }}><Text style={st.fileN}>{t.name}</Text><Text style={st.fileS} numberOfLines={1}>{t.desc}</Text></View><ChevronRight size={16} color={C.ink3} />
        </Pressable>))}
      {!!needle && !shown.length && <Text style={st.fileS}>No tool for this file matches “{q}”.</Text>}
    </View>
  )
}

const st = themed(() => StyleSheet.create({
  next: { gap: 8, marginTop: 6, paddingTop: 14, borderTopWidth: 1, borderColor: C.line2 },
  nextL: { fontFamily: F.s, fontSize: 14, color: C.ink },
  find: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: C.line2, backgroundColor: C.card },
  findI: { flex: 1, fontFamily: F.r, fontSize: 16, color: C.ink, height: '100%' },
  nextI: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: C.card },
  root: { flex: 1, backgroundColor: C.page },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, height: 52 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: F.s, fontSize: 17, color: C.ink },
  wrap: { padding: 16, gap: 14, paddingBottom: 40 },
  p: { fontFamily: F.r, fontSize: 15, lineHeight: 21, color: C.ink2 },
  card: { backgroundColor: C.card, borderRadius: 14, overflow: 'hidden' },
  file: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line2 },
  fileN: { fontFamily: F.m, fontSize: 15, color: C.ink }, fileS: { fontFamily: F.r, fontSize: 13, color: C.ink3, marginTop: 1 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, height: 52 }, addT: { fontFamily: F.m, fontSize: 15, color: C.primaryT },
  hint: { fontFamily: F.r, fontSize: 13, color: C.ink3 },
  opt: { gap: 8 }, optL: { fontFamily: F.m, fontSize: 15, color: C.ink },
  input: { height: 46, borderRadius: 12, borderWidth: 1.5, borderColor: C.line2, backgroundColor: C.card, paddingHorizontal: 12, fontFamily: F.r, fontSize: 16, color: C.ink },
  seg: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, padding: 4, borderRadius: 12, backgroundColor: C.tint },
  segI: { flexGrow: 1, minHeight: 38, paddingHorizontal: 10, borderRadius: 9, alignItems: 'center', justifyContent: 'center' }, segOn: { backgroundColor: C.raised },
  many: { flexGrow: 0, borderWidth: 1.5, borderColor: C.line2, backgroundColor: C.card, paddingHorizontal: 14 }, manyOn: { backgroundColor: C.fill, borderColor: C.ink },
  segT: { fontFamily: F.m, fontSize: 13.5, color: C.ink2, textAlign: 'center' },
  err: { fontFamily: F.m, fontSize: 14, lineHeight: 20, color: C.bad },
  done: { backgroundColor: C.card, borderRadius: 14, padding: 14, gap: 10 },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 8 }, doneT: { flex: 1, fontFamily: F.s, fontSize: 15, color: C.primaryT },
  text: { fontFamily: F.r, fontSize: 14, lineHeight: 20, color: C.ink, backgroundColor: C.page, borderRadius: 10, padding: 12 },
  out: { gap: 10, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line2 },
  outRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wait: { borderRadius: 10, backgroundColor: C.page, alignItems: 'center', justifyContent: 'center' },
  small: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 10, backgroundColor: C.soft }, smallMain: { backgroundColor: C.primary },
  smallT: { fontFamily: F.s, fontSize: 14, color: C.ink },
  dock: { padding: 16, paddingTop: 8 },
  run: { height: 54, borderRadius: 16, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }, runT: { fontFamily: F.s, fontSize: 17, color: '#fff' },
}))
