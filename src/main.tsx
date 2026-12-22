// the starting point in the browser

// React's extra safety checks while building
import { StrictMode } from "react";
// connects React to the page
import { createRoot } from "react-dom/client";
// headline font, served from this site
import "@fontsource/cinzel/600.css";
// bolder headline weight
import "@fontsource/cinzel/700.css";
// body font
import "@fontsource/inter/400.css";
// body font, semi bold
import "@fontsource/inter/600.css";
// Bangla letters, the headline and body fonts have none
import "@fontsource/noto-serif-bengali/600.css";
import "@fontsource/noto-serif-bengali/700.css";
import "@fontsource/noto-sans-bengali/400.css";
import "@fontsource/noto-sans-bengali/600.css";
// Tailwind and the game styles
import "./index.css";
// the game screen
import App from "./App";

// find the empty box in index.html and draw the game in it
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
