import type { ReactNode } from "react";
import { Button } from "../components/Button";
import { Embers } from "../components/Embers";
import { Laptop } from "../components/Devices";
import { MediaCarousel } from "../components/MediaCarousel";
import { Showcase } from "../components/Showcase";
import { asset } from "../lib/assets";
import { FindDemo } from "../components/FindDemo";
import { GoTo } from "../components/Layout";
import { Reel } from "../components/Reel";
import { Reveal } from "../components/Reveal";
import { Scene } from "../components/Scene";
import { Download, FeatureIcon } from "../components/icons";
import { VERSION } from "../data/site";

const features: { title: string; text: string; icon: ReactNode }[] = [
  { title: "Works without internet", text: "Saved songs, themes, pictures and videos need no connection. Only searching the web does.", icon: <><path d="M8 20c8-8 20-8 28 0M13 26c5-5 13-5 18 0" /><circle cx="22" cy="33" r="2" /><path d="M6 6l32 32" /></> },
  { title: "A phone as a remote", text: "Open the remote on a phone on the same Wi-Fi. Every slide shows like PowerPoint, and one tap jumps to it.", icon: <><rect x="13" y="5" width="18" height="34" rx="4" /><path d="M19 10h6M20 33h4" /></> },
  { title: "Comes back after a power cut", text: "Open Nnwom and press Live. The same slide returns, so the service carries on.", icon: <path d="M24 5L11 24h10l-2 15 14-20H23z" /> },
  { title: "Listen to the singing", text: "Hold a microphone to the choir. Free speech recognition on the laptop suggests the song, and you choose it.", icon: <><rect x="17" y="5" width="10" height="20" rx="5" /><path d="M10 20c0 8 5 12 12 12s12-4 12-12M22 32v7" /></> },
  { title: "African-language letters", text: "Type osoro and find the song with ɔsɔro. The letters ɛ and ɔ work, and spelling mistakes are forgiven.", icon: <text x="22" y="31" textAnchor="middle" fontSize="26" fill="currentColor" stroke="none" style={{ fontFamily: "var(--font-display)" }}>ɛɔ</text> },
  { title: "Send songs to a sister church", text: "Filter by date added, select all, and save one file. Opening it there adds the songs.", icon: <path d="M8 28v6h28v-6M22 6v22m0-22l-7 7m7-7l7 7" /> },
];

function Hero() {
  return (
    <section className="relative isolate grid min-h-[min(860px,calc(100svh-72px))] items-center py-16 max-lg:min-h-0">
      <div aria-hidden="true" className="absolute -inset-x-[10%] -top-[20%] -z-20 h-[130%] opacity-[var(--glow)] bg-[radial-gradient(60%_55%_at_72%_62%,color-mix(in_oklab,var(--color-heat-3)_46%,transparent),transparent_70%),radial-gradient(40%_40%_at_78%_70%,color-mix(in_oklab,var(--color-heat-4)_34%,transparent),transparent_70%),radial-gradient(70%_60%_at_20%_0%,color-mix(in_oklab,var(--color-heat-2)_18%,transparent),transparent_70%)]" />
      <Embers />
      <div className="wrap grid items-center gap-8 lg:grid-cols-[5fr_7fr]">
        <div>
          <h1 className="max-w-[11ch] text-display">Lyrics on the screen, in time.</h1>
          <p className="mt-6 max-w-[52ch] text-lead text-ink-2">Find any gospel song and let the slides follow the singing.</p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Button to="/download"><Download />Download for Windows</Button>
            <Button to="/quick-start" variant="ghost">Quick start</Button>
          </div>
          <small className="mt-6 block text-sm text-muted">Version {VERSION}. Free. Windows 10 and 11.</small>
        </div>
        <Scene />
      </div>
    </section>
  );
}

function Features() {
  return (
    <section id="features" className="py-[120px] max-sm:py-14">
      <div className="wrap">
        <div className="mb-16 grid items-end gap-8 lg:grid-cols-[7fr_5fr]">
          <Reveal as="h2" className="max-w-[30ch] text-section">Built for the Sunday it will be used on.</Reveal>
          <Reveal as="p" delay={1} className="text-ink-2">Made in Ghana for churches everywhere: for the person at the projector, who has the song to find and a choir that does not wait.</Reveal>
        </div>
        <div className="grid border-t border-rule lg:grid-cols-3">
          {features.map((f, i) => (
            <Reveal key={f.title} as="article" delay={i % 3} className={`group border-b border-rule py-10 ${i % 3 !== 2 ? "lg:border-r lg:pr-10" : ""} ${i % 3 !== 0 ? "lg:pl-10" : ""}`}>
              <FeatureIcon>{f.icon}</FeatureIcon>
              <h3 className="mb-2 text-[1.5rem] leading-tight">{f.title}</h3>
              <p className="text-ink-2">{f.text}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function AiBand() {
  return (
    <section id="ai" className="overflow-clip border-y border-rule bg-paper-2 py-[120px] max-sm:py-14">
      <div className="wrap grid items-center gap-8 lg:grid-cols-2">
        <Reveal>
          <h2 className="max-w-[30ch] text-section">An assistant for the pastor’s words.</h2>
          <p className="mb-10 mt-6 max-w-[65ch] text-ink-2">Prayer points, scripture, a sermon point, an announcement. It writes for the screen, and one press puts it in the schedule. Nobody signs in.</p>
          <Button to="/ai-assistant">Set up the assistant</Button>
        </Reveal>
        <Reveal delay={1}>
          <Laptop src={asset("shots/assistant.webp")} alt="The AI Assistant tab in Nnwom with its modes on the left and the place to paste a key" />
        </Reveal>
      </div>
    </section>
  );
}

function GetBand() {
  return (
    <section id="get" className="py-[120px] max-sm:py-14">
      <div className="wrap grid items-center gap-8 lg:grid-cols-[7fr_5fr]">
        <Reveal>
          <div className="font-display text-[clamp(5rem,14vw,11rem)] leading-[0.9] tracking-[-0.04em] [font-variant-numeric:lining-nums_tabular-nums]">{VERSION}</div>
        </Reveal>
        <Reveal delay={1}>
          <h2 className="max-w-[30ch] text-section">Install it in five minutes.</h2>
          <p className="mt-4 max-w-[65ch] text-ink-2">One installer. Python and the free offline listening are inside. No administrator password.</p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Button to="/download"><Download />Download for Windows</Button>
            <GoTo to="/download" section="releases" className="inline-flex min-h-[50px] items-center rounded-full px-6 font-medium text-ink no-underline shadow-[inset_0_0_0_1px_var(--color-rule)] transition-colors duration-200 hover:bg-paper-2">What is new</GoTo>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <>
      <Hero />
      <Showcase />
      <MediaCarousel />
      <FindDemo />
      <Reel />
      <Features />
      <AiBand />
      <GetBand />
    </>
  );
}
