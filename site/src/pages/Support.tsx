import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button } from "../components/Button";
import { PageHead } from "../components/Doc";
import { GoTo } from "../components/Layout";
import { Reveal } from "../components/Reveal";
import { REPO } from "../data/site";

const faqs: [string, ReactNode][] = [
  ["Nnwom does not open", "Wait ten seconds and open it again. If it still fails, restart the computer."],
  ["The projector shows the operator screen", <>Windows: press <kbd>Windows</kbd> + <kbd>P</kbd> and choose <strong>Extend</strong>. Mac and Linux: open the display settings and turn mirroring off.</>],
  ["Reconnecting stays on screen", "Close all Nnwom windows and open Nnwom again."],
  ["There was a power cut or a crash", <>Open Nnwom and press <strong>Live</strong>. The same screen comes back.</>],
  ["The phone cannot open the remote", "Check it is on the same Wi-Fi. Try the other addresses, allow Nnwom on private networks in the firewall, or use a phone hotspot."],
  ["Listen says there is no sound", "Choose another microphone in the list beside the level bar."],
  ["A video stutters or has no sound", <>Use a smaller video (720p). For sound, check the <strong>Sound</strong> button on the Live side and the computer volume.</>],
  ["Could not reach the internet", "Saved songs, themes, media and live type still work. Only online search and the AI Assistant need the internet."],
  ["A song I know is not found online", <>Not every song is on the lyrics sites. Use <strong>Import</strong> with a text or .lrc file, or type it with <strong>Live type</strong>.</>],
  ["How do I back up or move my songs?", <>Close Nnwom and copy the <code>data</code> folder from <strong>Nnwom songs and backups</strong> to a USB drive. On another computer, install Nnwom, open and close it once, then replace its <code>data</code> folder.</>],
];

const card = "block rounded-well border border-rule bg-paper-2 px-6 py-10 no-underline transition-[translate,border-color] duration-500 ease-out hover:-translate-y-1 hover:border-[color-mix(in_oklab,var(--color-accent)_50%,transparent)]";

export default function Support() {
  return (
    <>
      <PageHead title="Support" lead="Fixes for the things that go wrong on a Sunday, and where to ask for more." crumb="Support" />
      <div className="wrap pb-[120px]">
        <div className="grid gap-4 md:grid-cols-3">
          <Reveal><Link to="/quick-start" className={card}><h3 className="mb-2 text-[1.953rem]">Quick start</h3><p className="text-sm text-ink-2">Install, connect the projector, show a song.</p></Link></Reveal>
          <Reveal delay={1}><Link to="/ai-assistant" className={card}><h3 className="mb-2 text-[1.953rem]">AI Assistant</h3><p className="text-sm text-ink-2">Get a key and use it.</p></Link></Reveal>
          <Reveal delay={2}><a href={`${REPO}/issues`} className={card}><h3 className="mb-2 text-[1.953rem]">Report a problem</h3><p className="text-sm text-ink-2">Tell us what happened and the version you use.</p></a></Reveal>
        </div>

        <h2 className="mb-6 mt-24 text-section">When something goes wrong</h2>
        <div className="max-w-[760px]">
          {faqs.map(([q, a]) => (
            <details key={q} className="group border-b border-rule [&_strong]:font-medium [&_strong]:text-ink">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium [&::-webkit-details-marker]:hidden">
                {q}
                <span aria-hidden="true" className="font-display text-[1.5625rem] text-accent transition-transform duration-200 ease-out group-open:rotate-45">+</span>
              </summary>
              <p className="pb-4 text-ink-2">{a}</p>
            </details>
          ))}
        </div>

        <h2 className="mb-4 mt-24 text-section">Still stuck</h2>
        <p className="max-w-[65ch] text-ink-2">Open a report on GitHub. Say what you did, what you saw and which version you have. Do not include an AI key.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button href={`${REPO}/issues`}>Report a problem</Button>
          <GoTo to="/download" section="releases" className="inline-flex min-h-[50px] items-center rounded-full px-6 font-medium text-ink no-underline shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-paper-2">What is new</GoTo>
        </div>
      </div>
    </>
  );
}
