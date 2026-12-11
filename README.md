# WordCard — Desktop Word Card

A floating desktop word-card widget for Windows: bundled exam wordbooks, auto-rotation, flip to reveal definitions with Merriam-Webster example sentences, and simplified spaced-repetition review.

## Features

- Frameless semi-transparent card, always on top and draggable; position / size / opacity persist across restarts
- Bundled wordbooks: CET-4 / CET-6 / Kaoyan (postgraduate exam) / IELTS / TOEFL, selectable in any combination
- Click to flip; auto-rotation (front N seconds → back N seconds → next word, 5–60 s adjustable, pauses on hover)
- Rating buttons (Know / Fuzzy / Unknown) drive a simplified Leitner spaced repetition (1 / 2 / 4 / 7 / 15 days, 1 day, 10 minutes)
- Part-of-speech tags on the card back (n. / v. / adj. …, sourced from Merriam-Webster)
- Merriam-Webster Learner's Dictionary example sentences (cached locally; graceful fallback when offline or without a key)
- System tray; global shortcuts: Alt+W show/hide, Alt+N next word
- "Launch at login" toggle in Settings (maintains the Windows startup entry automatically)
- Learning progress and example cache stored in `%APPDATA%\WordCard\`

## Example Sentences API Key (free)

1. Register at <https://dictionaryapi.com/register/index> and select **Learner's Dictionary** and **Collegiate Dictionary**.
2. Copy both API keys from your account page.
3. Card gear icon → Settings → paste the **Learner's** key (primary) and the **Collegiate** key (optional fallback) → Save.

The Learner's Dictionary is queried first; when a word has no entry there, the app automatically falls back to the Collegiate Dictionary (wider headword coverage).

## Install / Run

- **Installer**: run `WordCard-Setup-<version>.exe` from Releases; choose an install directory (D: recommended).
- **Portable** (for machines that block unsigned installers): download `WordCard-portable-<version>.zip`, extract anywhere (e.g., `D:\WordCard`), run `WordCard.exe`; right-click the exe → Send to → Desktop shortcut. Same features; data still lives in `%APPDATA%\WordCard`.
- **Dev mode**: see Development below.

## Development

```bash
# Node.js portable install lives at D:\nodejs on the original machine
export PATH="/d/nodejs:$PATH"
npm install
npm start        # dev run
npm test         # unit tests (SRS / store / example parsing / wordbook validation)
npm run icons    # regenerate icons
npm run fetch:wordbooks   # re-download bundled wordbooks
npm run dist     # build NSIS installer + portable zip (dist/)
```

## Data Sources & License

- This repository is licensed under [GPL-3.0](LICENSE).
- Wordbook data comes from the open-source [qwerty-learner](https://github.com/RealKai42/qwerty-learner) project (GPL-3.0), converted by `scripts/fetch-wordbooks.mjs` and bundled under the same license.
- Example sentences come from the Merriam-Webster Learner's Dictionary API (free account, non-commercial use); sentences are not redistributed—only cached locally.
- For personal study use only.

## Manual Smoke Checklist

1. Launch → card appears, stays on top, draggable; position restored after restart.
2. Click to flip → definitions / examples render; graceful fallback without a key.
3. Rating buttons → advance to the next word; due logic works after restart (unknown words reappear after 10 minutes).
4. Tray: show/hide, next word, settings, quit.
5. Shortcuts: Alt+W / Alt+N (tray balloon when occupied).
6. Settings: switch wordbooks, adjust interval / opacity / size take effect immediately; reset progress; launch-at-login toggle.
7. Offline launch → study works, examples degrade gracefully.
8. Installed or portable build repeats 1–5.
