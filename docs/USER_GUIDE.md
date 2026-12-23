# Nnwom user guide

Song lyrics, pictures and videos on the projector, for churches. It runs on one
Windows 10 or 11 laptop or desktop, and comes back to the same slide after a
power cut. Saved songs work without internet.

## 1. Install

1. Copy **`Nnwom-Setup-1.21.1.exe`** to the computer, for example on a USB drive.
2. Double-click it. If Windows says **Windows protected your PC**, press **More
   info**, then **Run anyway**. (Windows says this because the file is not signed
   with a paid certificate. Only run a copy you got from someone you trust.)
3. Press **Next** and **Install**. No administrator password is needed.
4. Open **Nnwom** from the desktop icon.
5. If Windows Firewall asks, choose **Private networks** and **Allow**. Without
   this, phones cannot use the remote.

Nothing else is needed: Python is inside. For listening with no internet, open
**Settings > Listening** and press **Download** once (about 145 MB, with internet). Until
then, Listen uses Edge speech, which needs internet.

Fifteen old public-domain hymns and spirituals are built in. Read their words
through once, because your church may sing a different version.

## 2. Every service

1. Connect the projector (HDMI).
2. Press **Windows key + P** and choose **Extend**. (Not "Duplicate".)
3. Open **Nnwom**.
4. Click **Live** (the colour bars, top right). If asked to manage windows on all your displays, choose
   **Allow**.
5. If the new window is not on the projector, drag it there, then
   **double-click it** (or press **F11**) for full screen.
6. To stop at the end, close the Nnwom windows. It ends by itself a few seconds
   later.

Also: plug in the charger, and set Windows **Settings > System > Power** so the
computer never sleeps.

## 3. The operator screen

```
 Menu:    File · Edit · Live · View · Help
 Toolbar: New Import Web Listen Type Timer | Stage Remote Settings
                                  ... Go Live | Logo Black Clear | Live
┌──────────────┬────────────────────────────┬────────────────────────────┐
│ Schedule     │ Preview                    │ Live                       │
│ songs and    │ numbered slides of the     │ numbered slides of what    │
│ media in     │ chosen song                │ is on the projector        │
│ order        │ Preview Output             │ Live Output  < >           │
├──────────────┴────────────────────────────┴────────────────────────────┤
│ Songs   Online   Media   Themes                                        │
└────────────────────────────────────────────────────────────────────────┘
```

You **choose** at the bottom, **check** it in Preview, then press **Go Live**.
Only Live reaches the projector. To hide Preview and make Live Output large, untick
**View > Preview panel**. The **Service log** is in the **File** menu.

| To do this | Do this |
|---|---|
| Look at a song, picture or video | Click it |
| Show it straight away | Double-click it |
| Show what is in Preview | **Go Live** on the toolbar, or press Enter |
| Jump within the live song | Click a slide on the Live side |
| Make the library bigger | Drag the handle above the tabs |

### Drag and drop

| Drag this | Onto this | What happens |
|---|---|---|
| A song, picture or video | Schedule | Added where you drop it |
| A song, picture, video or schedule row | Preview | Shown only to you |
| A song, picture, video or schedule row | Live | Shown on the projector at once |
| A picture or video | The small Preview screen | Becomes that song's background |
| A theme | Preview | That song uses the theme |
| Files from a Windows folder | Schedule | Added to the library and the schedule |
| Files from a Windows folder | Preview, Songs or Media | Added to the library |
| A schedule row | Another place in the schedule | Moved |

A blue box says what will happen before you let go.

### The Schedule

The songs, pictures and videos for one service, in order. Prepare it before
church.

- Add by dragging, or with the **⋯** options button of a song or media.
- Click to preview, double-click to show.
- The arrow beside a song opens its slides as small pictures.
- Tick the box when it is done; **×** removes it.
- Each day can have its own schedule; **+** makes another one.
- You can still show anything that is not in it.
- **Drag a picture or video from Media onto a song** (the middle of its row, which gets an
  outline) and it becomes that song's background. At the edge of a row it is added to the
  schedule instead.
- **File > Use this schedule again today** copies the schedule with its notes, ready to
  change. Nothing is marked as done.
- **Settings > General > Save the schedule automatically** keeps a copy a moment after
  each change. Turn it off to save only when you press Save.

**Saving a schedule.** A schedule is kept as you change it. **File > Save schedule as...**
(or **Save**, or `Ctrl+S`) opens the Windows *Save* box: choose a folder (a USB drive
works), and the file is saved as **`Name.nnwom`**. After that `Ctrl+S` saves to the same
file. A copy is also kept in Nnwom's data folder (`...\Nnwom\data\schedules`).

**Opening.** Double-click any `.nnwom` file (Nnwom was set up to open them), or use
**File > Open schedule > Browse...**.

If the schedule has changes that were not saved, Nnwom asks **"The current Schedule is
not saved. Would you like to save it now?"** with **Yes**, **No** and **Cancel**:

- when you choose **File > Exit**;
- before another schedule is started or chosen.

**Yes** opens the Save box; **No** leaves it unsaved (the schedule is still kept inside
Nnwom); **Cancel** goes back.

The window's own close button (the X) is different: Windows' browser engine shows its own
"Leave app?" box there and Nnwom cannot change it. **Leave** is safe: Nnwom saves a copy
of the schedule in its data folder first. Use **File > Exit** to get the Yes/No/Cancel box.

**Quick tour.** The first time Nnwom starts, a short welcome tour shows where
everything is. Open it again any time from **Help > Quick tour**.

**Right-click an item** in the Schedule for the usual EasyWorship menu: **Edit Item…**
(opens the song, or the presentation editor), **Edit Title…** and **Edit Note…** (these
belong to this place in the schedule only and do not change the song), **Move Item
Up / Down**, **Mark as done**, **Remove from Schedule**, **Expand All / Collapse All
Items** and **Refresh Thumbnails**.

### Sizing the panels

- **Drag** the line between Schedule, Preview and Live to make a panel wider.
- **Double-click** a line to fold the panel beside it away, and again to bring it back.
- The square button in a panel's header makes that panel fill the window; press it
  again to restore.
- The small picture menu in the Schedule, Preview and Live headers chooses how the lists
  are drawn: **Large**, **Medium**, **Small** or **Ledger view** (one compact line each).
- **View > Reset layout** goes back to the usual sizes. Your choices are remembered.

### Showing a picture or video

Double-click it (or drag it to Live). A video starts with sound. The Live side
then has **Pause**, **Restart**, **Sound**, **Repeat** and **Take off screen**.
`Space` also pauses and plays. Next and Previous wait while it is on screen, so a
clicker cannot skip past it. Clicking any slide brings the words back.

For sound, connect the laptop to the church speakers. If the projector window
says **Click this screen to turn the sound on**, click it once.

## 4. Keys

| Key | What it does |
|---|---|
| `Ctrl+K` or `/` | Search songs (`↑` `↓` choose, `Enter` show, `Shift+Enter` preview) |
| `Enter` | Go Live with the previewed slide |
| `→` `↓` `Space` `PageDown` | Next slide (`Space` pauses or plays a video) |
| `←` `↑` `PageUp` | Previous slide |
| `1` to `9`, `C` | Jump to a section; jump to the chorus |
| `G` | Logo screen on and off |
| `B` | Black screen on and off |
| `X` | Hide the words, keep the background |
| `F`, `M`, `L` | Search online, Listen, Live type |
| `Ctrl+Enter` (in search) | Search online for those words |
| `Alt+E` / `Alt+O` | Type ɛ / ɔ (add `Shift` for Ɛ Ɔ) |

Keys do nothing while you type in a box. A presentation clicker works too.

## 5. Adding songs

Search forgives missing special letters and spacing: `osoro` finds `ɔsɔro`,
`woye` finds `wo yɛ`, `y3da` finds `yɛda`.

The **Songs** search looks at titles, singers (Author), copyright and the words of
every saved song, and forgives spelling mistakes: `mercy chiwo` lists all the
Mercy Chinwo songs. Press the small arrow beside the magnifier to search only
**Title**, **Author**, **Copyright** or **Words**.

**Adding to the schedule.** **Double-click** a song to add it to the schedule (as in EasyWorship).
Press **Enter** in the search box to show it on the screen at once. In the **Online** window, double-click a result to show it in Preview. By default it is **not saved** until **Save** is pressed (the schedule holds only saved songs). Turn on **Keep songs found online when double-clicked** in **Settings** and a double-click saves it and adds it to the schedule.

**The song editor.** Press **Edit** (or **New**). Type the words on the left and the slide shows beside
them. The toolbar changes the font, size, **text colour**, bold, italic, capitals, shadow, alignment and
vertical position of *this song*; The words sit in a dashed **box** on the slide picture: **drag the box** to move the words, and drag a **handle** (the small squares) to make the box wider, narrower, taller or shorter. The words fit the box. The place is kept for the whole song. **Reset styles** goes back to the theme and the usual place. **Inspector** opens the title,
author, copyright, theme, lines per slide, outline and size. The Preview panel also has a text colour,
bold, italic and alignment row for the song being previewed.

**Sharing songs.** In the Songs tab, click one song, then **Ctrl+click** more (or **Shift+click**
for a range). Right-click, choose **Share songs as a file…**, and save the `.nnwomsongs` file. Send it
by WhatsApp, e-mail or a USB drive. On the other laptop, double-click the file (or press **Import** and
choose it) and every song is added; songs already there are skipped.

**Built-in backgrounds.** Nnwom comes with 14 looping videos and 7 pictures (**Media** tab, named
*Worship Motion 01…* and *Worship Still 01…*). Use them in **Settings > Themes**. Delete the ones you
do not want; they do not come back.

**From text or .lrc files on the laptop:** press **Import** on the toolbar, or drag the files onto the
song table or the Schedule. You can choose many at once. Without a `Title:` line,
the file name becomes the title. Save files in Notepad with **Encoding: UTF-8**
so that ɛ and ɔ are kept.

**Licensed lyrics:** most gospel songs are protected by copyright. A CCLI church
licence is the usual permission for showing them, and CCLI's SongSelect service
supplies lyrics you can save as text files and **Import**. Check the first one in
Preview.

**By typing:** **New song**, in this form:

```
Title: Name of the song
Artist: Who wrote it
Language: twi, english
Order: V1 C V2 C

[Verse 1]
First line
Second line

[Chorus]
Chorus line
```

Only `Title:` is required. Section names: Verse, Chorus, Pre-chorus, Bridge,
Vamp, Tag, Intro, Ending. `Order:` uses `V1`, `C`, `PC`, `B`, `VP`, `T`, `I`,
`E`. Without `[...]` headings, blank lines separate verses.

The **⋯** button under the table edits, exports (as a .txt file) or deletes the
chosen song. Right-clicking a song does the same.

## The Bible

The **Bible** tab puts scripture on the screen.

The tab has the list of Bibles on the left and every verse of the chosen Bible on the
right, as a long list you can scroll.

1. **Type the place.** Click the box at the top left and type the book, for example
   `luke`. Press **Tab**: the chapter is highlighted, type `5`. Press **Tab**: the verse
   is highlighted, type `3`. The list jumps to Luke 5:3 as you type. `jn`, `1 cor` and
   `ps` work for the book, and typing a number straight after the book moves on to the
   chapter. Up and Down move one verse.
2. **Or search the words.** Click the button beside the box once to switch to word search,
   then type `the lord is spirit`. The matching verses are listed.
3. Click a verse, or **Shift-click** to choose more (**Whole chapter** chooses them all).
   Double-click, or press **Enter** in the box, to put it on the projector.
   **Show** puts it live, **Preview** looks at it first, **Schedule** adds it to the
   service. You can also drag a verse into the schedule.

Each passage becomes a presentation named like `John 3:16-18 (KJV)`, with whole verses
cut into slides and the reference at the bottom. Asking again for the same verses updates
it instead of making a copy. The arrows move to the next or previous chapter.

**Fast.** Press **V** anywhere (or Live > Show a verse), type `jn 3 16`, and press
**Enter**. The words appear as you type. **Shift+Enter** previews, **Ctrl+Enter** adds it
to the schedule. With no place typed, a few words find the verse and the arrow keys
choose between the matches.

**Say it and it appears.** Press **Listen** at the bottom of the Bible tab (or turn on
*Show a Bible place when it is said* in Settings > Listening). When the pastor says
"Exodus chapter 5 verse 2", "John 316" or "Romans 8:28 to 30", the place appears in a
small box with **Show** and **Preview**. Say only "Psalm 23" and it offers verse 1. A book
said badly ("Galations") is still understood. If a line of scripture is quoted without
naming the place, the verses that match are listed to choose from. To show a named place
at once, turn off *Ask before showing it* in Settings > Listening. It uses the microphone
and speech engine chosen for Listen, and the Bible chosen in the Bible tab. Press Listen
again to stop.

**Your own Bibles.** Nnwom looks for EasyWorship `.ewb` files by itself the first time it
starts, and again when you press **Find on this computer** in the Bibles window. The table
can be sorted (click Reference or Scripture) and its columns pulled wider.

**Themes.** The Themes tab has Song, Scripture and Presentation lists. Right-click a theme
and choose *Make default* to say which one new songs, passages or presentations use.
In Media, right-click a picture or video and choose **Copy to Theme** to put it in one of
those themes.

**Look.** Right-click a theme in the Themes tab and choose **Use for scripture**. New
passages use it. To change one passage, drag a picture or video from Media onto it in the
schedule, just as with a song. The Themes tab can be sorted by name or by newest.

**More Bibles.** The **King James Version** and the **Bible in Basic English** come with
Nnwom (both public domain) and need no internet. Choose **More available...** at the end
of the Bible list to:

- read about a Bible and download it: click one in the list to see its full name, short
  name (such as ASNA), language, copyright and size, then press **Install**. Twi (Asante,
  Akuapem and others), Ewe, Dagbani and Hausa come from the Beblia project on GitHub
  (needs internet once). Click an installed Bible and press **Remove** to delete it, or
- **Import Bible files** from this laptop. Pick several at once. Nnwom reads Beblia and
  Zefania XML, JSON, text with a verse on each line (`John 3:16 For God so loved...`), and
  the newer EasyWorship `.ewb` files. Very old `.ewb` files (the first NIV, for example)
  are refused with a message.

A Bible you add stays on this laptop, can be removed again, and keeps letters such as
ɛ and ɔ. Modern translations (NIV, ESV and so on) belong to their publishers and are not
included with Nnwom. Import only the ones your church is licensed to use, and do not
pass the files on.

**Phone.** The **Bible** tab on the phone remote takes a place such as `john 3:16` and
puts it on the screen.

## Presentations (sermon notes)

The **Presentations** tab (beside Themes) makes slides for what is preached.

1. Press **+**, type a title and choose a template: **Sermon notes**, **Three
   points**, **Prayer points**, **Scripture study**, **Clean and light**, **Altar
   call** or **Blank**. Press the file button beside it to open a presentation file saved
   on another laptop.
2. The editor has the slides on the left, the slide in the middle and its settings on
   the right. Type the **words**, choose their **colour**, **size**, **alignment**
   and **position**; choose a **background** (colour or gradient, a **picture** or a
   **video** from the Media tab, darkened if you like; **Use this background on
   every slide** does what it says).
3. **Text boxes and shapes:** **Add text box** puts a box of words on the slide; drag it anywhere (onto a shape too), drag its corner to resize, **double-click to type**, and set its colour, size, bold and alignment. The slide's own words can be dragged the same way (**Put back in the middle** undoes it). Shapes: box, rounded box, circle, triangle, diamond, line, arrow, cross, star
   and heart. Drag one to move it, drag its corner to make it bigger, and change its
   fill, outline, see-through and turn. Delete removes it.
4. **Add** makes a slide like the one you are on, **Copy** duplicates it, and the
   arrows move it. A slide can have up to five lines.
5. **Save** (Ctrl+S) keeps it. If the presentation is on the projector, it **changes at
   once** as you save, so you can add the pastor's points as they are preached.
   **Show live** saves and puts the slide you are on on the projector. Closing asks
   if there are unsaved changes.

A presentation is added to the Schedule like a song (drag it, or right-click it), is shown
and moved with the usual keys, and works on the phone remote (words only; the phone
does not draw shapes). It is kept apart from your songs, so it never turns up in
song searches. **Save as a file** writes it to a file you can keep or open on another
laptop; a picture or video background is not inside the file, so choose it again there.

## 6. How the words look

Under Preview, for **one song**: lines per slide (1 to 4), text size (**−** /
**+**) and theme. The curved arrow goes back to the usual.

- **Themes** tab: click a theme's picture to use it for the previewed song. Its
  **⋯** button edits it (font, size, colour, bold, capitals, outline, position,
  background, slide fade, title and author) or makes it the default for all other
  songs.
- **Media** tab: **+** at the bottom adds pictures or videos (MP4 or WebM). A tile's
  **⋯** button shows it, schedules it, makes it the background of one song or of
  all songs, uses it as the logo, or deletes it. Background videos play silently
  and repeat. On an older laptop use videos of 720p or 1080p.
- **Settings:** the usual lines per slide, and the logo picture or church name.

**Timer** shows a countdown clock, for example "Service starts in 05:00". Showing a
slide ends it.

## 7. A song that is not saved yet

### The gospel library

About 970 gospel songs **come with Nnwom**: a new laptop has them the first time it
starts (it takes a minute or two in the background). Songs you already have are
left alone, and a song you delete does not come back.

Nnwom also comes with a list of 1,284 gospel songs and their singers (no lyrics).
It is used so that:

- **a spelling mistake** in a title or a singer's name still finds the song;
- online results are **gospel songs only**: a pop song with a few of the same
  words is never offered. A singer whose songs you have saved counts as gospel too;
- Listen can pick a title out of the singing.

**Settings > Song library > Download lyrics** saves the lyrics of those songs on
the laptop, and the Twi and English songs of **Gospel Ghana** (ghospel.org). It
takes a while, needs internet, and shows how far it has got; you can stop and carry
on later. Some songs have no lyrics online, and Nnwom says how many. After that, **a line of any of them finds the song**,
and Listen compares the singing with all of them, with no internet. Do this once,
before the service. Use it only if your church is licensed to show these songs.

When you search by a title, Nnwom also looks in Gospel Ghana, so **Akan (Twi)
songs** are found with their Twi words. The English lines printed under them on that
site are left out.

Gospel Ghana's website can refuse programs. When it does, Nnwom skips it without an
error, the lyrics download says so, and the other sites and the catalog still work. If
that happens, Twi songs can still be added with **Import** or typed with **New song**.

### Search

1. Press `F`, type the title, the singer, or **any line you remember from the
   song**, and press **Enter**. A line is searched in your saved songs, then
   online: Nnwom finds the song and **checks that its lyrics really contain your
   line** before showing it. Only gospel songs are shown.
   If a gospel song is not on the list, press **Show other songs**.
   Nnwom also reads eleven gospel lyrics websites (listed in the README) for the same words,
   and the result says which site it came from. **Lyricsify, Genius, Musixmatch and
   Letras refuse programs**, so Nnwom cannot read them. For a song from one of those,
   download the **.lrc** or copy the words into a **.txt** file and press **Import**
   (an .lrc file becomes a song with its title and singer, a new verse after each long pause).
2. **Your saved songs** are listed at once, with or without internet. Songs from
   the internet (free) are added when there is a connection.
3. Click a result and **read the words** to check it.
4. **Show**. To keep it, **Save**. A saved song works without internet from then
   on.

### Listen

1. Press `M` and allow the microphone.
2. Check the **microphone name** beside the level bar. The bar must move when there
   is singing. If it does not, choose another microphone in that list; Nnwom
   remembers it. For the laptop's own microphone, choose **Microphone Array**.
3. Let it hear 15 to 40 seconds. The words heard are shown with matching songs.
4. Choose, check, show, and save. Nothing is shown until you choose it.

Nnwom hears only what the microphone hears. To try it with a song played on the
same laptop, unplug headphones and play it through the speakers.

Two free engines (choose in **Settings**):

| Engine | Internet | Notes |
|---|---|---|
| **Whisper** (included) | Not needed to hear words | Runs on the computer. Used automatically |
| **Browser speech** | Needed | Only if chosen in Settings |

**Without internet** Listen still hears the words and finds songs **already saved**
on the laptop. It cannot fetch the words of a new song. Save your songs before the
service.

**What to expect.** Clear singing in English with light instruments works best.
A loud band is much harder; a cable from the mixer helps (choose it in the
microphone list). **Twi, Fante, Ga and Ewe singing is usually not
understood.** For those songs, save them in your library and search by a line you
remember.

### Automatic slides

Press **Auto** on the toolbar (or `A`) with a song on screen. The next slides come
**by themselves**, like synced lyrics. Press it again (or `A`) to stop.

**Start it when the song starts**, the moment the music or the leader begins. A clock
then follows the song, and the Live panel shows `Next in 6s`.

**Where the times come from.**
- **Synced timing** (best): for most songs the free lyrics service holds the time of
  every line of the recording. Nnwom finds it by itself the first time Auto is
  used on a song (internet needed), keeps it on the laptop, and matches it to your
  slides, whatever the lines per slide. Songs saved with **Settings > Song library
  > Download lyrics** already have it. The Live panel says *synced timing*.
- **Estimated timing**: with no internet or no timing found, Nnwom works it out from
  the words (about 1.2 seconds a line plus 0.6 of a second a word, with pauses at commas,
  full stops and verse ends, and a line is never under 3 seconds). It says *estimated timing*.

**Make sure every line is sung before the slide moves.** Slides never come early on
purpose: estimated times are generous, and a slide is left only when its time is up.
If a slide still moves too soon, set the seconds yourself:

- **Timing** (beside the countdown) opens a panel for the song on screen. What you set
  is **remembered for that song**.
  - **Slides move later by**: press **+** (half a second each time) until every
    line is sung before the slide changes. Press **−** if they are late.
  - **Time for each line**: for songs with no real timing, set the seconds a line
    takes (for example 6.0s). **Auto** works it out from the words again.
  - **Teach it**: the surest way for any song, including Twi songs. Put the first
    slide on screen, press **Teach it** as the music starts, sing the song and press
    **Next** as each new slide begins, then **Save it**. Nnwom keeps those moments, and
    Auto uses *your timing* from then on, even if you change the lines per slide.
  - **Reset** forgets everything for that song (the recording's timing is looked up
    again next time).
- **−5s and +5s** move the clock by 5 seconds, once, when things are out of line.
- With **Time and the singing** and a microphone, a slide is **not left until its
  last words have been heard** (it waits up to 5 seconds past its time, then moves).

**You are always right.**
- Change a slide by hand (Next, Previous, a click) and the clock moves to that
  slide's start. Nnwom also learns the song's pace from your presses, but only within
  a small range, so one early press cannot make it hurry.
- If the screen is behind the clock it **jumps to the right slide**, never back.
- **Sync** means "this slide's first line is being sung right now". Use it when the
  slide is right but the timing has drifted.
- **Pause** stops the clock (for a prayer or a repeated chorus); **Resume** carries on.
- It waits while the screen is **black**, shows the **logo**, a **countdown**, hidden
  words, a picture or video, or **Live typing**, and picks up where the song is.

**Move slides by** (Settings > Automatic slides): **Time** (the usual), **The
singing** (the microphone hears each slide sung), or **Time and the singing**. With a
microphone, a line under the Live screen shows what it heard. A phone playing into
**earphones** cannot be heard; play it out loud.

Up to **5 lines** can be put on a slide (**Settings**, or the Lines buttons under the
preview).

### AudD (optional, paid)

Everything works without it, and **nothing is sent to AudD on its own**. If a token
is entered in **Settings**, an **Ask AudD** button appears after a search or after
listening. Each press uses one request: it searches inside lyrics, or recognises
the recording just heard. Empty the box to remove the button.

### Date added, Select all and Send

At the right of the song list: **Added** shows only the songs added today, in the last
7 or 30 days or 3 months, or since a date you pick (newest first). **Select all** chooses
every song shown (up to 400) and **Send…** saves the chosen songs, or all shown when none
are chosen, as one `.nnwomsongs` file. Give the file to the sister church: opening it
there adds the songs.

### AI Assistant

The **AI Assistant** tab, beside Presentations, asks an AI for words already shaped
for slides. Nobody signs in: the church's **AI key** is pasted once and the whole
media team uses it. Choose the service (OpenAI/ChatGPT, Google Gemini, Anthropic,
Groq or OpenRouter), paste its key and press **Save**: the key is tested first and
is saved only if it works. To change it later (for example "no credits remaining"),
press **AI key…** in the tab, or use **Settings**: choose the service, paste the key
and press **Test the key**. Gemini has a free allowance; OpenAI needs paid credit.

**Find a song** is not the AI: an AI cannot know the real words of a song and makes
them up. It searches the same lyrics sites as the Online tab and shows the real song.
Type the title and singer (Ask anything also does this when the question says
"lyrics"). **Show now** puts it on the screen at once; **Add to schedule** keeps it.

1. Choose what is needed on the left: **Ask anything**, **Prayer topic**,
   **Scripture**, **Reword**, **Sermon point**, **Announcement** or **Songs**. Each
   one tells the AI how to write for the screen: short lines, a blank line between
   slides, no introductions.
2. Type the pastor's words or a topic and press **Enter** (**Shift+Enter** for a new
   line). The slides appear as they are written. Follow-ups such as "shorter" work.
3. **Insert** makes a presentation from the answer, puts it in the schedule and
   shows it in Preview: double-click it in the schedule to go live. The list beside
   it can add the slides to the end of a presentation already made instead.
   **Copy** copies the text.

Check scripture wording against a Bible before projecting; the AI can be wrong.
Song lyrics are never written out by it (they are protected). Songs mode suggests
titles only.

### Live type

For a song nobody has: press `L`, type a line, press **Enter** and it appears.
Enter on an empty line starts a new verse; `[Chorus]` starts a chorus. The song
is saved under **Drafts** to tidy up later.

### The lead singer's microphone only

Listening works better with one clear voice than with the whole band. On the
mixer, send **only that channel** to a spare **AUX** output (other channels at
zero, set to **PRE** if there is a switch). Connect AUX OUT to a **USB audio
interface** with a line input, and choose that interface in the microphone list
under **Listen**. Keep 48V phantom power off on the interface. Do not use the
laptop's headphone socket.

## 8. Other screens

**Stage screen for singers:** click **Stage** and drag the new window to a third screen, or
open `http://LAPTOP-ADDRESS:8000/stage` on a tablet on the same Wi-Fi.

**Phone remote:** click **Remote**, join the same Wi-Fi, scan the code and
type the PIN. The phone has four tabs:

- **Slides:** every slide of the song on screen, as small pictures down the left
  (like PowerPoint). **Tap any slide to jump to it.** Beside them are the current and
  next words and the **Previous**, **Next**, **Black**, **Clear** and **Logo** buttons.
- **Schedule:** today's schedule (or the latest). Tap a song, picture or video to put it
  on the projector. The one on screen is marked.
- **Songs:** type a title, singer or line (spelling mistakes are forgiven) and tap a
  result to show it.
- **Auto:** start or stop **automatic slides** on the laptop, **Pause**, **Sync**, and
  **−5s / +5s**, with what the laptop says it is doing.

The phone can only do these things; changing songs, settings or the schedule is done
on the laptop.

**OBS livestream:** add a **Browser** source with address
`http://localhost:8000/display?mode=overlay&transparent=1`, width `1920`,
height `1080`. Black, Clear, Logo and Countdown hide the overlay.

**File > Service log** shows which songs went on screen and when; it saves as a CSV
file.

## 9. When something goes wrong

| Problem | What to do |
|---|---|
| Nnwom does not open | Wait ten seconds and open it again. If it still fails, restart the computer |
| "Reconnecting…" stays on screen | Close all Nnwom windows and open Nnwom again |
| Power cut or crash | Open Nnwom, press **Live**. The same screen comes back |
| "Could not reach the internet" | Saved songs, themes, media and live type still work |
| Listen: "No sound from..." | Choose another microphone in the list beside the level bar |
| A video stutters | Use a smaller video (720p) |
| A video has no sound | Check the **Sound** button on the Live side and the computer's volume |
| Phone cannot open the remote | Same Wi-Fi? Try the other addresses; allow Nnwom on private networks in the firewall; or use a phone hotspot |
| The projector shows the operator screen | Windows key + P > **Extend** |

## 10. Backing up, moving and updating

Your songs, schedules, themes, pictures and videos are in one folder. Open it
from the Start menu: **Nnwom songs and backups**, then the `data` folder.

- **Back up:** close Nnwom, then copy the `data` folder to a USB drive.
- **Move to another computer:** install Nnwom there, open and close it once,
  then replace its `data` folder with yours.
- **Update:** when a newer Nnwom is out, a box offers **Install Update**, **Remind Me
  Later** or **Skip This Version**. Install Update downloads the Setup file; close Nnwom and
  run it. Your songs are kept, and a copy of the
  database is saved in `data\backups` before it changes.
- **Remove:** Windows **Settings > Apps > Nnwom > Uninstall**. The songs folder
  stays.

**If you used Nnwom from this folder before** (with `start.bat`): install the app,
close Nnwom, then double-click **`copy-my-songs-to-app.bat`** once.

## 11. Privacy, permission and who can do what

Only the laptop can edit songs and settings. Other devices on the Wi-Fi can view
the display and stage screens, and change slides only with the PIN.

Goes to the internet only when you use these:

- **Search online:** the words typed, to lrclib.net (and AudD with a token).
- **Auto slides:** the song's title and singer, to lrclib.net, to get the time of
  each line (once per song).
- **Search by a line:** the line typed, to DuckDuckGo (to learn which song it is
  from), then the song's name to lrclib.net. No account.
- **Download lyrics:** the titles and singers in the gospel list, one at a time,
  to lrclib.net, and the Gospel Ghana song pages from ghospel.org.
- **Updates:** Nnwom asks GitHub which version is the newest (nothing about the church
  is sent). Turn it off in **Settings > Updates**.
- **AI Assistant:** what is typed in that tab, and the last few answers, to the AI
  service chosen in Settings (OpenAI, Google, Anthropic, Groq or OpenRouter).
- **Listen:** words heard, to the same services. With Chrome speech the sound
  goes to Google (Microsoft in Edge); with Whisper it stays on the laptop. With
  an AudD token a 12-second clip goes to AudD.

Most songs are protected by copyright. Finding lyrics online does not give
permission to project or livestream them. Ask your leaders about a licence (for
example from CCLI). Use only pictures and videos you are allowed to use.

## Building and changing Nnwom

See [DEVELOPERS.md](DEVELOPERS.md). The project brief and its decisions
log are in [PROJECT_BRIEF.md](PROJECT_BRIEF.md).
