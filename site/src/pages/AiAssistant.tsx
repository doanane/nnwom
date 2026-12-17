import type { ReactNode } from "react";
import { DocLayout, Figure, Note, PageHead, Section, Table, type TocItem } from "../components/Doc";
import { Reveal } from "../components/Reveal";

const toc: TocItem[] = [
  { id: "what", label: "What it does" },
  { id: "key", label: "Get a key" },
  { id: "paste", label: "Paste it in Nnwom" },
  { id: "use", label: "Use it" },
  { id: "song", label: "Find a song" },
  { id: "fix", label: "If it fails" },
];

type Provider = { name: string; badge?: string; note: string; steps: ReactNode[]; url: string };

const providers: Provider[] = [
  { name: "Google Gemini", badge: "Default", note: "Free allowance. Start here.", url: "https://aistudio.google.com/apikey", steps: ["Sign in with a Google account.", <>Press <strong>Create API key</strong>.</>, "Copy the key it shows."] },
  { name: "OpenAI", note: "Paid credit. ChatGPT is a different product with no key.", url: "https://platform.openai.com/api-keys", steps: ["Sign in and add credit under billing.", <>Press <strong>Create new secret key</strong>.</>, "Copy it now. It is shown once."] },
  { name: "Anthropic", note: "Paid credit.", url: "https://console.anthropic.com/settings/keys", steps: ["Sign in and add credit under billing.", <>Press <strong>Create Key</strong>.</>, "Copy it now."] },
  { name: "Groq and OpenRouter", note: "Both can be chosen in Nnwom.", url: "https://console.groq.com/keys", steps: ["Groq: sign in and create a key at the address below.", "OpenRouter: create one at openrouter.ai/keys.", "Copy the key."] },
];

function ProviderCard({ p, i }: { p: Provider; i: number }) {
  return (
    <Reveal delay={i % 2} className="rounded-well border border-rule bg-paper-2 p-6 transition-[translate,border-color] duration-500 ease-out hover:-translate-y-1 hover:border-[color-mix(in_oklab,var(--color-accent)_50%,transparent)]">
      <h3 className="mb-2 text-xl">
        {p.name}
        {p.badge && <span className="ml-2 inline-block rounded-full bg-accent px-3 py-0.5 align-[0.2em] font-sans text-xs font-medium text-accent-ink">{p.badge}</span>}
      </h3>
      <p className="text-ink-2">{p.note}</p>
      <ol className="!mt-3 text-sm">{p.steps.map((s, k) => <li key={k}>{s}</li>)}</ol>
      <p className="mt-4"><a href={p.url} className="text-ink">{p.url.replace("https://", "")}</a></p>
    </Reveal>
  );
}

export default function AiAssistant() {
  return (
    <>
      <PageHead title="Use the AI Assistant" lead="Get a key, paste it once, and the whole media team can use it. Nobody signs in." crumb="AI Assistant" />
      <DocLayout toc={toc}>
        <Section id="what" title="What it does">
          <p>The <strong>AI Assistant</strong> tab sits beside Presentations. It writes words already shaped for slides: short lines, a blank line between slides and no introductions. Choose <strong>Ask anything</strong>, <strong>Prayer topic</strong>, <strong>Scripture</strong>, <strong>Reword</strong>, <strong>Sermon point</strong>, <strong>Announcement</strong> or <strong>Songs</strong>.</p>
          <p>It needs the internet and a key from one AI service. The church pastes the key once.</p>
        </Section>

        <Section id="key" title="Get a key">
          <p>A key is a long private password from an AI service. Pick one. Google Gemini is the default and has a free allowance. OpenAI and Anthropic need paid credit before a key works.</p>
          <div className="grid gap-4 md:grid-cols-2">
            {providers.map((p, i) => <ProviderCard key={p.name} p={p} i={i} />)}
          </div>
          <Note>Never post a key in a chat, a photo or a screenshot. Anyone who has it can spend the church’s credit. If a key is shown by mistake, delete it at the service and create another.</Note>
        </Section>

        <Section id="paste" title="Paste it in Nnwom">
          <ol>
            <li>Open the <strong>AI Assistant</strong> tab.</li>
            <li>Choose the service in the list. Google Gemini is already chosen.</li>
            <li>Paste the key and press <strong>Save</strong>. The key is tested first and saved only if it works.</li>
          </ol>
          <Figure src="shots/assistant.webp" alt="The AI Assistant tab with its modes on the left and the service list, key box and Save button" caption="The AI Assistant tab before a key is saved: choose the service, paste the key, press Save." />
          <p>To change it later, press <strong>AI key</strong> in the tab, or open <strong>Settings</strong>, choose the service, paste the key and press <strong>Test the key</strong>. The saved key is shown there, so you can replace it. It stays on the laptop.</p>
        </Section>

        <Section id="use" title="Use it">
          <ol>
            <li>Choose what is needed on the left.</li>
            <li>Type the pastor’s words or a topic and press <kbd>Enter</kbd>. Use <kbd>Shift</kbd> + <kbd>Enter</kbd> for a new line. The slides appear as they are written, and follow-ups such as <em>shorter</em> work.</li>
            <li>Press <strong>Insert</strong>. A presentation is made, added to the schedule and shown in Preview. Double-click it in the schedule to go live.</li>
          </ol>
          <p><strong>Copy</strong> copies the text. The list beside Insert adds the slides to a presentation you already made.</p>
          <Note>Check scripture wording against a Bible before projecting. The assistant can be wrong.</Note>
        </Section>

        <Section id="song" title="Find a song">
          <p><strong>Find a song</strong> is not the AI. An AI cannot know the real words of a song and makes them up. Find a song searches the same lyrics sites as the Online tab and shows the real song.</p>
          <ol>
            <li>Type the title and singer, for example <code>Mo Piesie Esther</code>.</li>
            <li>Press <strong>Show now</strong> to put it on the screen, or <strong>Add to schedule</strong> to keep it.</li>
          </ol>
          <p>The assistant never writes out song lyrics. Songs mode suggests titles only.</p>
        </Section>

        <Section id="fix" title="If it fails">
          <Table head={["You see", "What to do"]} rows={[
            ["The key was not accepted", "Copy it again with no spaces, and check it is for the service chosen"],
            ["No credits remaining, or too many requests", "Add credit, wait a minute, or switch to Google Gemini"],
            ["Busy, or high demand", "Press send again. Nnwom already tries the next model"],
            ["Could not reach the service", "Check the internet. Saved songs still work"],
          ]} />
        </Section>
      </DocLayout>
    </>
  );
}
