# Base Desk

One calm black and white desk inside [Obsidian](https://obsidian.md) for handwriting, PDFs, meetings, tasks and projects. One plugin instead of many. Works on iPad, iPhone, Android, Windows, Mac and Linux.

![A project in Base Desk](images/project.png)

## What you can do

- **Write** by hand with the Apple Pencil or type, in notebooks and on drawing boards
- **Read PDFs** and write on them, highlight, add side notes, layers and voice notes. The PDF itself stays clean
- **Meetings** with notes, tasks, recording and live transcript
- **Tasks, projects and calendar** in one place
- **Inbox** for quick thoughts, links and pictures
- **AI, translate, dictionary, calculator** in small windows over your page

## Install

First install Obsidian (1.13 or newer) and make a vault. Then choose your device.

### iPad and iPhone

1. Install the free app **iSH** from the App Store and open it.
2. Paste this. A folder window opens: choose **On My iPad** (or iPhone), **Obsidian**, then **your vault**.

   ```
   mkdir -p /mnt/base
   mount -t ios . /mnt/base
   ```

3. Paste this:

   ```
   wget -qO- https://raw.githubusercontent.com/mettanaveen/base/main/install.sh | sh
   ```

If it says `bad address`, paste `echo "nameserver 1.1.1.1" > /etc/resolv.conf` and do step 3 again.

### Windows

Press the Windows key, type `powershell`, open it and paste:

```powershell
irm https://raw.githubusercontent.com/mettanaveen/base/main/install.ps1 | iex
```

### Android

1. Your vault must be in **device storage**, not app storage.
2. **[Download base-desk.zip](https://github.com/mettanaveen/base/raw/main/download/base-desk.zip)** and unzip it in your file app.
3. Turn on **Show hidden files** in the file app.
4. Move the folder `base-desk` into your vault, in `.obsidian`, then `plugins`. Make `plugins` if it is missing.

<details><summary>With a command instead (Termux app)</summary>

```
termux-setup-storage
```

Allow storage, then:

```
pkg install -y curl unzip
curl -fsSL https://raw.githubusercontent.com/mettanaveen/base/main/install.sh | sh
```

</details>

### Mac and Linux

```
curl -fsSL https://raw.githubusercontent.com/mettanaveen/base/main/install.sh | sh
```

### Then, on every device

1. Close Obsidian fully and open it again.
2. **Settings, Community plugins:** turn them on, then switch on **Base Desk**.
3. If you have FineNotes, Excalidraw, TaskNotes or Git as separate plugins, turn them **off** but do not uninstall them. They are already inside Base Desk, which goes on using their settings.

> Use the commands or the download link above. The green **Code, Download ZIP** button gives you the source code, not the plugin.

## Update

In Base Desk: **All tools, Update Base Desk, From GitHub**. Then close and open Obsidian. Your notes and settings stay. A message tells you when a new version is out.

> "There is no download on GitHub yet" means version 0.2.9 or older. Once: get [base-desk.zip](https://github.com/mettanaveen/base/raw/main/download/base-desk.zip), then **From a file** in the same window. The install command also works.

## Same notes on all devices

Base Desk can sync through your own Google Drive.

- Make **one** Google key, once. Use it on all your devices.
- On a new device, **All tools, Set up another device** copies the key, the folder and your AI keys. Nothing is typed twice.
- It syncs by itself while Obsidian is open. In a hurry: **Sync now**, and wait before you change device.

**[Set up syncing, step by step](SYNC.md)**

> A device says "up to date" but is empty? Its **Google Drive folder** has a different name. **All tools, Check sync** finds the right one and fixes it.

## Where is it?

| You want | Go to |
|---|---|
| Select words on a PDF | Letter A with a cursor, in the tool column |
| The name of a tool | Hold the Pencil above it, or keep a finger on it |
| Hide or add tools | Three dots in the tool column, **Choose tools** |
| Try the new pen | **Settings, Base Desk, Parts, New pen (trial)** |
| Layers | Three dots in the tool column, **Layers** |
| Record on a page, and play it | **Microphone** in the tool column |
| All recordings | **All tools, Recordings** |
| Record a meeting | **Start recording** on its page |
| Calendar on Home | Sliders button on Home |
| See what did not sync | **All tools, Check sync** |
| Get something back | **Trash** in the left bar |
| Free up space | **All tools, Storage and clean-up** |
| AI key, languages, calendar | **Settings, Base Desk** |

Everything else is in the [manual](MANUAL.md).

## Good to know

- Your notes are normal files in your own vault. Nothing of yours is sent anywhere until you use AI, web, calendar or sync. Once a day it asks GitHub for the newest version number; you can turn that off in Settings, Parts.
- Keys stay on the device where you typed them.
- Back up your vault before you install. Android has been tested in simulation only.
- Something wrong? [Tell me here](https://github.com/mettanaveen/base/issues).

## Licence

AGPL-3.0. Built with FineNotes, Excalidraw, TaskNotes, Git and GSync. Thanks to their makers: [names and licences](MANUAL.md#licences).
