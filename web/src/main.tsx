import React from "react";
import ReactDOM from "react-dom/client";
import "katex/dist/katex.min.css";
import "./ui/tokens.css";
import "./ui/base.css";
import "./figure/figure.css";
import "./shell/shell.css";
import "./theory/theory.css";
import { Workbench } from "./shell/Workbench.tsx";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Workbench />
  </React.StrictMode>,
);
