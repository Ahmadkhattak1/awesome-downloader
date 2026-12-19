# Release checklist

Public source and public binaries are separate release steps. Do not publish a
download asset just because a local package command succeeds.

1. Run `npm ci` and `npm test`. CI runs them on Windows, macOS and Linux.
2. Review the source diff and export for private data and proprietary material.
3. Verify third-party license notices and provide corresponding source and build
   material for the actual bundled GPL binaries (including their linked components).
   The FFmpeg commit alone is not a complete source bundle for its external libraries.
   Mirror required source archives alongside binary release assets. Record hashes.
   Review the yt-dlp executable's bundled components too if it is included.
4. Bump `version` in `package.json`, merge, then push a matching tag
   (`git tag v0.2.0 && git push origin v0.2.0`). The **Release** workflow builds the
   Windows installer, macOS `.dmg`/`.zip` (Intel and Apple Silicon) and Linux
   AppImage/`.deb`, uploads them with checksums and the auto-update files, and
   publishes the release once every platform has built. Tags with a hyphen
   (`v0.2.0-beta.1`) are published as prereleases. To try a build without
   publishing, run the workflow manually from the Actions tab and download its
   artifacts. Test each installer on a clean machine without Node.js: install,
   launch, extension setup, native handoff, download with audio, completion,
   update, and uninstall.
   macOS signing is optional: add the repository secrets
   `MAC_CERTIFICATE_P12_BASE64`, `MAC_CERTIFICATE_PASSWORD`, `APPLE_ID`,
   `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` (Apple Developer ID) to sign
   and notarize. Without them the app is ad-hoc signed and users approve it once.
5. Publish a **prerelease** until the clean-machine checks and known limitations
   are documented. Attach installer, checksums, notices, and required source assets.
6. Never attach research, browser profiles, diagnostics with media URLs, or user data.
7. Enable repository Issues and private vulnerability reporting. Review incoming
   pull requests; contributors do not need write/admin access to submit them.

Current gates: GitHub authentication, dependency source-distribution audit,
clean-machine installer QA, and first release publication. Code signing and browser
store publication are not configured. Do not advertise them as available.
