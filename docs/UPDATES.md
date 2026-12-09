# Installing updates

Changes to the hymns site (new features, fixes, design) arrive as one small file ending in **.gbmh**, for example `hymns-of-grace-1.0.1.gbmh`. You install it from the console. No terminal, no git, and nobody else needs access to the repository.

## Steps

1. **Save the file** you were sent somewhere you can find it (Downloads is fine).
2. Open the console: **https://hymns.gbmfamily.org/admin/**.
3. If the Publish button at the top shows unpublished changes, **publish or discard them first**. Installing is blocked until then, so nothing you typed is lost.
4. Menu **⋯ → Updates → Open an update file…** and pick the `.gbmh` file.
5. **Read the notes** at the top. They say what changed and anything you need to do afterwards.
6. **Check the list of files.** Each one has a status:

   | Status | Meaning | Ticked? |
   |---|---|---|
   | **New** | A file the site doesn't have yet | Yes |
   | **Update** | A newer version of a file | Yes |
   | **Remove** | A file that is no longer needed | Yes |
   | **Already up to date** | Nothing to do | Can't be ticked |
   | **You changed this since** | Someone edited this file on GitHub after the update was made | **No**: your edit is kept unless you tick it |
   | **Your hymns** | The hymn words (only in a full install file) | **No**: your hymns are kept unless you tick it |

   Normally just leave the ticks as they are.
7. Press **Install**. It takes a few seconds and saves everything as one change.
8. Press **Open Actions** and wait for the **green tick** (about 2 minutes). The site is rebuilt then.
9. **Hard refresh** the console page: **Ctrl+Shift+R** (Mac: **Cmd+Shift+R**). The console is part of the site, so it only becomes the new version after the build finishes.

## Messages you might see

- **"This update needs version X or later first"**: updates must go in order. Install the ones in between first (the Updates page shows your installed version and history).
- **"You may already have it"**: the file is not newer than what's installed. Installing again is safe and can repair files.
- **"…lacks permission… Workflows: Read and write"**: the update changes the build settings. On GitHub, edit the Hymns of Grace Console key, set **Workflows: Read and write**, and try again.
- **The Actions run failed** (red cross): open it and click **Re-run all jobs**. If GitHub is having a bad day, try again later. Your install is already saved.

## Setting the hymn of the day

The hymn of the day shows on the hymns site's home page and on gbmfamily.org. Both read it from here, so they always agree. Days you leave empty get an automatic hymn (also the same on both sites).

- **One day:** console → **Hymn of the day** (top bar) → pick the date, type the hymn number (more than one? separate them with commas; the first is the hymn of the day), add a note if you like → **Save this day**. Or press **Set** / **Change** next to any day in the list.
- **Many days:** **Download the spreadsheet** (the next three months), fill in the numbers in Excel or Google Sheets, save it as CSV, then **Upload a filled spreadsheet**. The console lists every new day, every day it would replace and any line it could not read, before anything changes. Write `clear` in the hymns cell to empty a day.
- Then press **Publish**. Both sites show the change within a few minutes.

## Sending the hymns to the developer

If the developer asks for the current hymns (to prepare a content change or look into a problem): **Updates → Download a copy of the content**, and send that file. It includes edits you haven't published yet, and the hymn of the day schedule.
