import { Fragment, useMemo } from "react";
import { Button } from "../components/Button";
import { Note, PageHead, Section } from "../components/Doc";
import { Reveal } from "../components/Reveal";
import { Download as DownloadIcon } from "../components/icons";
import { REPO, SHA256, VERSION, fileUrl, platforms, releases, type Platform } from "../data/site";

/** Turns **text** into bold text. */
function bold(text: string) {
  return text.split("**").map((part, i) => (i % 2 ? <strong key={i} className="font-medium text-ink">{part}</strong> : <Fragment key={i}>{part}</Fragment>));
}

/** The system this browser runs on, to put the right file first. */
function guess(): Platform["id"] {
  const agent = navigator.userAgent;
  if (/Mac/i.test(agent) && !/iPhone|iPad/i.test(agent)) return "macos-arm";
  if (/Linux/i.test(agent) && !/Android/i.test(agent)) return "linux";
  return "windows";
}

const steps: { id: string; title: string; items: React.ReactNode[] }[] = [
  {
    id: "windows",
    title: "Windows",
    items: [
      "Copy the file to the church computer, for example on a USB drive, and double-click it.",
      <>If Windows says <strong>Windows protected your PC</strong>, press <strong>More info</strong>, then <strong>Run anyway</strong>. It says this because the file is not signed with a paid certificate.</>,
      <>Press <strong>Next</strong> and <strong>Install</strong>. No administrator password is needed.</>,
    ],
  },
  {
    id: "macos",
    title: "Mac",
    items: [
      <>Open the <strong>.dmg</strong> file and drag <strong>Nnwom</strong> into <strong>Applications</strong>.</>,
      <>The first time, <strong>right-click</strong> Nnwom, choose <strong>Open</strong>, then <strong>Open</strong> again. The Mac asks this because the app is not signed with a paid Apple account.</>,
      "The app window uses Chrome, Edge, Chromium or Brave. Without one it opens in your usual browser.",
    ],
  },
  {
    id: "linux",
    title: "Linux",
    items: [
      <>Unpack the <strong>.tar.gz</strong> file and run <code>./install.sh</code> inside it. Nnwom is added to your applications menu.</>,
      "Install Chrome, Chromium, Edge or Brave for the app window. Without one Nnwom opens in your usual browser.",
    ],
  },
];

export default function DownloadPage() {
  const mine = useMemo(guess, []);
  const first = platforms.find((p) => p.id === mine && p.ready) ?? platforms[0];
  return (
    <>
      <PageHead title="Download Nnwom" lead="For Windows, Mac and Linux laptops. Free." crumb="Download" />
      <div className="wrap pb-[120px]">
        <Reveal className="relative isolate grid items-center gap-8 overflow-clip rounded-card border border-rule bg-paper-2 p-16 max-lg:p-6 lg:grid-cols-[7fr_5fr]">
          <div aria-hidden="true" className="absolute -bottom-[60%] -right-[10%] -z-10 h-[140%] w-3/5 bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--color-heat-3)_38%,transparent),transparent)]" />
          <div>
            <h2 className="text-section">Version {VERSION}</h2>
            <p className="mt-4 max-w-[52ch] text-lead">968 gospel songs included, Twi songs in search, and a new Settings window.</p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Button href={fileUrl(first.file)}><DownloadIcon />Download for {first.label}</Button>
              <Button variant="ghost" onClick={() => document.getElementById("releases")?.scrollIntoView({ behavior: "smooth" })}>What is new</Button>
            </div>
          </div>
          <ul className="m-0 grid list-none gap-2 p-0 text-sm">
            {platforms.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-4 rounded-lg border border-rule bg-paper px-4 py-3">
                <span>
                  <span className="block text-ink">{p.label}</span>
                  <span className="block text-xs text-muted">{p.needs}</span>
                </span>
                {p.ready ? (
                  <a href={fileUrl(p.file)} className="shrink-0 text-ink hover:text-accent">Download</a>
                ) : (
                  <span className="shrink-0 text-muted">Coming soon</span>
                )}
              </li>
            ))}
          </ul>
        </Reveal>

        <div className="mt-24 text-ink-2 [&_li::marker]:text-accent [&_strong]:font-medium [&_strong]:text-ink">
          <Section id="before" title="Install it">
            <div className="grid gap-10 md:grid-cols-3">
              {steps.map((st) => (
                <div key={st.id}>
                  <h3 className="mb-3 text-lg text-ink">{st.title}</h3>
                  <ol className="m-0 grid list-decimal gap-2 pl-5">
                    {st.items.map((item, i) => <li key={i}>{item}</li>)}
                  </ol>
                </div>
              ))}
            </div>
            <p>To check a file, compare its SHA-256 checksum with the <code>.sha256</code> file beside it on the release page. On Windows: <code>certutil -hashfile Nnwom-Setup-{VERSION}.exe SHA256</code>, which should print <span className="break-all font-mono text-xs">{SHA256}</span>. Updating keeps your songs, and a copy of the database is saved before it changes.</p>
            <Note>Only run an installer you got from the project’s release page or from someone you trust.</Note>
          </Section>
        </div>

        <h2 id="releases" className="mb-6 mt-20 text-section">What is new</h2>
        <div>
          {releases.map((r) => (
            <Reveal as="article" key={r.version} className="grid gap-4 border-t border-rule py-10 md:grid-cols-[3fr_9fr] md:gap-16">
              <div>
                <h3 className="text-[2.441rem] leading-none">{r.version}</h3>
                <p className="mt-2 text-sm text-muted">{r.when}</p>
              </div>
              <div>
                {r.groups.map((g) => (
                  <Fragment key={g.title}>
                    <h4 className="mb-2 text-sm font-medium text-muted">{g.title}</h4>
                    <ul className="m-0 mb-6 grid max-w-[70ch] list-none gap-2 p-0">
                      {g.items.map((item) => (
                        <li key={item} className="relative pl-6 text-ink-2 before:absolute before:left-0 before:top-[0.7em] before:h-0.5 before:w-2.5 before:bg-accent">{bold(item)}</li>
                      ))}
                    </ul>
                  </Fragment>
                ))}
              </div>
            </Reveal>
          ))}
        </div>
        <p className="mt-10"><a href={`${REPO}/releases`} className="text-ink-2 hover:text-ink">Every release on GitHub</a></p>
      </div>
    </>
  );
}
