// Conversions that run fully on the phone. Photos (JPG, PNG, HEIC) become one PDF, one page per photo.
import * as ImageManipulator from 'expo-image-manipulator'
import { pdfFromJpegs } from '../scan/engine'
import { addDoc, type Doc } from './recents'
import { fromBase64 } from './pixels'

const M = ImageManipulator.ImageManipulator
async function jpegOf(uri: string, max: number, compress: number) {
  const ref = await M.manipulate(uri).renderAsync() // iOS decodes HEIC here
  const k = Math.min(1, max / Math.max(ref.width, ref.height))
  const sized = k < 1 ? await M.manipulate(uri).resize({ width: Math.max(1, Math.round(ref.width * k)), height: Math.max(1, Math.round(ref.height * k)) }).renderAsync() : ref
  const r = await sized.saveAsync({ format: ImageManipulator.SaveFormat.JPEG, compress, base64: true })
  return { jpg: fromBase64(r.base64!), width: r.width, height: r.height }
}
export const CONVERTS = new Set(['img-pdf', 'heic-pdf'])
export async function photosToPdf(uris: string[], name: string, onStep?: (i: number) => void): Promise<Doc> {
  const pages: { jpg: Uint8Array; width: number; height: number }[] = []
  for (let i = 0; i < uris.length; i++) { onStep?.(i); pages.push(await jpegOf(uris[i], 2200, 0.85)) }
  const thumb = await jpegOf(uris[0], 360, 0.7)
  return addDoc({ name, format: 'pdf', pdf: pdfFromJpegs(pages), images: pages.map((p) => p.jpg), thumb: thumb.jpg })
}
