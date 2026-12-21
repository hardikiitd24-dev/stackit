// The StackIt mark: three discs, the orange one slides out the way the right tool is picked.
import { useEffect } from 'react'
import Svg, { Defs, Ellipse, G, LinearGradient, Path, Stop } from 'react-native-svg'
import Animated, { useAnimatedProps, useSharedValue, withDelay, withSpring, useReducedMotion } from 'react-native-reanimated'
const AG = Animated.createAnimatedComponent(G)
type Shade = { side: [string, string, string]; top: [string, string] }
const DEEP: Shade = { side: ['#14806f', '#0c6457', '#063d35'], top: ['#2f9c87', '#1d8571'] }
const LIT: Shade = { side: ['#14806f', '#0c6457', '#063d35'], top: ['#7fd3c0', '#4db6a0'] }
const PICK: Shade = { side: ['#f7894a', '#ea580c', '#a63c06'], top: ['#ffd2b0', '#fb9a5c'] }
function Disc({ id, cy, s }: { id: string; cy: number; s: Shade }) {
  const cx = 27, rx = 18, ry = 6.84, h = 11
  return (
    <>
      <Defs>
        <LinearGradient id={id + 's'} x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={s.side[0]} /><Stop offset="0.55" stopColor={s.side[1]} /><Stop offset="1" stopColor={s.side[2]} /></LinearGradient>
        <LinearGradient id={id + 't'} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={s.top[0]} /><Stop offset="1" stopColor={s.top[1]} /></LinearGradient>
      </Defs>
      <Path d={`M${cx - rx} ${cy}V${cy + h}A${rx} ${ry} 0 0 0 ${cx + rx} ${cy + h}V${cy}A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}Z`} fill={`url(#${id}s)`} />
      <Ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={`url(#${id}t)`} />
    </>
  )
}
export function Logo({ size = 32, animate = true }: { size?: number; animate?: boolean }) {
  const reduce = useReducedMotion()
  const x = useSharedValue(animate && !reduce ? 0 : 10)
  useEffect(() => { if (animate && !reduce) x.set(withDelay(450, withSpring(10, { duration: 700, dampingRatio: 0.7 }))) }, [animate, reduce, x])
  const props = useAnimatedProps(() => ({ transform: [{ translateX: x.value }] }))
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Disc id="a" cy={40.16} s={DEEP} />
      <AG animatedProps={props}><Disc id="b" cy={26.16} s={PICK} /></AG>
      <Disc id="c" cy={12.16} s={LIT} />
    </Svg>
  )
}
