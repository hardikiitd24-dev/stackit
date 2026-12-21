// Moving pictures between files and raw pixels, all on the phone.
import { Platform } from 'react-native'
import * as ImageManipulator from 'expo-image-manipulator'
import * as Sharing from 'expo-sharing'
import { File, Paths } from 'expo-file-system'
import jpeg from 'jpeg-js'
import type { Img } from '../scan/engine'

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const LOOK = new Uint8Array(256); for (let i = 0; i < 64; i++) LOOK[B64.charCodeAt(i)] = i
export function fromBase64(s: string): Uint8Array {
  s = s.replace(/^data:[^,]+,/, '').replace(/[^A-Za-z0-9+/]/g, '')
  const n = Math.floor(s.length * 3 / 4), out = new Uint8Array(n); let o = 0
  for (let i = 0; i < s.length; i += 4) {
    const a = LOOK[s.charCodeAt(i)], b = LOOK[s.charCodeAt(i + 1)], c = LOOK[s.charCodeAt(i + 2)], d = LOOK[s.charCodeAt(i + 3)]
    out[o++] = (a << 2) | (b >> 4); if (i + 2 < s.length) out[o++] = ((b & 15) << 4) | (c >> 2); if (i + 3 < s.length) out[o++] = ((c & 3) << 6) | d
  }
  return out.subarray(0, o)
}
export function toBase64(b: Uint8Array): string {
  let s = ''
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0)
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '=')
  }
  return s
}
/** Opens a photo at a working size (longest side `max`) and returns its pixels. */
export async function load(uri: string, max = 1600): Promise<Img> {
  const ctx = ImageManipulator.ImageManipulator.manipulate(uri)
  const ref = await ctx.renderAsync()
  const k = Math.min(1, max / Math.max(ref.width, ref.height))
  const sized = k < 1 ? await ImageManipulator.ImageManipulator.manipulate(uri).resize({ width: Math.max(1, Math.round(ref.width * k)), height: Math.max(1, Math.round(ref.height * k)) }).renderAsync() : ref
  const res = await sized.saveAsync({ format: ImageManipulator.SaveFormat.JPEG, compress: 0.92, base64: true })
  const raw = jpeg.decode(fromBase64(res.base64!), { useTArray: true, formatAsRGBA: true })
  return { data: raw.data as Uint8Array, width: raw.width, height: raw.height }
}
export function toJpeg(im: Img, quality = 86): Uint8Array {
  return new Uint8Array(jpeg.encode({ data: im.data, width: im.width, height: im.height }, quality).data)
}
export const dataUri = (jpg: Uint8Array) => 'data:image/jpeg;base64,' + toBase64(jpg)

/** Hands a file to the phone's share sheet (Save to Files, Photos, Mail…). On the web preview it downloads. */
export async function share(bytes: Uint8Array, name: string, mime: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime })); a.download = name; a.click(); return null
  }
  const f = new File(Paths.cache, name); if (f.exists) f.delete(); f.create(); f.write(bytes)
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri, { mimeType: mime, UTI: mime === 'application/pdf' ? 'com.adobe.pdf' : 'public.jpeg', dialogTitle: name })
  return f.uri
}
export async function writeTemp(bytes: Uint8Array, name: string): Promise<string> {
  if (Platform.OS === 'web') return URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  const f = new File(Paths.cache, name); if (f.exists) f.delete(); f.create(); f.write(bytes); return f.uri
}
