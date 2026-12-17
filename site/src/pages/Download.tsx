import { Fragment } from "react";
import { Button } from "../components/Button";
import { Note, PageHead, Section } from "../components/Doc";
import { Reveal } from "../components/Reveal";
import { Download as DownloadIcon } from "../components/icons";
import { EXE_URL, REPO, SHA256, VERSION, releases } from "../data/site";

/** Turns **text** into bold text. */
function bold(text: string) {
  return text.split("**").map((part, i) => (i % 2 ? <strong key={i} className="font-medium text-ink">{part}</strong> : <Fragment key={i}>{part}</Fragment>));
}

export default function DownloadPage() {
  return (
    <>
      <PageHead title="Download Nnwom" lead="The installer for Windows 10 and 11. Free." crumb="Download" />
      <div className="wrap pb-[120px]">
        <Reveal className="relative isolate grid items-center gap-8 overflow-clip rounded-card border border-rule bg-paper-2 p-16 max-lg:p-6 lg:grid-cols-[7fr_5fr]">
          <div aria-hidden="true" className="absolute -bottom-[60%] -right-[10%] -z-10 h-[140%] w-3/5 bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--color-heat-3)_38%,transparent),transparent)]" />
          <div>
            <h2 className="text-section">Version {VERSION}</h2>
            <p className="mt-4 max-w-[52ch] text-lead">Find a song, filter by date added and send songs to a sister church.</p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Button href={EXE_URL}><DownloadIcon />Download Nnwom-Setup-{VERSION}.exe</Button>
              <Button variant="ghost" onClick={() => document.getElementById("releases")?.scrollIntoView({ behavior: "smooth" })}>What is new</Button>
            </div>
          </div>
          <dl className="m-0 grid gap-1 text-sm">
            <dt className="text-muted">For</dt><dd className="m-0 mb-3 text-ink-2">Windows 10 and 11</dd>
            <dt className="text-muted">Price</dt><dd className="m-0 mb-3 text-ink-2">Free</dd>
            <dt className="text-muted">Checksum (SHA-256)</dt><dd className="m-0 break-all font-mono text-xs text-ink-2">{SHA256}</dd>
          </dl>
        </Reveal>

        <div className="mt-24 text-ink-2 [&_li::marker]:text-accent [&_strong]:font-medium [&_strong]:text-ink">
          <Section id="before" title="Before you install">
            <ol className="m-0 grid max-w-[65ch] list-decimal gap-2 pl-5">
              <li>Copy the file to the church computer, for example on a USB drive.</li>
              <li>Double-click it. If Windows says <strong>Windows protected your PC</strong>, press <strong>More info</strong>, then <strong>Run anyway</strong>. Windows says this because the file is not signed with a paid certificate.</li>
              <li>Press <strong>Next</strong> and <strong>Install</strong>. No administrator password is needed.</li>
            </ol>
            <p>To check the file, run <code>certutil -hashfile Nnwom-Setup-{VERSION}.exe SHA256</code> in a Command Prompt. It should print the checksum above. Updating keeps your songs, and a copy of the database is saved before it changes.</p>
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
