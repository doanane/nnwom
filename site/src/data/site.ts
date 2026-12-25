export const REPO = "https://github.com/doanane/nnwom";
export const VERSION = "1.21.1";
export const SHA256 = "2f95a35929ec2897362e9ad3ebcea9633517a8073f0a7f4fafe3ba87e6c4cda0";
export const EXE_URL = `${REPO}/releases/download/v${VERSION}/Nnwom-Setup-${VERSION}.exe`;

export type Platform = {
  id: "windows" | "macos-arm" | "macos-intel" | "linux";
  system: "Windows" | "macOS" | "Linux";
  label: string;
  needs: string;
  file: string;
  /** Set to true once the file is attached to the release for VERSION. */
  ready: boolean;
};

export const platforms: Platform[] = [
  { id: "windows", system: "Windows", label: "Windows 10 and 11", needs: "Windows 10 or 11, 64-bit", file: `Nnwom-Setup-${VERSION}.exe`, ready: true },
  { id: "macos-arm", system: "macOS", label: "Mac with Apple silicon", needs: "macOS 11 or newer, M1 and later", file: `Nnwom-${VERSION}-macos-arm64.dmg`, ready: false },
  { id: "macos-intel", system: "macOS", label: "Mac with an Intel chip", needs: "macOS 11 or newer", file: `Nnwom-${VERSION}-macos-x64.dmg`, ready: true },
  { id: "linux", system: "Linux", label: "Linux", needs: "64-bit Linux with Chrome, Chromium, Edge or Brave", file: `Nnwom-${VERSION}-linux-x64.tar.gz`, ready: true },
];

export const fileUrl = (file: string) => `${REPO}/releases/download/v${VERSION}/${file}`;

export type ReleaseGroup = { title: string; items: string[] };
export type Release = { version: string; when: string; groups: ReleaseGroup[] };

/** Newest first. To publish a version, add an entry on top and update VERSION and SHA256 above. */
export const releases: Release[] = [
  {
    version: "1.21.1",
    when: "December 2026",
    groups: [
      {
        title: "New",
        items: [
          "Say a book and chapter, even badly, and the Bible tab opens on that chapter with verse 1 chosen.",
          "Scripture themes are edited on a Master slide with a toolbar, and the words can be dragged.",
          "Right-click menus in the Bible table, the Themes list and the schedule.",
          "OK, Apply and Cancel in the song, presentation and theme editors.",
        ],
      },
      {
        title: "Fixed",
        items: [
          "A Bible passage keeps its scripture theme when its presentation is opened for editing.",
          "The schedule thumbnail shows the words as well as the background.",
          "Listen is off when the app starts, and its button is blue, not red.",
        ],
      },
    ],
  },
  {
    version: "1.21.0",
    when: "December 2026",
    groups: [
      {
        title: "New",
        items: [
          "Say Exodus chapter 5 verse 2 and the verse appears on the screen.",
          "Your EasyWorship Bibles are found and added for you, and many Bibles stay fast.",
          "A Bible table you can widen and sort, like EasyWorship's.",
          "Song, Scripture and Presentation themes, each with its own default.",
          "Right-click media and choose Copy to Theme.",
        ],
      },
    ],
  },
  {
    version: "1.20.0",
    when: "December 2026",
    groups: [
      {
        title: "New",
        items: [
          "More Bibles: download Twi, Ewe, Dagbani and Hausa, or import your own file.",
          "Press V, type jn 3 16, press Enter, and the verse is on the screen.",
          "A Bible tab on the phone remote.",
          "Drag a verse into the schedule, then drag a picture onto it for a background.",
          "Choose a scripture theme. Themes can be sorted.",
          "Crisper text over pictures.",
        ],
      },
    ],
  },
  {
    version: "1.19.0",
    when: "December 2026",
    groups: [
      {
        title: "New",
        items: [
          "A Bible tab with the King James Version and the Bible in Basic English. Type john 3:16, or search by words, then show it.",
          "Use this schedule again today, in the File menu.",
          "Gospel Ghana now refuses programs, so Nnwom skips it and says so in the lyrics download.",
        ],
      },
    ],
  },
  {
    version: "1.18.4",
    when: "December 2026",
    groups: [
      {
        title: "New",
        items: [
          "A much smaller download. The speech model for offline listening is fetched once from Settings > Listening, with a progress bar. Everything else is still included.",
        ],
      },
    ],
  },
  {
    version: "1.18.3",
    when: "December 2026",
    groups: [
      {
        title: "New",
        items: [
          "Drag a picture or video onto a song in the schedule and it becomes that song's background.",
          "The logo box in Settings opens your file explorer, and Media has an Import button.",
          "A search box in Settings lists every setting that matches.",
        ],
      },
      {
        title: "Fixed",
        items: [
          "Pictures in Themes and Presentations no longer overlap.",
          "The new-version box appears reliably when Nnwom opens.",
        ],
      },
    ],
  },
  {
    version: "1.18.2",
    when: "December 2026",
    groups: [
      {
        title: "New",
        items: [
          "A Settings switch to save the schedule automatically. Off means nothing is saved until you press Save.",
          "Settings now has coloured icons, a search box and pages like ProPresenter's, including Network and Integrations.",
          "A Help menu with Getting Started, Check for Updates and About, and Options in the Edit menu.",
        ],
      },
    ],
  },
  {
    version: "1.18.1",
    when: "December 2026",
    groups: [
      {
        title: "New",
        items: [
          "968 gospel songs come with Nnwom, so a new laptop starts with a full library.",
          "Searching a title also looks in Gospel Ghana, so Twi (Akan) songs are found with their Twi words.",
          "A new Settings window: sections on the left, and Save and Cancel always in view. Boxes can be dragged by their title.",
          "When a newer Nnwom is out, a box offers Install Update, Remind Me Later or Skip This Version.",
        ],
      },
      {
        title: "Fixed",
        items: [
          "Download lyrics shows how far it has got and how many songs it added, and also downloads the Gospel Ghana songs.",
        ],
      },
    ],
  },
  {
    version: "1.18.0",
    when: "December 2026",
    groups: [
      {
        title: "New",
        items: [
          "The operator screen is rebuilt. It looks and works the same, and is easier for us to keep improving.",
          "If something misbehaves, the earlier screen is still there at **/operator-classic**.",
        ],
      },
    ],
  },
  {
    version: "1.17.1",
    when: "December 2026",
    groups: [
      {
        title: "Better",
        items: [
          "The phone remote, stage screen and projector are rebuilt, and look and behave as before.",
          "Nnwom can now be built for macOS and Linux as well as Windows.",
        ],
      },
    ],
  },
  {
    version: "1.17.0",
    when: "December 2026",
    groups: [
      {
        title: "New",
        items: [
          "**Find a song** in the AI Assistant: type the title and singer and get the real song from the lyrics sites. **Show now** puts it on the screen at once.",
          "**Added** filter in the Songs tab: today, the last 7 or 30 days, 3 months, or since a date. Newest first.",
          "**Select all** and **Send**: save the chosen songs as one file for a sister church.",
        ],
      },
      {
        title: "Better",
        items: [
          "The assistant remembers which Google model works for your key, so answers start sooner after the app opens.",
          "Failures say the real reason instead of a general message.",
        ],
      },
    ],
  },
  {
    version: "1.16",
    when: "Versions 1.16.0 to 1.16.8",
    groups: [
      {
        title: "New",
        items: [
          "**AI Assistant** tab beside Presentations, with Ask anything, Prayer topic, Scripture, Reword, Sermon point, Announcement and Songs.",
          "Choose **Google Gemini**, OpenAI, Anthropic, Groq or OpenRouter, and test the key before it is saved.",
          "**Insert** turns an answer into a presentation, adds it to the schedule and shows it in Preview.",
          "Setting **auto save online**: choose whether a double-click on an online result saves the song. Off by default.",
        ],
      },
      {
        title: "Fixed",
        items: [
          "The **AI key** button opens with the saved key, not an empty box.",
          "**All presentations** reloads the list when pressed.",
          "Answers stream in as they are written, and long answers no longer overlap the layout.",
        ],
      },
    ],
  },
  {
    version: "1.13 to 1.15",
    when: "Versions 1.13.0 to 1.15.1",
    groups: [
      {
        title: "New",
        items: [
          "**Sync with a recording**, and recognition from the sound of a recording you gave Nnwom, like Shazam.",
          "**Word-by-word highlight** with a colour you choose.",
          "Eleven gospel lyrics sites searched at once.",
          "Drag a picture or video onto a song to make it the song’s background.",
          "Double-click an online result to put it in Preview.",
          "An **Artist** line in the song template.",
        ],
      },
      {
        title: "Better",
        items: ["The **Live** button now toggles.", "The projector window closes when Nnwom closes."],
      },
    ],
  },
];
