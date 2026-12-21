// What we can tell about a picked file from its name and bytes, on the phone.
import { Platform } from 'react-native'
import { File } from 'expo-file-system'
import { KINDS, type Kind, type Probe } from '../data'
export function kindOf(name: string): Kind | null {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  for (const [k, v] of Object.entries(KINDS)) if (v.ext.includes(ext)) return k as Kind
  return null
}
export async function probe(uri: string, name: string, size: number): Promise<Probe> {
  const kind = kindOf(name); const p: Probe = { name, size, kind }
  if (kind === 'pdf') {
    try {
      const bytes = Platform.OS === 'web' ? new Uint8Array(await (await fetch(uri)).arrayBuffer()) : await new File(uri).bytes()
      let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 8192))) // latin-1 view for markers
      p.pages = (s.match(/\/Type\s*\/Page[^s]/g) || []).length || undefined
      p.scanned = !/\/Font/.test(s) // no fonts at all: pictures of pages, so text needs OCR
      p.locked = /\/Encrypt/.test(s)
    } catch { /* still useful without the details */ }
  }
  return p
}
