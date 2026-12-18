import { Link } from "react-router-dom";
import { Button } from "../components/Button";
import { Phone } from "../components/Devices";
import { asset } from "../lib/assets";
import { DocLayout, Figure, Note, PageHead, Section, Table, type TocItem } from "../components/Doc";
import { VERSION } from "../data/site";

const toc: TocItem[] = [
  { id: "install", label: "Install" },
  { id: "connect", label: "Connect the projector" },
  { id: "first", label: "Show a first song" },
  { id: "auto", label: "Slides by themselves" },
  { id: "phone", label: "Phone remote" },
  { id: "after", label: "Before you leave" },
];

export default function QuickStart() {
  return (
    <>
      <PageHead title="Quick start" lead="From the installer to the first song on the projector." crumb="Quick start" />
      <DocLayout toc={toc}>
        <Section id="install" title="Install">
          <ol>
            <li>Download <Link to="/download" className="text-ink underline">Nnwom-Setup-{VERSION}.exe</Link> and copy it to the computer.</li>
            <li>Double-click it. If Windows says <strong>Windows protected your PC</strong>, press <strong>More info</strong>, then <strong>Run anyway</strong>.</li>
            <li>Press <strong>Next</strong> and <strong>Install</strong>, then open <strong>Nnwom</strong> from the desktop icon.</li>
            <li>If Windows Firewall asks, choose <strong>Private networks</strong> and <strong>Allow</strong>. Without this, phones cannot use the remote.</li>
          </ol>
          <Note>Fifteen old public-domain hymns and spirituals are built in. Read their words once, because your church may sing a different version.</Note>
        </Section>

        <Section id="connect" title="Connect the projector">
          <ol>
            <li>Plug in the projector (HDMI).</li>
            <li>On Windows press <kbd>Windows</kbd> + <kbd>P</kbd> and choose <strong>Extend</strong>, not Duplicate. On a Mac or Linux, turn mirroring off in the display settings.</li>
            <li>In Nnwom, click <strong>Live</strong>, the colour bars at the top right. If asked to manage windows on all your displays, choose <strong>Allow</strong>.</li>
            <li>If the new window is not on the projector, drag it there, then double-click it or press <kbd>F11</kbd> for full screen.</li>
          </ol>
          <p>Also plug in the charger, and set Windows <strong>Settings, System, Power</strong> so the computer never sleeps.</p>
        </Section>

        <Section id="first" title="Show a first song">
          <p>You <strong>choose</strong> at the bottom, <strong>check</strong> it in Preview, then press <strong>Go Live</strong>. Only Live reaches the projector.</p>
          <Figure src="shots/operator.webp" alt="The Nnwom operator screen: schedule on the left, Preview in the middle, Live on the right, songs at the bottom" caption="Schedule on the left, Preview in the middle, Live on the right, and the song list along the bottom." />
          <Table head={["To do this", "Do this"]} rows={[
            ["Look at a song", "Click it"],
            ["Show it straight away", "Double-click it"],
            ["Show what is in Preview", <>Go Live, or press <kbd>Enter</kbd></>],
            ["Jump within the live song", "Click a slide on the Live side"],
            ["Find a song you do not have", "Open the Online tab, type the title or a line, and double-click the result"],
          ]} />
        </Section>

        <Section id="auto" title="Slides by themselves">
          <p>Press <strong>Auto</strong> when the song starts. Nnwom finds the time of every line of the recording once, keeps it on the laptop and moves the slides. Every line is sung before the slide moves. You can take over at any moment.</p>
        </Section>

        <Section id="phone" title="Phone remote">
          <ol>
            <li>Put the phone on the same Wi-Fi as the laptop.</li>
            <li>In Nnwom, press <strong>Remote</strong> on the toolbar and open the address it shows.</li>
          </ol>
          <div className="flex max-w-[560px] items-start gap-6">
            <Phone kind="ios" className="w-1/2" src={asset("shots/remote-ios.webp")} alt="The phone remote on an iPhone" />
            <Phone kind="android" className="mt-6 w-1/2" src={asset("shots/remote-android.webp")} alt="The phone remote on an Android phone" />
          </div>
          <p>If the phone cannot open it, try the other addresses, allow Nnwom on private networks in the firewall, or use a phone hotspot.</p>
        </Section>

        <Section id="after" title="Before you leave">
          <p>Close the Nnwom windows. It ends by itself a few seconds later. Your songs, schedules, themes, pictures and videos stay in one folder: from the Start menu open <strong>Nnwom songs and backups</strong>, then the <code>data</code> folder. Copy it to a USB drive to back up.</p>
          <div className="mt-2 flex flex-wrap gap-3">
            <Button to="/ai-assistant">Set up the AI Assistant</Button>
            <Button to="/support" variant="ghost">Get help</Button>
          </div>
        </Section>
      </DocLayout>
    </>
  );
}
