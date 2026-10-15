import { createRoot } from "react-dom/client";
import { App } from "./App";
import "@fontsource/golos-text/400.css";
import "@fontsource/golos-text/500.css";
import "@fontsource/golos-text/600.css";
import "@fontsource/golos-text/700.css";
import "./style.css";
const preview =
  import.meta.env.DEV &&
  new URLSearchParams(location.search).get("preview") === "1";
createRoot(document.getElementById("root")!).render(<App preview={preview} />);
