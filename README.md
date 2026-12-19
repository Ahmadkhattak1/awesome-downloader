# Awesome Downloader

A download manager for Windows, macOS and Linux with a compact desktop interface
and browser video buttons. Original open-source implementation; not affiliated with Internet
Download Manager and not a complete feature-for-feature replacement.

**Early preview:** Private/sign-in-required, DRM and live media are unsupported. Please report bugs
without sharing session tokens or signed media links.

**[Download Awesome Downloader for Windows, Mac or Linux](https://ahmadyaseen.com/awesome-downloader/)** at
ahmadyaseen.com/awesome-downloader. The page picks the right file for your computer.

## Just want to use it?

Open the [latest release](https://github.com/Ahmadkhattak1/awesome-downloader/releases/latest)
and download the file for your computer:

- **Windows:** `Awesome-Downloader-Setup.exe`
- **macOS:** the `.dmg` ending in `mac-arm64` (Apple Silicon) or `mac-x64` (Intel)
- **Linux:** the `.AppImage`, or the `.deb` for Debian/Ubuntu

Then see the [installation and usage guide](docs/INSTALL.md). No GitHub account,
Node.js, or developer tools are needed for the desktop app.

The builds are unsigned previews, so Windows and macOS warn on first launch (the
guide shows how to continue). Browser video buttons require one manual "Load
unpacked" setup; browser-store listings are not available everywhere.

## Features

- HTTP(S) downloads with parallel ranges where the server supports them.
- Pause/resume for supported transfers, history, scheduling and speed limits.
- Chrome, Edge, Brave, and Opera media detection and quality selection; selected video/audio tracks
  are combined locally with FFmpeg.
- Download File Info with save location, category, Download Later, Start and Cancel.
- Separate progress and completion windows, duplicate-active-download prevention.

YouTube uses captured browser-session data and the GoogleVideo SABR transport
library. It is not a promise of universal site support or DRM circumvention.
The legacy manual watch-URL resolver optionally uses yt-dlp; browser quality
selection does not invoke it. Firefox YouTube capture has not reached parity.

## Develop

On Windows, macOS or Linux with Node.js 22+:

```sh
npm ci
npm test
npm start
```

`npm run dist` builds the Windows NSIS installer, `npm run dist:mac` builds macOS
`.dmg` and `.zip` files for Intel and Apple Silicon (run it on a Mac), and
`npm run dist:linux` builds a Linux AppImage and `.deb`. None of them publish.
See [release requirements](docs/RELEASING.md) before distributing any build.
Pushing a tag such as `v0.2.0` that matches `package.json` runs the Release
workflow, which builds all three platforms and publishes one GitHub release.
Current builds are unsigned. Version 0.1.1 and later can check GitHub Releases
for updates and always ask before downloading or restarting; macOS builds open
the release page instead of updating in place.

The optional legacy extractor is described in [THIRD-PARTY.md](THIRD-PARTY.md).
Do not commit its executable. `npm ci` installs the locked media dependencies.

## Contribute

**New contributor? Start with the [contributor guide and roadmap](docs/CONTRIBUTOR-START-HERE.md).**
It explains the current project stage, issue labels, dependency order and how
to agree on a task before coding. Major goals are delivered through focused,
reviewed PRs; planned platform support is not yet released support.

Bug reports, tests, documentation and pull requests are welcome. See
[CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
You can fork the project and submit a pull request without repository write access.

High-priority work: YouTube throughput and session refresh, clean-machine
installer testing, browser-store packaging, and accessibility.

## Privacy and licensing

Media request credentials are held in memory, not stored in download history.
History and browser-integration configuration are stored locally in
`%USERPROFILE%\.awesome-downloader`. The bridge is authenticated and loopback-only.
Do not publish this directory or browser profiles in issues.

Original project code is [MIT licensed](LICENSE). Third-party components retain
their own licenses, including GPL-covered FFmpeg components; see
[THIRD-PARTY.md](THIRD-PARTY.md). Proprietary binaries, extracted evidence, local
research and test screenshots are not part of the public source.
Only download content you are permitted to save.
