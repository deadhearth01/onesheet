import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { GuideProvider } from "./guide";
import "./app.css";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <GuideProvider>
        <App />
      </GuideProvider>
    </StrictMode>,
  );
}
