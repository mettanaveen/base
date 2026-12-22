# Base Pen test

A test page for our own handwriting: pen, eraser, palm rejection. All of it is our own code. It is separate from Base Desk and makes one file, `Pen test.basepen`.

On iPad, in iSH, with your vault connected as in the [Base Desk guide](../README.md):

```
wget -qO- https://raw.githubusercontent.com/mettanaveen/base/main/pen-test/get.sh | sh
```

Then close Obsidian fully, open it, turn on **Base Pen test** in Settings, Community plugins, and tap the pen icon or run the command **Open the pen test**.

To remove it: Settings, Community plugins, Base Pen test, Uninstall. Then delete `Pen test.basepen`.

The icons in `web` are from Lucide (ISC licence, https://lucide.dev/license).
`web/pdf.min.js` and `web/pdf.worker.min.js` are PDF.js by Mozilla (Apache 2.0, https://github.com/mozilla/pdf.js), used only by the web page; in Obsidian its own PDF reader is used.

**Old notebooks:** the command "Open a FineNotes notebook" makes a new file beside it with the ink, shapes, typed text, pictures, sticky notes and PDF pages. The old notebook is only read. Written from the published description of the format; no FineNotes code is used. Tables, graphs and checklists are not shown yet; you are told when a notebook has them.
