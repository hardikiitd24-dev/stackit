import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import App from './App'
// the typeface ships with the site, so no visitor's address goes to a font service
import '@fontsource/instrument-sans/400.css'
import '@fontsource/instrument-sans/500.css'
import '@fontsource/instrument-sans/600.css'
import '@fontsource/instrument-sans/700.css'
import './board.css'
createRoot(document.getElementById('root')!).render(<MotionConfig reducedMotion="user"><App /></MotionConfig>)
