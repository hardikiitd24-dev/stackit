// The contract every tool follows. Tools are plain async functions: files in, files out, all on this device.
export type FileIn = { name: string; type: string; bytes: Uint8Array }
export type FileOut = { name: string; type: string; bytes: Uint8Array }
export type Opt = {
  key: string; label: string
  kind: 'text' | 'number' | 'select' | 'pages' | 'password' | 'toggle' | 'textarea' | 'marks'
  choices?: { value: string; label: string }[]
  default?: string | number | boolean
  hint?: string; min?: number; max?: number; required?: boolean
  /** For kind 'marks': what can be placed on the pages. The value is a JSON list of Mark (see markup.ts). */
  marks?: MarkKind[]
}
export type MarkKind = 'text' | 'image' | 'box' | 'highlight' | 'underline' | 'strike' | 'note' | 'ink' | 'field-text' | 'field-check' | 'field-date'
export type Result = { files: FileOut[]; note?: string; text?: string } // note: one plain line, e.g. "8.4 MB → 2.6 MB"; text: shown on screen (counts, summaries, answers)
export type ToolDef = {
  id: string
  accept: string[] // file extensions without dots, e.g. ['pdf'] or ['jpg', 'jpeg', 'png']
  minFiles?: number; maxFiles?: number // default 1..1
  options?: Opt[]
  run: (files: FileIn[], o: Record<string, string | number | boolean>) => Promise<Result>
}
export class ToolError extends Error {} // a message meant for the person, e.g. "Wrong password"
