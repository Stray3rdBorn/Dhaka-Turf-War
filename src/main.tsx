// the starting point in the browser

// React's extra safety checks while building
import { StrictMode } from "react";
// connects React to the page
import { createRoot } from "react-dom/client";
// global styles and Tailwind utilities
import "./index.css";
// headline font, served from this site
import "@fontsource/cinzel/600.css";
// bolder headline weight
import "@fontsource/cinzel/700.css";
// body font
import "@fontsource/inter/400.css";
// body font, semi bold
import "@fontsource/inter/600.css";

// the game screen
import App from "./App";

// find the empty box in index.html and draw the game in it
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
