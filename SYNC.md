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

## 2. The device that has your notes

1. Back up your vault.
2. **Settings, Base Desk:** turn on **Google Drive sync (GSync)**, then **Sign in and set up**.
3. Paste the key and sign in.
4. Set **Google Drive folder**, for example `Obsidian/base`. Remember it exactly.
5. Tap **Sync now**. Keep the screen on until it finishes.

## 3. Every other device

1. In Obsidian make a new, empty vault. On iPhone leave **Store in iCloud** off. On Android choose **device storage**. On a computer do not put it inside a Google Drive folder.
2. [Install Base Desk](README.md#install).
3. Turn on GSync in the same way, with the **same key** and the **same Google account**.
4. Set **Google Drive folder** to **exactly the same name**. GSync fills in the vault's own name, so check it.
5. Tap **Sync now**. Your notes appear. The first time can take a while.

If you also want the same plugins and settings everywhere, turn on the four switches under **Plugins and preferences** on every device, and sync again.

## Every day

- Tap **Sync now** and wait before you change device. Phones and tablets cannot sync while Obsidian is closed.
- Do not write in one notebook on two devices at once.
- Use only one sync for a vault: not iCloud, Obsidian Sync or a second GSync beside it.

## If something is wrong

| You see | Do this |
|---|---|
| "Up to date", but no notes | **Google Drive folder** is different. Copy it from the device that works, then **Sync now** |
| Still empty | Check the Google account. Then **Reset sync state** in GSync and **Sync now**. This deletes nothing |
| `redirect_uri_mismatch` | The address in part 1 must match exactly, and the type must be Web application |
| `Drive API 403` | Enable the Google Drive API (part 1, step 4) |
| Signed out about every 7 days | In [Google Cloud](https://console.cloud.google.com/auth/audience) set the project to **In production**, then sign in again |
| Lost the Client secret | Add a new secret to the same client. The Client ID stays the same |
| A file named "(conflict …)" | Two devices changed it. Open both, keep what you need, delete the other |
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
