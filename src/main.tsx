// the starting point in the browser

// React's extra safety checks while building
import { StrictMode } from 'react'
// connects React to the page
import { createRoot } from 'react-dom/client'
// comic headline font, served from this site
import '@fontsource/bangers/400.css'
// comic body font
import '@fontsource/comic-neue/700.css'
// Tailwind and the comic styles
import './index.css'
// the game screen
import App from './App'

// find the empty box in index.html and draw the game in it
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
