declare module '@browsermt/bergamot-translator/translator.js' {
  type Opts = Record<string, unknown>
  export class TranslatorBacking { constructor(o?: Opts); loadWorker(): Promise<unknown> }
  export class BatchTranslator { constructor(o?: Opts, b?: TranslatorBacking); translate(r: { from: string; to: string; text: string; html?: boolean }): Promise<{ target: { text: string } }>; delete(): Promise<void>; consumeBatch(b: unknown, w: unknown): Promise<void> }
}
declare module '*?raw' { const s: string; export default s }
