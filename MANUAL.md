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
| Library | All files. Every magnifier opens its search: names, tags, the words in notes, side notes, PDFs and handwriting that can be read (see Search), projects and tasks. Accents don't matter. |
| Inbox | What still needs a place |

Rename offers the file's own name. Share under More is for PDFs and notes; a notebook or drawing is exported from its own menu. Answers and web pages in small windows show pictures from the web as links. A Mermaid diagram from the AI is shown as its code, not drawn.

The left bar stays beside typed pages, PDFs and the web. Notebooks and drawings have their own tools there.

Tasks and cards can be typed or written with the pen. The pen button is at the end of each line.

## Search

- **PDFs:** the printed words are searched too. A result says **page 12** and opens there. All the words may be anywhere in the file; the page named is the first with the most of them. Each PDF is read once, after your first search, and the count says how many are still to be read. A changed file is read again. What was read is kept on this device only, not among your files and not synced. A scan without text, a file with a password, a damaged one or one over 300 MB (over 50 MB on a phone or tablet) is found by its name only.
- **Handwriting:** notebooks of the old and the new pen, and ink on a PDF, are read on the device by the recogniser that comes with FineNotes (Grape). No AI service, nothing leaves the device. It needs its model: Settings, Base Desk, Languages, **Handwriting to text**, **Download**, about 6 MB, once on each device. Without it, handwriting is not read, and a search downloads nothing. "Read handwriting on this device" turned off in the notebooks' settings turns this off too. It makes mistakes, more in some hands than others.
- **Without the model** you still find typed text boxes, tables, sticky notes, page names, and handwriting that was already turned into text.
- Handwritten tasks, thoughts, meeting pages and Scratch are not read.

## Calendar

The button beside the date buttons in Daily switches between the month and the week: seven days, or three on a phone, with their hours, a row for what lasts all day, and today marked. Tap an empty hour to add an event there, a block to open it, a day to choose it for the lists below. It stays as you left it on each device. Tasks with only a day and no time are in the list below, not in the week.

A new event or meeting asks for the date, start and end (an hour later unless you change it), or All day, and can be linked to a note, meeting, PDF, notebook, project or folder. Daily shows the times and a button that opens the link. Connected calendars get the same start and end. To move a meeting later, tap the date line at the top of its page, or **Change day and time** in its menu: day, start, end and link. **Remind before events and meetings** (Settings, Base Desk, Calendar: none, 5, 10, 30 or 60 minutes; none at first) is what a new event or meeting with a time gets; the New event window has **Remind** to choose another. It rings while Obsidian is open and goes to Apple Calendar as an alarm. A meeting whose reminder would be due already, such as one starting now, gets none. A meeting's reminder is kept in its `reminders` property.

Settings, Base Desk, Calendar.

- If the password is refused, or a calendar can not be reached for an hour, Daily says that it is not up to date. A device that has no Apple password says so there; **Set up another device** brings it over.
- A repeating task is in the phone's calendar only with its next day, not as a series. A repeating event that nobody ticks goes on to its next day there, and its reminder rings for that day; the file stays as it is. (A repeat counted from the day you finish it waits for you.)
- Only tasks with a date and meetings are sent, not dated checkboxes inside notes.
- **Apple:** your Apple Account email and an app-specific password (account.apple.com, Sign-In and Security). Your events show in Daily. Any other CalDAV calendar works too.
- **Google:** sign in (through TaskNotes' server, calendar.tasknotes.dev), or paste the calendar's "Secret address in iCal format" to only see it.
- **Send my tasks and meetings:** turn it on for one device only; choosing it on a second one asks first and stops the first once your sync has run. Done or deleted ones leave the calendar; a file that is only missing deletes nothing. Google gets days up to about four months ahead; later ones go when they come near, and one deleted in Google Calendar stays here and is no longer sent. An event deleted from here is kept for 30 days, so a task you open again gets its notes and alarms back. Another device that takes over changes the same Google events. An event is known as ours only by the id Base noted: one that merely has the same name and time, such as your own, is never changed or deleted. Where that could be an old copy from Base, none is added and a message says so. An event counts as deleted in Google only when two reads in a row do not have it.
- **Both ways with Apple:** a time or name changed in Apple Calendar comes here, within a minute while Obsidian is in front. If both sides changed the same thing, Apple's stays and a message shows both. Your own `end` property on a task that is no event is never touched. A to-do made longer there keeps the length and stays a to-do. A deadline moved there becomes a planned day; the deadline stays. After sending moves to another device and back, what differs is named and left as it is until you change it.
- **Deleted in Apple Calendar:** the file stays in Base exactly as it is, with its date. It gets `calendar: off`, so it is not sent again, and a message names it. For a repeating task only that day is left out. **Send to calendar again** in its menu undoes it. Nothing deleted there is deleted here.
- **A new device or cleared app data:** where a file and its Apple event differ, neither is changed and a message shows both. The next change on either side is taken over.
- **Apple's own events:** tap one to change its name, day or time, or to delete it (several days: name and start only). Read only, with the reason shown: repeating events, events with guests, unknown time zones, calendars you may not change, Google and calendar links. **Take meeting notes** on any calendar event makes a page that is not sent, so no second event appears; Daily shows the event and the page.

## Where what you add to a PDF is kept

The PDF stays as it is. Pen, side notes, footnotes, side paper and voice notes go in one hidden place for each book, "Kept with PDFs". Library does not show it. Recordings are in Recordings. A meeting's transcript is in the meeting.

A PDF or notebook opens with side notes and footnotes closed. Their tags (S1, F1) are on the page, at the places they point to, or at its edge; tap a tag to open them.

## Without internet

Settings, Base Desk, Languages: dictionary, speech to text (Whisper), handwriting to text and translation. Download once on each device.

## Small windows

Ask AI, Translate, Web and Dictionary open as small windows over the page. Move one by its top bar, size it from its corner, fold it, or fill the screen. On a phone they come up from the bottom. AI and Web can also open as a page.

Select words and one small bar appears just above them. On a tablet or phone, drag the two black ends to take more or fewer words. While you type on a tablet, the bar is across the top of the page and also has Bold, Italic, Highlight and so on. Notebooks keep FineNotes' own bar.

- Translate works on this device after one download for each pair of languages, or with your AI.
- Web is a full browser on a computer. On a tablet, sites that refuse small windows are shown as plain words, with a button for the full page.

## History

Every change on a project is noted: when, what and where. Open an entry to see the lines that came and went, or to bring that version back. It starts on the day you install this. Handwriting is noted by page and time; old versions of handwriting can't be brought back.

## Backup

Once a week all handwriting goes into one zip with a date, in `Base/Backups`: notebooks, drawings, handwritten thoughts and tasks, notes that show handwriting, and what you wrote on PDFs. The last four are kept, and an older one as long as it is the only one with something in it; in a week without new writing none is made. Because the zip is among your files, the sync brings it to your other devices. It is made in a pause, never while you write.

To get something back: **All tools, Backup**, and **Bring back** next to the date. What is missing returns to its place. Nothing you have now is replaced: where a file differs, the old one goes in a folder named Restored. Any computer can open the zip as well. A zip that comes from somewhere else, such as Drive or a mail, can be chosen lower on that page, and needs no code.

**Check my notes** on the same page reads all your handwriting and lists what is empty, cut off or cannot be read, copies from another device that were not joined, and ink whose PDF is missing. It changes nothing by itself. **Bring back** next to a damaged file takes that one file from the newest weekly backup in which it is whole; the damaged one is kept beside it.

The zips are not locked, and hold no PDFs, pictures or recordings. For everything in one locked file, make an encrypted backup on the same page. To turn the weekly one off, take away the tick there.

## Updating

A message appears when a new version is out (Settings, Base Desk, Parts turns that off). **All tools, Update Base Desk** (also in Settings, Base Desk, Files). Choose **From GitHub**, or **From a file** and pick the zip. It goes straight into the plugin's folder, so nothing is unzipped among your notes. If something goes wrong, the old version is put back. It never updates by itself.

## Recordings

- **Meetings** never record by themselves. Make one for notes and tasks, and tap **Start recording** on its page only if you want sound.
- **PDFs, notebooks and notes:** the microphone in the tool column. A dot on it means there are recordings; tap it, then **All recordings here**. The ••• menu of the file in Library has **Recordings** too.
- **All tools, Recordings** has every recording, with the page it was made on. **Open** or **Go to page** takes you there.

## Writing on a PDF

- **Select text** (the letter A with a cursor) works while you write on a PDF: tap a word, or draw across words with the Pencil or the mouse. A finger moves the page. **Done** gives you your pen back.
- **More, Layers** (the old pen): make layers on a page, tap one to write on it, and use the eye to show or hide it. Tap the layer you are on again to rename or lock it, hold one to delete it. Each page has its own layers.

## One line to type or write on

Tasks, thoughts, Daily, projects, meetings and subtasks all use the same line.

- **Finger or mouse:** the keyboard. **Pen:** it writes at once. Both on the same line, the same size.
- On top: **Keyboard, Pen, Eraser, Undo, More room**. More room makes the line taller, and one line again.
- **+** adds it and gives you a new empty line. **✓** adds it and closes the keyboard. Enter does the same as +.
- "Call Sam 14:30" puts the task at that time.
- Text pasted from an AI chat, a web page or a sheet keeps its tables, bullets and numbers, also in meeting notes, side notes, sticky notes and cards. A list copied from a word processor with signs or letters (·, –, o, a)) stays a list, not a table. While you are not typing, the box shows them as a real table or list; tap it to edit.
- In Daily there is one block. Tap **Task** at its left to change it to **Scratch**, the loose sheet of that day.

## Tasks

Tap a task to open it. At the top you can type or write by hand; it is kept as you go.

- **Repeat:** every day, weekdays, week, month or year, or your own rule such as every 2 weeks on Monday. **After I finish it** counts from the day you really did it. **Done** finishes one day and the task moves to the next. **Leave this one out** skips a day.
- **Remind:** 10 minutes before, an hour before, or any day and time. It rings while Obsidian is open. When this device sends to Apple Calendar, the reminder goes there too, so your phone can ring when Obsidian is closed. Google does not get reminders (the sign-in service drops them); your Google default may still ring.
- **Postpone:** in the menu (…) of a task or meeting, or on a task's page: tomorrow, next week or a day you pick. For one that is still days away it is a day or a week later than its own day. Choosing a day sets the planned day and never changes a deadline. A repeating task with only a deadline stays due on its own days, however you move one of them. **No date** takes the planned day off; a deadline stays. In Daily on a computer you can also drag a task onto a day of the month. The task quietly says how often it was put off ("postponed 2×").
- **Due:** the last day it can be done, if that is not the day you plan to do it.
- **Time:** a timer, a plan, and a log you can correct.
- **Focus:** 25 minutes of work and 5 of rest, or 50 / 10, or 90 / 20. Rounds are counted.

**More, All tasks** shows what comes in the next two weeks, and every task as a list or a board. **All tools** has the focus timer, the time log, Move overdue to today (planned days only: deadlines and past events stay, and a past event is not called late), and All tasks to a calendar file.

To go back to TaskNotes: **Settings, Parts, Earlier tasks**. Both write tasks the same way, so nothing is lost either way.

## Your own tool strip

A tablet shows every tool. A phone or computer starts shorter, for reading and marking: no Pen or Eraser, and no AI, web, voice note, tags and other rare tools (a phone also leaves out Lasso, Shapes, Redo, side paper, page margin and page size). If the strip still does not fit, the least used tools move into **More**. Everything hidden or moved is at the top of More, one tap away. Each kind of device keeps its own choice.

Open a page, then **More, Choose tools**. On a computer you can also right-click any tool to hide it.

- Tap a tool to show or hide it. Drag its handle to move it, also down to the foot of the strip.
- **Add any tool or command** finds everything in the app, such as Recordings or Sync now. Tap it and it stands on your strip.
- **Every page** or **Only PDFs** (notebooks, notes, drawings): each kind of page can have its own set.
- **Left or Right:** put the strip on the right if you write with your left hand.
- **As it was** brings the usual strip of this device back.

The left bar of the Desk works the same way: **More, Choose your left bar**.

## More, for reading and studying

Under **More** on a page: **Read aloud** with the voice of your device, with a speed and back and next. **Count the words** in a note or on a PDF page. **Copy this page as a picture**. **Keep the screen on** while you study. For a PDF, **Page size** also has a white, warm or night page. That changes only how it looks, not the file.

## Calculator

Tap the calculator in the tool column. It floats over your page and remembers what you worked out, on this device only.

- **Answers while you type.** `1÷3` also shows `1/3`, `sin(60)` also shows `√3/2`. **a/b** puts the fraction first.
- **Insert** puts the sum and its answer on your page, **Insert answer** only the answer. It works in notes, notebooks and the new pen. Anywhere else it is copied.
- **Equations:** `2x + 3 = 11`. Several at once with a semicolon: `x + y = 5; x − y = 1`.
- **Trig:** `2nd` gives the inverse ones. **DEG** switches between degrees and radians.
- **Calculus:** slopes and areas as a formula, or at a point and between two ends, sums, products and limits. These are always in radians.
- **Bases:** type in decimal, hexadecimal, binary or octal and see all four.
- **Memory:** MC, MR, M+, M−. **Ans** is the last answer.
- **Step by step** shows the way to the answer.
- **Graph:** several lines, drag to move, pinch to zoom. Tap a line to read it. Near a zero, a top or a crossing you get exactly that. A letter such as `a` in `a x + 1` becomes a slider. **Insert graph** puts it on your page.

Keys on a real keyboard work too. To get the earlier calculator back: Settings, Base Desk, Parts, **Earlier calculator**.

## The new pen (trial)

Base Desk's own pen. It is off until you turn on **Settings, Base Desk, Parts, New pen**. Your old notebooks and PDFs are never changed, and turning it off brings the old pen back for new notebooks. **Update all your devices first:** an older Base Desk cannot open what the new pen makes.

- **Side paper**, saved as a page, becomes a notebook of the new pen beside the book, without a link back.
- **A PDF you wrote on** opens with its ink, also with the new pen switched off. When the PDF has got more pages, they are added.
- **New notebooks** use it. For a PDF, open its ••• menu, **Write with the new pen**. For an old notebook, **Open a copy in the new pen**.
- **Tap a tool twice** for its choices: six pens, any width and colour, saved pens. **Hold the pen still** at the end of a shape and it gets clean.
- **Layers** are for the whole notebook: add, hide, delete. They cannot be renamed or locked.
- **Lasso** takes writing, text and pictures together. Move, size, turn, colour, copy to another page or notebook, or turn it into text.
- **Add** has pages, pictures, PDFs, tables, graphs, formulas, sticky notes and templates.
- **Typing:** bullets, numbers and boxes to tick. A line that ends in **=** gets its answer.
- **Recording:** play it and your writing comes back with the sound. Tap a line to hear what was said then.
- **Fingers:** two-finger double tap is undo. Swipe sideways to turn the page.
- **In a typed note:** the pen in the tool column puts a place to write by hand where your cursor is.
- **Saved or not:** the small sign in the lower right corner. A tick means it is saved on this device, a ring that it is about to be, and **Not saved** that it did not work and is tried again. The tick says nothing about your other devices: wait for the sync before you open the notebook there.
- **New from another device:** when ink arrives while the notebook is open, **New on page 3** stands beside the sign. Tap it to go there; the new lines have a grey edge until the pen touches down, or for 6 seconds.
- **Two devices at once:** if you wrote in the same notebook on both, the ink of both is put together. Something you erased on only one of them can come back. Writing you moved, turned or coloured on one of them is there twice. A text box, table or picture changed on one is there once, as changed; changed on both, it is there twice.
- **More, This notebook:** one page at a time with a sideways swipe, page numbers, a line at the top, only for reading, and earlier versions kept on this device: the six newest (one every ten minutes of writing), one for each hour of today and one for each day of the last week.
- **Cover tape** on a PDF follows the printed words.
- **Tags:** the tag in the tool column. Library finds a notebook by its tags, typed words, and handwriting you turned into text.
- **From an old notebook** a copy brings writing, pictures, text, tables, graphs, formulas, chapter names and recordings.

## Hiding and cleaning up

- The ••• menu of a folder in Library has **Hide folder**, **Delete folder and everything in it** and **Delete folder, keep the files**. A single file has **Hide** too. Hiding changes nothing in the file, and tasks and projects inside go on as before.
- **2 hidden** at the top of Library shows hidden things again.
- **All tools, Storage and clean-up** finds old Base Desk downloads, empty folders, and notes and drawings with nothing in them, and lists what is hidden.
- The same window shows the space used by PDFs, recordings, pictures, notebooks and drawings. Tap one for its biggest files. Trash and the offline downloads (speech, translation, dictionary) are listed with their size and can be cleared.
- Voice is recorded in speech quality, about 29 MB an hour.
- Unzipped Base Desk downloads are hidden by themselves. AI chats are in AI chat, and in Library when you search.
- A note, notebook, drawing or meeting that you make here and leave without a word or a line goes to Trash by itself. A meeting with a name of its own, or planned for today or later, stays.
- **Duplicate** gives a task or meeting its own handwriting; the copy has no calendar entry, time or finished days of the first.
- A very long name is cut to 120 characters for the file; the whole of it is kept in the `title` property.
- What you delete goes to Trash as one thing and can be put back.

## Working with someone

Add people to a project and give them tasks. They see it themselves only if they open the same vault through a shared sync. Without that, tap a name and send them their tasks as a message.

## From your phone

- Claude: use the `save-to-inbox` skill that comes with this.
- Siri or Shortcuts: "Dictate Text", then "Open URL" `obsidian://base-desk?text=` followed by the dictated text (use "URL Encode" on it first).

## Privacy

AI keys stay in this device's keychain. The AI gets something only when you press for it, and only the service you chose; of a PDF you attach, it gets the words, not the file. The dictionary is downloaded once and works offline.

Some things go out without a press:

- Once a day the app asks GitHub for the newest version number (Settings, Parts turns it off).
- Connected calendars are read every 1 or 15 minutes.
- Drive sync, once you turn it on.
- Pictures from the web that stand in your notes are loaded when the note is shown.

**Git** keeps every file of the vault. Before it starts, the app adds the settings files of GSync, Base Desk and TaskNotes (they hold the Google sign-in and secret calendar links) to `.gitignore`. If Git already holds one of them, a message says so: take it out of the repository and renew the key or link.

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

The five plugins in `engines` are the authors' own release files, unchanged except two: GSync (faster, big files in pieces, see `licenses/GSync-MIT.txt`) and two in FineNotes: one message text, and on iPad and iPhone its Paste reads words only (the change is in `build.mjs`). Their full source is at the links above. Base Desk's own source is in `src` (in the GitHub repository). To build it: `npm ci`, then `npm run build`.

Base Desk is not made or endorsed by Obsidian or by the authors of these plugins. Please report problems with Base Desk here, not to them.

## Areas and related pages

- **Areas** are a level above projects. Projects, **New area** adds one. On a project's ... menu, **Area** puts it in one; smaller projects and pages follow. The ... on an area renames, moves or removes it. Removing an area keeps its projects.
- **Related pages**: the two rings at the foot of a page (on a phone also under More). It lists pages from other areas that share uncommon words with this one, and says which. Nothing is linked until you tap the link. It works on your device, without AI.
- It reads typed words, titles and side notes. It does not read the printed text inside a PDF, or handwriting that was not turned into text (Search does, this does not). **Not related** is remembered on that device only.
- The order of your areas is in `Base/Areas.md`; links are in the page's `related` property. A PDF is never changed: its link is kept in its hidden page.
- A PDF opens on the page where you stopped, and Library shows how far you are (`3 / 157 · 1%`). It goes along to your other devices when you sync.
- **Continue** on Home opens a notebook or typed note at the place where you left it (`page 4`, `line 40`), and a PDF at its page. The place is remembered on this device only.
- **Lasso** on the meeting page: draw around your writing, then drag it, copy it or delete it.
