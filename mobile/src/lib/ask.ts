// Alerts and confirmations that work everywhere: the phone's own dialog in the app, the browser's dialog on the web
// (react-native-web's Alert does nothing, which made taps look ignored).
import { Alert, Platform } from 'react-native'
export function notify(title: string, message = '') {
  if (Platform.OS === 'web') { window.alert(message ? `${title}\n\n${message}` : title); return }
  Alert.alert(title, message || undefined)
}
export function confirm(title: string, message: string, action: string, onYes: () => void, destructive = true, cancel = 'Cancel') {
  if (Platform.OS === 'web') { if (window.confirm(message ? `${title}\n\n${message}` : title)) onYes(); return }
  Alert.alert(title, message || undefined, [{ text: cancel, style: 'cancel' }, { text: action, style: destructive ? 'destructive' : 'default', onPress: onYes }])
}
