// An invisible browser view that runs the tool engine. Mounted once for the whole app, so tools start instantly.
import { createElement, useEffect, useRef } from 'react'
import { Platform, View } from 'react-native'
import { WebView as RawWebView } from 'react-native-webview'

import BUNDLE from './bundle'
import { attach, onEngineMessage } from '../lib/engine'
// react-native-webview's typings resolve to `never` props against this React Native version; describe the bit we use
type WebViewHandle = { postMessage: (m: string) => void; reload: () => void }
type WebViewProps = { ref?: React.Ref<WebViewHandle>; originWhitelist: string[]; source: { html: string; baseUrl?: string }; javaScriptEnabled?: boolean
  onLoadStart?: () => void; onMessage?: (e: { nativeEvent: { data: string } }) => void; onContentProcessDidTerminate?: () => void; onRenderProcessGone?: () => void }
const WebView = RawWebView as unknown as React.ComponentType<WebViewProps>
// the page: the engine bundle plus a tiny bridge; it posts {ready:true} once loaded
const HTML = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body><script>${BUNDLE.replace(/<\/script/gi, '<\\/script')}</script></body></html>`
export function EngineHost() {
  const ref = useRef<WebViewHandle>(null)
  useEffect(() => () => attach(null), [])
  useEffect(() => { // the web build (used for testing) runs the same page in a hidden iframe
    if (Platform.OS !== 'web') return
    const on = (e: MessageEvent) => { if (typeof e.data === 'string' && e.data.startsWith('{')) onEngineMessage(e.data) }
    window.addEventListener('message', on); return () => window.removeEventListener('message', on)
  }, [])
  if (!BUNDLE) return null
  if (Platform.OS === 'web') return createElement('iframe', { srcDoc: HTML, title: 'tools', style: { position: 'absolute', width: 1, height: 1, opacity: 0, border: 0 },
    ref: (el: HTMLIFrameElement | null) => { if (el) attach((m) => el.contentWindow?.postMessage(m, '*')) } })
  return (
    <View style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} pointerEvents="none">
      <WebView ref={ref} originWhitelist={['*']} source={{ html: HTML, baseUrl: 'https://stackit.local/' }} javaScriptEnabled
        onLoadStart={() => attach((m) => ref.current?.postMessage(m))}
        onMessage={(e) => onEngineMessage(e.nativeEvent.data)}
        onContentProcessDidTerminate={() => ref.current?.reload()} onRenderProcessGone={() => ref.current?.reload()} />
    </View>
  )
}
