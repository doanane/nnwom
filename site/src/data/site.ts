export const REPO = "https://github.com/doanane/nnwom";
export const VERSION = "1.17.0";
export const SHA256 = "68f982bd7c41aa91fdb053bbdc6bc201e00b0048034cb470643f3575ef200407";
export const EXE_URL = `${REPO}/releases/download/v${VERSION}/Nnwom-Setup-${VERSION}.exe`;

export type ReleaseGroup = { title: string; items: string[] };
export type Release = { version: string; when: string; groups: ReleaseGroup[] };

/** Newest first. To publish a version, add an entry on top and update VERSION and SHA256 above. */
export const releases: Release[] = [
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
