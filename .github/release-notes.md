## Installation

| Platform | Download |
|---|---|
| macOS (Apple Silicon) | `Antora-Studio-VERSION-arm64-mac.dmg` or `Antora-Studio-VERSION-arm64-mac.zip` |
| Windows (x64) | `Antora-Studio-Setup-VERSION.exe` (installer) or `Antora-Studio-VERSION-portable.exe` (portable) |
| Linux (x64) | `Antora-Studio-VERSION-x86_64.AppImage` or `antora-studio_VERSION_amd64.deb` |

### macOS: first start

The app is signed ad hoc but not yet with an Apple Developer ID, so macOS refuses the first start
("Apple could not verify …"). Allow it once:

1. Open the app and close the dialog.
2. Go to **System Settings → Privacy & Security** and click **Open Anyway** next to the message about Antora Studio.

Or remove the quarantine flag in Terminal (adjust the path if the app is not in Applications):

```bash
xattr -dr com.apple.quarantine "/Applications/Antora Studio.app"
```

Right-click → Open no longer bypasses this check since macOS 15.

### Updates

From 0.2 on, Antora Studio can look for new versions at start (it asks once; see Settings). It
downloads an update only after you agree and installs it when the app restarts. The portable
Windows exe and the deb package cannot update themselves; for them the app opens this page.

### Windows

The installer is not code-signed yet. If SmartScreen warns, choose **More info → Run anyway**.
