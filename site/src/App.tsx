import { HashRouter, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import AiAssistant from "./pages/AiAssistant";
import Download from "./pages/Download";
import Home from "./pages/Home";
import QuickStart from "./pages/QuickStart";
import Support from "./pages/Support";

export default function App() {
  return (
    <HashRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/download" element={<Download />} />
          <Route path="/quick-start" element={<QuickStart />} />
          <Route path="/ai-assistant" element={<AiAssistant />} />
          <Route path="/support" element={<Support />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </Layout>
    </HashRouter>
  );
}
