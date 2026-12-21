// Back that always works: to the previous screen, or home when this screen was opened first (from a link or a reload).
import { router } from 'expo-router'
export const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'))
