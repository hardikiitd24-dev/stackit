// One line-icon per kind of tool, all in the same stroke and colour (no rainbow file badges).
import { Archive, Camera, FileDown, FileOutput, FileText, Image as ImageIcon, Languages, Layers, Lock, Minimize2, PenLine, Presentation, Scaling, ScanText, Sheet, Signature, Type, Wrench } from 'lucide-react-native'
import { View } from 'react-native'
import { C } from './theme'
const BY_CAT: Record<string, typeof FileText> = {
  'to-pdf': FileText, 'from-pdf': FileOutput, organize: Layers, optimize: Minimize2, edit: PenLine, scan: ScanText, sign: Signature, secure: Lock, fix: Wrench,
  word: FileText, slides: Presentation, sheets: Sheet, text: Type, image: ImageIcon, limit: Scaling, photo: Camera, package: Archive, read: Languages,
}
const BY_TOOL: Record<string, typeof FileText> = { compress: Minimize2, sign: Signature, 'pdf-word': FileDown, merge: Layers, 'img-resize': Scaling, ocr: ScanText }
export function ToolIcon({ cat, tool, size = 20 }: { cat: string; tool?: string; size?: number }) {
  const I = (tool && BY_TOOL[tool]) || BY_CAT[cat] || FileText
  return <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: C.primaryL, alignItems: 'center', justifyContent: 'center' }}><I size={size} color={C.primaryT} strokeWidth={1.8} /></View>
}
