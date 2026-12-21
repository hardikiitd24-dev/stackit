// How a saved file looks before you open it: pictures of its first pages, the opening of a text file, what a ZIP
// holds, or a plain file badge when there is nothing to draw. Also the small thumbnail used in lists.
import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native'
import type { Doc } from '../lib/recents'
import { C, F, themed } from './theme'

const TINT: Record<string, string> = { pdf: '#c2362b', doc: '#2f5fb3', docx: '#2f5fb3', xls: '#1f7a45', xlsx: '#1f7a45', csv: '#1f7a45', ppt: '#c4501b', pptx: '#c4501b', zip: '#6b5b3e', txt: '#455854', json: '#455854', html: '#7a3fb0' }
export const label = (d: Doc) => (d.format === 'jpeg' ? 'JPG' : d.format.toUpperCase().slice(0, 4))
/** The line under a file's name: its type, then pages (or files in a ZIP) when it has them. */
export const describe = (d: Doc) => [label(d), d.pages ? (d.format === 'zip' ? `${d.pages} file${d.pages === 1 ? '' : 's'}` : `${d.pages} page${d.pages === 1 ? '' : 's'}`) : ''].filter(Boolean).join(' · ')

function Badge({ d, big }: { d: Doc; big?: boolean }) {
  return (
    <View style={[s.badge, big && s.badgeBig]}>
      <View style={[s.tag, { backgroundColor: TINT[d.format] ?? C.primary }, big && s.tagBig]}><Text style={[s.tagT, big && { fontSize: 15 }]}>{label(d)}</Text></View>
    </View>
  )
}
/** The small picture beside a file in a list. */
export function Thumb({ d, style }: { d: Doc; style: object }) {
  return d.thumb ? <Image source={{ uri: d.thumb }} style={style} /> : <View style={[style, s.thumbBox]}><Badge d={d} /></View>
}
/** The bigger preview: page pictures you can swipe through, the opening text, a ZIP's list, or a badge. */
export function FilePreview({ doc: d, height, onOpen }: { doc: Doc; height: number; onOpen?: () => void }) {
  const more = d.pages > d.images.length && d.images.length > 0 ? d.pages - d.images.length : 0
  const body = d.images.length ? (
    <FlatList data={d.images} horizontal showsHorizontalScrollIndicator={false} keyExtractor={(u) => u} contentContainerStyle={{ gap: 8 }}
      renderItem={({ item }) => <Image source={{ uri: item }} style={[s.page, { height, width: height * 0.74 }]} resizeMode="contain" />}
      ListFooterComponent={more ? <View style={[s.more, { height, width: height * 0.5 }]}><Text style={s.moreT}>+{more} more page{more === 1 ? '' : 's'}</Text></View> : undefined} />
  ) : d.text ? (
    <View style={[s.text, { maxHeight: height }]}><Text style={s.textT} numberOfLines={Math.floor(height / 19)}>{d.text}</Text></View>
  ) : d.items?.length ? (
    <View style={[s.text, { maxHeight: height }]}>{d.items.slice(0, Math.floor(height / 22)).map((n) => <Text key={n} style={s.item} numberOfLines={1}>{n}</Text>)}</View>
  ) : (
    <View style={[s.empty, { height: Math.min(height, 120) }]}><Badge d={d} big /></View>
  )
  return onOpen ? <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Open ${d.name}`}>{body}</Pressable> : body
}
const s = themed(() => StyleSheet.create({
  page: { borderRadius: 6, backgroundColor: '#fff', borderWidth: StyleSheet.hairlineWidth, borderColor: C.line2 },
  more: { borderRadius: 6, backgroundColor: C.page, alignItems: 'center', justifyContent: 'center', padding: 8 }, moreT: { fontFamily: F.m, fontSize: 13, color: C.ink2, textAlign: 'center' },
  text: { borderRadius: 10, backgroundColor: C.page, padding: 12, overflow: 'hidden', gap: 4 },
  textT: { fontFamily: F.r, fontSize: 13.5, lineHeight: 19, color: C.ink },
  item: { fontFamily: F.r, fontSize: 13.5, color: C.ink },
  empty: { borderRadius: 10, backgroundColor: C.page, alignItems: 'center', justifyContent: 'center' },
  thumbBox: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  badge: { alignItems: 'center', justifyContent: 'center' }, badgeBig: {},
  tag: { paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4 }, tagBig: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  tagT: { fontFamily: F.b, fontSize: 10, color: '#fff', letterSpacing: 0.3 },
}))
