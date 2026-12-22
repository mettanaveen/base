# Base Desk, everything in detail

Start with the [README](README.md). Syncing is in [SYNC.md](SYNC.md).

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

A message appears when a new version is out (Settings, Base Desk, Parts turns that off). **All tools, Update Base Desk** (also in Settings, Base Desk, Files). Choose **From GitHub**, or **From a file** and pick the zip. It goes straight into the plugin's folder, so nothing is unzipped among your notes. If something goes wrong, the old version is put back. It never updates by itself.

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

The five plugins in `engines` are the authors' own release files, unchanged except two: GSync (faster, big files in pieces, see `licenses/GSync-MIT.txt`) and one message text in FineNotes. Their full source is at the links above. Base Desk's own source is in `src` (in the download: `source/src`). To build it: `npm ci`, then `npm run build`.

Base Desk is not made or endorsed by Obsidian or by the authors of these plugins. Please report problems with Base Desk here, not to them.

## Areas and related pages

- **Areas** are a level above projects. Projects, **New area** adds one. On a project's ... menu, **Area** puts it in one; smaller projects and pages follow. The ... on an area renames, moves or removes it. Removing an area keeps its projects.
- **Related pages**: the two rings at the foot of a page (on a phone also under More). It lists pages from other areas that share uncommon words with this one, and says which. Nothing is linked until you tap the link. It works on your device, without AI.
- It reads typed words, titles and side notes. It does not read the printed text inside a PDF, or handwriting that was not turned into text. **Not related** is remembered on that device only.
- The order of your areas is in `Base/Areas.md`; links are in the page's `related` property. A PDF is never changed: its link is kept in its hidden page.
- A PDF opens on the page where you stopped, and Library shows how far you are (`3 / 157 · 1%`). It goes along to your other devices when you sync.
- **Lasso** on the meeting page: draw around your writing, then drag it, copy it or delete it.
