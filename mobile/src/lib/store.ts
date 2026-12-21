// A tiny shared store: the scanner hands its finished PDF to the home screen.
import { useSyncExternalStore } from 'react'
export type Picked = { name: string; size: number; mime: string; uri: string; pages?: number; scanned?: boolean; from: 'scan' | 'file'; tool?: string }
let current: Picked[] = []
const subs = new Set<() => void>()
export const setPicked = (p: Picked[]) => { current = p; subs.forEach((f) => f()) }
export const usePicked = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => current)
