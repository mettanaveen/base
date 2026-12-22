# Base Desk, step by step

Download: https://github.com/mettanaveen/base/raw/main/download/base-desk.zip

Back up your vault first. Obsidian must be 1.13 or newer.

## You already have Base Desk: update it

The same on iPad, phone and computer:

1. Open **All tools**, then **Update Base Desk** (also in Settings, Base Desk, Files).
2. Tap **From GitHub**. On 0.2.9 use **From a file** and pick the downloaded zip.
3. Close Obsidian fully and open it again.

Your notes and settings stay. The new version replaces the old one.

## iPad and iPhone, first time

The Files app does not show Obsidian's hidden folder, so the free app **iSH** puts the plugin in place.

1. Download the zip in Safari. In Files, tap it to unzip. You get a folder `base-desk`.
2. Move that folder into your vault (Files, On My iPad or iCloud Drive, Obsidian, your vault).
3. Open iSH and type these lines, one at a time. After the second one, choose your vault folder.

   ```
   mkdir -p /mnt/v
   mount -t ios . /mnt/v
   cd /mnt/v
   mkdir -p .obsidian/plugins
   cp -r base-desk .obsidian/plugins/
   rm -r base-desk
   ```

4. Close Obsidian fully and open it again.
5. Settings, Community plugins: turn on **Base Desk**.

On an iPhone you type; on an iPad you also write with the Pencil.

## Android phone or tablet, first time

1. In Obsidian the vault must be in **device storage**, not app storage.
2. Download the zip and unzip it in your file app (Samsung: My Files. OnePlus: My Files or File Manager).
3. In the file app's menu turn on **Show hidden files**.
4. Move the folder `base-desk` into your vault, `.obsidian`, `plugins`. Make `plugins` if it is not there.
5. Close Obsidian fully, open it, and turn on **Base Desk** in Settings, Community plugins.

Android has been tested in simulation only.

## Windows, first time

1. Download the zip, right-click it, **Extract All**. You get a folder `base-desk`. If there is a second `base-desk` inside it, use the inner one.
2. In Obsidian: Settings, Community plugins, turn them on, and click the small **folder** icon beside Installed plugins. The `plugins` folder opens.
3. Copy `base-desk` into it.
4. Close Obsidian and open it again. Turn on **Base Desk** in Community plugins.

Mac and Linux are the same.

## After installing, on every device

1. If you have FineNotes, Excalidraw, TaskNotes or Git as separate plugins, turn them **off**. Do not uninstall them: Base Desk goes on using their pens and settings.
2. Settings, Base Desk, AI: paste your key. It stays on that device.
3. Settings, Base Desk, Languages: download the dictionary, speech to text and translation, to use them without internet.
4. Settings, Base Desk, Calendar: connect Apple or Google.

**Calendar on Home:** on Home, tap the sliders button at the top and tick **Calendar**.

## The same notes on all devices

Use one sync only for a vault. With Google Drive (GSync, inside Base Desk):

1. Settings, Base Desk: turn on **Google Drive sync (GSync)**, then **Sign in and set up**. It needs your own free Google key; its page explains how to make one.
2. On the device that has your notes, choose a Drive folder and tap **Sync now**. Wait until it finishes.
3. On the next device make an empty vault, install Base Desk there, sign in with the same key, choose the **same Drive folder**, and tap **Sync now**.
4. Before you change device, tap **Sync now** and wait. Do not write in one notebook on two devices at once.

## Where to find things

| You want | Go to |
|---|---|
| Recordings of one PDF or note | Open it, tap the microphone, **All recordings here**. A dot on the microphone means there are some |
| Every recording | All tools, **Recordings** |
| A meeting only for notes and tasks | New meeting, **Create**. It records only when you tap **Start recording** |
| Select words while writing on a PDF | The letter A with a cursor in the tool column |
| Layers | More (the three dots in the tool column), **Layers** |
| Something you deleted | **Trash** in the left bar |
| Space used, old files | All tools, **Storage and clean-up** |
