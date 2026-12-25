# The same notes on all your devices

Base Desk syncs through your own Google Drive with GSync, which is inside it. Set it up once. Start with the device that has your notes.

**The one rule:** same key, same Google account, exactly the same Drive folder on every device.

## 1. Make your Google key (once)

One key works on all your devices.

1. Open [Google's setup page](https://console.cloud.google.com/auth/overview/personal), signed in to the Google account whose Drive you use. Make a project.
2. Type: **Web application**. Under **Authorized redirect URIs** add:

   ```
   https://dg0988.github.io/ObsidianGSync/callback.html
   ```

3. Save the **Client ID** and **Client secret** in your password manager. Google shows the secret only once.
4. **APIs & Services, Library:** search **Google Drive API** and press **Enable**.
5. **[Audience](https://console.cloud.google.com/auth/audience):** press **Publish app**, so it says **In production**. If you skip this, Google signs every device out after 7 days.

## 2. The device that has your notes

1. Back up your vault.
2. **Settings, Base Desk:** turn on **Google Drive sync (GSync)**, then **Sign in and set up**.
3. Paste the key and sign in.
4. Set **Google Drive folder**, for example `Obsidian/base`. Remember it exactly.
5. Tap **Sync now**. Keep the screen on until it finishes.

## 3. Every other device

1. In Obsidian make a new, empty vault. On iPhone leave **Store in iCloud** off. On Android choose **device storage**. On a computer do not put it inside a Google Drive folder.
2. [Install Base Desk](README.md#install).
3. **On the device that works:** **All tools, Set up another device, Make the setup text**. Copy the text and send it to yourself. Keep the password on the screen.
4. **On the new device:** **All tools, Set up another device**. Paste the text, type the password, tap **Set up this device**.

That is all: Google Drive, the right folder, your AI keys and calendars are set, and your notes start to come. The text is locked, but do not send the password together with it.

By hand it also works: turn on GSync, use the **same key** and **Google account**, and set **Google Drive folder** to **exactly the same name**.

If you also want the same plugins and settings everywhere, turn on the four switches under **Plugins and preferences** on every device, and sync again.

## Every day

- It syncs when you open Obsidian, when you come back to it, a minute after your last change, and every 10 minutes. It cannot sync while Obsidian is closed.
- In a hurry, tap **Sync now** and wait until it is done before you change device.
- Do not write in one notebook on two devices at once.
- Use only one sync for a vault: not iCloud, Obsidian Sync or a second GSync beside it.

## If something is wrong

First try **All tools, Check sync**. It shows what is missing and why, and lets you choose the right Drive folder.

| You see | Do this |
|---|---|
| "Up to date", but no notes | **Google Drive folder** is different. Copy it from the device that works, then **Sync now** |
| Still empty | Check the Google account. Then **Reset sync state** in GSync and **Sync now**. This deletes nothing |
| `redirect_uri_mismatch` | The address in part 1 must match exactly, and the type must be Web application |
| `Drive API 403` | Enable the Google Drive API (part 1, step 4) |
| Signed out about every 7 days | See **Stay signed in** below |
| Lost the Client secret | Add a new secret to the same client. The Client ID stays the same |
| A file named "(conflict …)" | Two devices changed it. Notebooks, handwritten sheets and side notes are joined by themselves, and the copy goes to Trash. For any other file: open both, keep what you need, delete the other |
| A book says **This PDF is not on this device yet** | Update Base Desk on **every** device. Tap **Sync now** on the device where the book opens and wait until it is done, then on the others |
| Sync is slow or stops | Update Base Desk. The first sync takes longest; keep Obsidian open and the screen on |
| A separate GSync plugin is installed | Turn it off in **Community plugins**, so the faster one inside Base Desk is used. Your settings stay |

**On Windows, let it check itself.** Open PowerShell and paste:

```powershell
irm https://raw.githubusercontent.com/mettanaveen/base/main/sync-check.ps1 | iex
```

It shows the notes folders in your Drive, how many files each has, and which one this PC uses. Type the number of the right one and it is set. It deletes nothing and does not show your key.

## Working with someone else

They use their own vault, their own Google account and their own key. Never give them yours: it can open your notes.

## Stay signed in

Google ends a sign-in after 7 days while your project is on **Testing**. Once, on any device:

1. Open [Google Cloud, Audience](https://console.cloud.google.com/auth/audience) and choose your project.
2. Press **Publish app**, then **Confirm**. It now says **In production**. You do not have to send anything to Google for checking when only you use it.
3. On one device: **Settings, GSync**, sign out and sign in again. Google shows "Google hasn't verified this app": tap **Advanced**, then **Go to (your project)**. It is your own project.
4. On that device: **All tools, Set up another device, Make the setup text**. Paste it on your other devices.

Step 3 is needed because a sign-in made before publishing still ends after its 7 days. After that you sign in again only if you remove the access, or leave it unused for about 6 months.
