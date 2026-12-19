# Install and use Awesome Downloader

## Download

Open the project's [latest release](https://github.com/Ahmadkhattak1/awesome-downloader/releases/latest)
and pick the file for your computer from **Assets**. You do not need a GitHub
account, Git, Node.js, or a terminal. Do not download the automatically
generated "Source code" archives to install it.

| Computer | File |
| --- | --- |
| Windows 10/11 (64-bit) | `Awesome-Downloader-Setup.exe` |
| Mac with Apple Silicon (M1 or later) | `Awesome-Downloader-<version>-mac-arm64.dmg` |
| Mac with an Intel processor | `Awesome-Downloader-<version>-mac-x64.dmg` |
| Linux (any 64-bit distribution) | `Awesome-Downloader-<version>-linux-x86_64.AppImage` |
| Debian, Ubuntu, Linux Mint | `Awesome-Downloader-<version>-linux-amd64.deb` |

Each release also lists SHA-256 checksums (`SHA256SUMS-*.txt`). The builds are
not yet signed by a paid publisher certificate, so your system may warn you the
first time. Do not disable antivirus or other security protections; check the
source of your download and its checksum before deciding to run it.

### Windows

Run the installer and follow the wizard. Launch **Awesome Downloader** from the
Start menu. Keep the app installed at its chosen location so browser integration
can find it. Windows may show an unknown-publisher warning.

### macOS

Open the `.dmg` and drag **Awesome Downloader** to **Applications**. The first
time you open it, macOS says it cannot verify the developer. Click **Done**, open
**System Settings > Privacy & Security**, scroll down and click **Open Anyway**
next to Awesome Downloader, then confirm. You only need to do this once.

### Linux

**AppImage:** make the file executable (right-click > Properties > Allow
executing, or `chmod +x Awesome-Downloader-*.AppImage`) and run it. Keep it in a
fixed place such as `~/Applications`, because the browser connector points to
it. On Ubuntu 22.04 and later, install `libfuse2` first if it does not start
(`sudo apt install libfuse2`, or `libfuse2t64` on Ubuntu 24.04).

**Debian/Ubuntu:** open the `.deb` with your software installer, or run
`sudo apt install ./Awesome-Downloader-*.deb`. Launch it from your app menu.

On macOS and Linux, the extension is set up the same way as described below for
Chrome, Edge, Brave, Opera and Firefox; there is no installer checkbox, so use
**Help > Browser integration…** in the app. In the "Load unpacked" folder
picker, press **Cmd+Shift+G** (macOS) or **Ctrl+L** (Linux) and paste the
extension folder path that the app shows, because it lives in the hidden
`.awesome-downloader` folder in your home folder.

## Install the published extension (Chrome / Edge / Brave)

In the installer, leave **Set up Chrome and Edge download buttons** checked to
request the published extension automatically. Approve Windows' administrator
permission prompt for browser setup. Declining it still installs the app normally.
Close and reopen your browser after installation, then accept its extension
confirmation. The browser decides when to show that confirmation; managed-browser
policies or an earlier removal of the extension may prevent automatic setup.
Awesome Downloader never opens a store page automatically on startup.
When you finish an installation with browser setup selected, the app opens its
Browser integration window so you can see what still needs your approval.

If a browser says **Enable extension**, it has downloaded the extension but needs
your approval. Open that browser's **Action required** menu and enable **Awesome
Downloader Integration**. If the prompt is missing, open its Extensions page and
enable the extension there. A **Reinstall needed** status means the extension was
previously removed in that browser profile: click **Reinstall extension** in the
app, then **Add to Chrome** (or the equivalent button) in the store. Browser
security prevents the installer from undoing a previous removal automatically.

This requests installation through the browser's external-extension registration,
not through a force-install policy. You can still disable or remove the extension.
Chrome and Edge have documented support for this mechanism. Brave currently shares
Chrome's registration mechanism, but its actual prompt must be verified separately.
The final app uninstall removes registrations created by these installers once no
other registered Awesome Downloader installation needs them; Windows requests
administrator permission for that cleanup too.

To install manually or retry setup, open **Browser integration**, choose
your browser, and click **Install browser extension**. Confirm the installation
in that browser. Keep Awesome Downloader running, click **Refresh** in browser
integration, and refresh the video page. No Developer mode, folder picker, or
extension ID is needed for this published extension.

## Manual extension setup (Opera / development builds)

The browser extension adds **Download this video** buttons to supported web
videos. It is included with the installed application; you do not need to download
a separate ZIP or visit GitHub again. This fallback is for Opera or development
builds; Chrome, Edge and Brave users should use the published extension above:

1. The app shows **Browser integration** on first launch. You can also open it
   from the toolbar later.
2. Choose the card for **Chrome**, **Edge**, **Brave**, or **Opera**. The card
   shows whether that browser is installed, needs setup, or is connected.
3. In that browser's guide, click **Copy path**. This copies the location of the
   extension that came with the app. It is **not** the folder where your
   downloaded videos will be saved. Then click **Open Browser extensions**.
   Your browser opens its **Extensions** page. If the button cannot find your
   browser, type `chrome://extensions`, `edge://extensions`,
   `brave://extensions`, or `opera://extensions` in that browser's address bar,
   then press **Enter**.
4. On the browser's Extensions page, switch on **Developer mode**. In Chrome it
   is usually at the upper right. In Edge, check the left sidebar; expand the menu
   if the sidebar is hidden.
5. Click **Load unpacked** on the Extensions page. This opens a **Windows folder
   selection window**. The following step happens in that new window.
6. Press **Ctrl+L** to select the folder window's address bar at the top. Press
   **Ctrl+V** to paste the extension folder path copied in step 2, then press
   **Enter**. Do not paste into the browser's web address bar or the Search box.
7. Click **Select Folder** (some versions say **Select**) at the bottom of that
   Windows window. Choose the **extension folder itself**, not a file inside it
   and not its `icons` subfolder.
8. The browser's Extensions page should now show **Awesome Downloader
   Integration**. Make sure its switch is on. Leave Developer mode on while using
   this unpacked preview extension.
9. Return to Awesome Downloader and click **Refresh**. The selected browser's
   card changes to **Connected** after the extension is found and its local
   connector is registered. No extension ID or commands need to be entered.
10. Return to the video website, refresh the page, and play the video briefly.
    Look for **Download this video**, then follow the download steps below.

### Which folder should I choose?

The exact location for your computer is displayed as **Extension folder** in the
selected browser's guide. A normal installed copy uses:

`C:\Users\YOUR-WINDOWS-USERNAME\.awesome-downloader\BrowserIntegration\extension`

That path is an example; **Copy extension folder path** copies your actual path
with your own Windows username. **Show folder** opens that folder in
File Explorer if you want to inspect it. It contains `manifest.json` and an
`icons` folder. You select the enclosing `extension` folder, not `manifest.json`.
Do not move or delete this folder after loading it into your browser.

### If setup does not work

- **“Manifest file is missing or unreadable”:** Cancel the folder selection and
  click **Show folder** in Awesome Downloader. Confirm that the opened
  folder contains `manifest.json`. Return to the Extensions page, choose **Load
  unpacked**, and select that exact opened `extension` folder—not the app's
  installation folder, Downloads, `manifest.json` itself, or the `icons` folder.
- **No connection message:** Keep the app running, confirm the extension is
  switched on in the same browser you set up, then click **Refresh** in
  the app. Reload the extension on the browser's Extensions page and retry.
- **No video button:** Refresh the video page after setup and start playback.
  Some sites and protected media are not supported.
- **No Developer mode or Load unpacked button:** A workplace or school may
  restrict extension installation. Ask its administrator about permitted setup.

Only install the extension if you trust this project. Its page/network permissions
allow it to detect media and hand the selected media session to the desktop app.
Firefox is a supported browser option. **Set up Firefox** creates its
browser-specific folder and opens Firefox's add-on setup page. Choose
**This Firefox**, then **Load Temporary Add-on**, and select `manifest.json` from
the folder shown by the app. Firefox removes a temporary add-on when it restarts;
a signed AMO release is still required for permanent consumer installation.

## Download a file or video

- For a file link, use **Add URL** in the app.
- For a supported video, play it briefly, click **Download this video**, and select
  a quality such as 1080p. Only download content you are permitted to save.
- In **Download File Info**, choose a name, folder, and category. Choose
  **Start Download**, **Download Later**, or **Cancel**.
- Start Download opens progress. On completion, use **Open** or **Open folder**.
- Repeated clicks reuse the active download. Cancel closes the progress window.

Closing the main window keeps the app in the tray. Use **Tasks → Exit** to quit.
Paused/queued YouTube sessions may expire; reselect the video in the browser if
resuming later fails. DRM, private/sign-in-required videos, and live streams are
not supported. Slow YouTube transfers remain a known limitation.

## Updates and uninstall

Awesome Downloader checks GitHub Releases for updates after startup and every
six hours. It asks before downloading and again before restarting. Active
downloads are never restarted automatically; choose **Later** and let them
finish first. You can also choose **Help → Check for updates** at any time.
After an extension update, reload your video tabs if their download button is
missing.

Uninstall through Windows **Settings → Apps**. Remove the browser extension
separately. Downloads and the `.awesome-downloader` folder in your Windows user
folder are not automatically deleted.
