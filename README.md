# Wicketline — Android App

Live cricket scoring and tournament management for long pitch and short
pitch cricket. This repository is the **Android app** (Capacitor). The
website lives in a separate repository so app work never affects the site.

## Download & install

**Latest APK (always the newest version):**
https://github.com/Aiman03-del/wicketline-app/releases/latest/download/wicketline.apk

1. Open the link above on your Android phone and download `wicketline.apk`.
2. Tap the downloaded file.
3. If Android asks, allow **Install unknown apps** for your browser/file
   manager (Settings → Apps → Special access → Install unknown apps).
4. Tap **Install**, then open **Wicketline**.

The APK file lives in this repo's **GitHub Releases** (Releases → latest →
`wicketline.apk`). The link above always points to the newest release.

## Updates

The app checks GitHub Releases on open. When a newer version exists it
shows an **Update available** prompt with a download button. Installing
the new APK over the old one keeps your data.

## Features

- Quick matches and tournaments (League, Knockout, League + Knockout,
  League + Playoffs, Groups + Knockout, Double League)
- Long pitch (international rules, free hit) and short pitch
  (six = out, custom bowling patterns)
- One-thumb scoring, undo, swap striker, ball animations
- Man of the Match, Player of the Tournament
- Email + Google login, cloud sync, public live link, scorer lock
- Tournament join code (eFootball-style room code)
- Works offline for scoring; syncs when back online

## Build

GitHub Actions builds the APK on every push to `main` and on version tags
(`v*`), and publishes it to Releases as `wicketline.apk`.

Local build:

```bash
npm ci
npm run cap:sync
npx cap open android
# Android Studio → Build → Build APK(s)
```

App id: `app.wicketline.live` · Version: 1.0.0

## Signing note

Current releases are **debug-signed** (installable directly, fine for
sharing). Before a Play Store release, create a release keystore, keep it
private and backed up (never commit it — losing it blocks app updates),
and sign release builds with it.
