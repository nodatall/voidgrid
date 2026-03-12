import React from "react";
import ReactDOM from "react-dom/client";

import { App } from "./app";
import "./styles/theme.css";

const rootElement = document.querySelector("#root");

if (!rootElement) {
  throw new Error("Expected #root element for the web app entrypoint.");
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
