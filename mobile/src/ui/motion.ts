// One motion vocabulary for the whole app (Emil Kowalski's rules): ease-out for things that enter,
// short durations for UI, springs only for things the finger moves, nothing on keyboard-speed actions.
import { Easing } from 'react-native-reanimated'
export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1)
export const EASE_DRAWER = Easing.bezier(0.32, 0.72, 0, 1)
export const T = { press: 120, fast: 160, ui: 220, sheet: 340 }
export const SPRING = { duration: 350, dampingRatio: 0.9 } // calm: no visible bounce
