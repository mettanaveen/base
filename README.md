# Base Desk 0.2.11

One black and white desk in Obsidian for notebooks, drawings, reading, meetings, tasks, projects and AI. It needs Obsidian 1.13 or newer.

FineNotes (notebooks, pen, PDF markup), Excalidraw (boards), TaskNotes (repeats, reminders, time), Git and GSync are inside it, complete. You do not need them as separate plugins. Git and GSync stay off until you turn them on in Settings, Base Desk.

## Install

Step by step, for every device: [STEPS.md](STEPS.md).

Works on iPad, iPhone, Android phones and tablets, Windows, Mac and Linux. Android has been tested in simulation only; reports are welcome.

1. Back up your vault.
2. **[Download base-desk.zip](https://github.com/mettanaveen/base/raw/main/download/base-desk.zip)** and unzip it. You get a folder named `base-desk`.
3. Put that folder in your vault, under `.obsidian/plugins/`. Make the `plugins` folder if it is not there.
   - **Computer:** `.obsidian` is a hidden folder; turn on hidden files to see it.
   - **Android:** turn on "Show hidden files" in the file app. The vault must be in device storage, not app storage.
   - **iPad and iPhone:** the Files app does not show `.obsidian`. Let your sync bring the folder, or use the free app iSH: put the unzipped `base-desk` folder in your vault, then run `mkdir -p /mnt/v`, `mount -t ios . /mnt/v` (choose your vault), `cd /mnt/v`, `mkdir -p .obsidian/plugins`, `cp -r base-desk .obsidian/plugins/` and `rm -r base-desk`.
4. Close Obsidian fully and open it again. In Settings, Community plugins, turn on **Base Desk**.
5. If you have FineNotes, Excalidraw, TaskNotes or Git as separate plugins, turn them **off**, but do not uninstall them: that would delete the pens and settings Base Desk goes on using.

Turn off your other plugins one at a time if they add clutter. Keep the one that does your sync.

## Where things are

| | |
|---|---|
| Home | Write, today, and the last things you worked on. The sliders button adds Calendar, Projects, Paper, Reading, Meetings or Quick tools. |
| Paper | Notebooks and drawings |
| Daily | Month, events on the right, To-Do, Tasks, Notes and Logs below |
| Meetings | Record, write, cards, transcript, summary, tasks |
| Reading | PDFs and notebooks made from them |
| Projects | Tasks as a list or a board, projects inside projects, cards, pages, plan, history |
| Library | All files |
| Inbox | What still needs a place |

The left bar stays beside typed pages, PDFs and the web. Notebooks and drawings have their own tools there.

Tasks and cards can be typed or written with the pen. The pen button is at the end of each line.

## Calendar

Settings, Base Desk, Calendar.

- **Apple:** your Apple Account email and an app-specific password (account.apple.com, Sign-In and Security). Your events show in Daily. Any other CalDAV calendar works too.
- **Google:** sign in (through TaskNotes' server, calendar.tasknotes.dev), or paste the calendar's "Secret address in iCal format" to only see it.
- **Send my tasks and meetings:** turn it on for one device only. A task you move in Apple Calendar moves here too. Done or deleted ones leave the calendar.

## Where what you add to a PDF is kept

The PDF stays as it is. Pen, side notes, footnotes, side paper and voice notes go in one hidden place for each book, "Kept with PDFs". Library does not show it. Recordings are in Recordings. A meeting's transcript is in the meeting.

## Without internet

Settings, Base Desk, Languages: dictionary, speech to text (Whisper), handwriting to text and translation. Download once on each device.

## Small windows

Ask AI, Translate, Web and Dictionary open as small windows over the page. Move one by its top bar, size it from its corner, fold it, or fill the screen. On a phone they come up from the bottom. AI and Web can also open as a page.

Select words and one small bar appears just above them. On a tablet or phone, drag the two black ends to take more or fewer words. While you type on a tablet, the bar is across the top of the page and also has Bold, Italic, Highlight and so on. Notebooks keep FineNotes' own bar.

- Translate works on this device after one download for each pair of languages, or with your AI.
- Web is a full browser on a computer. On a tablet, sites that refuse small windows are shown as plain words, with a button for the full page.

## History

Every change on a project is noted: when, what and where. Open an entry to see the lines that came and went, or to bring that version back. It starts on the day you install this. Handwriting is noted by page and time; old versions of handwriting can't be brought back.

## Updating

**All tools, Update Base Desk** (also in Settings, Base Desk, Files). Choose **From GitHub**, or **From a file** and pick the zip. It goes straight into the plugin's folder, so nothing is unzipped among your notes. If something goes wrong, the old version is put back. It never updates by itself.

## Recordings

- **Meetings** never record by themselves. Make one for notes and tasks, and tap **Start recording** on its page only if you want sound.
- **PDFs, notebooks and notes:** the microphone in the tool column. A dot on it means there are recordings; tap it, then **All recordings here**. The ••• menu of the file in Library has **Recordings** too.
- **All tools, Recordings** has every recording, with the page it was made on. **Open** or **Go to page** takes you there.

## Writing on a PDF

- **Select text** (the letter A with a cursor) works while you write on a PDF: tap a word, or draw across words with the Pencil or the mouse. A finger moves the page. **Done** gives you your pen back.
- **More, Layers:** make layers on a page, tap one to write on it, and use the eye to show or hide it. Tap the layer you are on again to rename or lock it, hold one to delete it. Each page has its own layers.

## Hiding and cleaning up

- The ••• menu of a folder in Library has **Hide folder**, **Delete folder and everything in it** and **Delete folder, keep the files**. A single file has **Hide** too. Hiding changes nothing in the file, and tasks and projects inside go on as before.
- **2 hidden** at the top of Library shows hidden things again.
- **All tools, Storage and clean-up** finds old Base Desk downloads, empty folders, and notes and drawings with nothing in them, and lists what is hidden.
- The same window shows the space used by PDFs, recordings, pictures, notebooks and drawings. Tap one for its biggest files. Trash and the offline downloads (speech, translation, dictionary) are listed with their size and can be cleared.
- Voice is recorded in speech quality, about 29 MB an hour.
- Unzipped Base Desk downloads are hidden by themselves. AI chats are in AI chat, and in Library when you search.
- A note, notebook, drawing or meeting that you make here and leave without a word or a line goes to Trash by itself. A meeting planned for later stays.
- What you delete goes to Trash as one thing and can be put back.

## Working with someone

Add people to a project and give them tasks. They see it themselves only if they open the same vault through a shared sync. Without that, tap a name and send them their tasks as a message.

## From your phone

- Claude: use the `save-to-inbox` skill that comes with this.
- Siri or Shortcuts: "Dictate Text", then "Open URL" `obsidian://base-desk?text=` followed by the dictated text (use "URL Encode" on it first).

## Privacy

AI keys stay in this device's keychain. Nothing is sent until you press a button, and then only to the service you chose. The dictionary is downloaded once and works offline.

## Licences

Base Desk is AGPL-3.0 (see `LICENSE`), because it contains:

- FineNotes 3.1.0 by Joost, GPL-3.0-or-later (early versions MIT): https://github.com/Joost-8/FineNotes/tree/3.1.0
- Excalidraw for Obsidian 2.30.1 by Zsolt Viczian, AGPL-3.0: https://github.com/zsviczian/obsidian-excalidraw-plugin/tree/2.30.1
- TaskNotes 5.2.0 by Callum Alpass, MIT: https://github.com/callumalpass/tasknotes/tree/5.2.0
- Git 2.45.0 by Vinzent, MIT: https://github.com/Vinzent03/obsidian-git/tree/2.45.0
- GSync 1.1.6 by dg0988, MIT: https://github.com/dg0988/ObsidianGSync/tree/1.1.6
- ical.js, MPL-2.0: https://github.com/kewisch/ical.js
- Ubuntu font, Ubuntu Font Licence

The dictionary is Wordset, CC BY-SA 4.0: https://github.com/wordset/wordset-dictionary. It is downloaded from there and is not part of this plugin. The licence texts are in `licenses`.

The five plugins in `engines` are the authors' own release files, unchanged. Their full source is at the links above. Base Desk's own source is in `src` (in the download: `source/src`). To build it: `npm ci`, then `npm run build`.

Base Desk is not made or endorsed by Obsidian or by the authors of these plugins. Please report problems with Base Desk here, not to them.

## Areas and related pages

- **Areas** are a level above projects. Projects, **New area** adds one. On a project's ... menu, **Area** puts it in one; smaller projects and pages follow. The ... on an area renames, moves or removes it. Removing an area keeps its projects.
- **Related pages**: the two rings at the foot of a page (on a phone also under More). It lists pages from other areas that share uncommon words with this one, and says which. Nothing is linked until you tap the link. It works on your device, without AI.
- It reads typed words, titles and side notes. It does not read the printed text inside a PDF, or handwriting that was not turned into text. **Not related** is remembered on that device only.
- The order of your areas is in `Base/Areas.md`; links are in the page's `related` property. A PDF is never changed: its link is kept in its hidden page.
- A PDF opens on the page where you stopped, and Library shows how far you are (`3 / 157 · 1%`). This is kept on each device.
- **Lasso** on the meeting page: draw around your writing, then drag it, copy it or delete it.
