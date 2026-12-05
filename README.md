# CommunityLoop

**Every flyer. Every neighbor. In the loop.**

CommunityLoop is an AI community board for Bay Area suburbs. Snap a photo of a paper flyer and it becomes a clean digital post that anyone can read in six languages, ask questions about out loud, and trust, because LoopGuard checks every event before it goes live.

Built for an AI hackathon, with English learners, immigrant families, seniors and students in mind.

## Highlights

- **Snap a flyer:** finds the edges, straightens the photo, removes glare and tape, and fills in only what is clearly printed. Nothing is guessed.
- **Flyer Board:** upcoming events at the top, newest posts first, RSVP or "Interested" in one tap.
- **For every neighbor:** six languages (English, Spanish, Chinese, Vietnamese, Hindi, Tagalog), voice questions, and plain-language rewrites.
- **Safety:** LoopGuard blocks fake places and scams, a person reviews each event before it goes live, and an AI moderator keeps chat kind.
- **Organizers:** scheduled posts, targeting, analytics, a Community Gap Finder and one-tap sharing to social media (simulated in this prototype).

---

## Quick start

**You need:** [Node.js](https://nodejs.org/) 18 or newer, and [Git](https://git-scm.com/downloads).

```bash
git clone https://github.com/YOUR-USERNAME/communityloop.git
cd communityloop
npm start
```

Open **http://localhost:5173** in your browser.

`npm start` builds the app into `dist/index.html` and starts a small local server. The app itself has no dependencies to install.

### Running without an API key

You don't need a key to try the app. Without one, the terminal says `AI features: OFF` and the app loads with the 14 sample flyers. Data you add is saved in your browser.

- **Works as usual:** Flyer Board, flyer details, RSVP and "Interested", creating posts by hand, the review queue, organizer tools, voice input, and switching the menus to any of the six languages.
- **Simpler version:** LoopGuard still runs its built-in checks, like blocking made-up locations. The chat moderator still hides phone numbers and emails and blocks obvious scams. Ask Loop and Plan my weekend search the flyers by keyword. The Gap Finder counts events. Flyer design uses a basic layout.
- **Needs a key:** reading a flyer photo (you can still upload one and type in the details yourself), translating flyer text, "Ask about this flyer", and Simplify.

### Turn on the AI features (optional)

A key turns on everything above: flyer scanning, translation, "Ask about this flyer", Simplify, and the AI versions of LoopGuard, the chat moderator, Ask Loop, Plan my weekend, the Gap Finder and flyer design.

1. Get a key at [console.anthropic.com](https://console.anthropic.com/). API use is billed by Anthropic.
2. Copy the example settings file and add your key:
   ```bash
   cp .env.example .env
   ```
   Then open `.env` and fill in `ANTHROPIC_API_KEY=`.
3. Run `npm start` again. The terminal should say `AI features: ON`.

Your key stays in `.env` on your computer and in the local server. It is never sent to the browser, and `.env` is listed in `.gitignore` so it won't be uploaded to GitHub.

### Voice input

Voice questions use your browser's built-in speech recognition. They work in Chrome and Edge; allow microphone access when asked.

---

## Test

| Command | What it checks | Setup needed |
|---|---|---|
| `npm test` | Build output, sample data and the local server (AI requests use a fake API, so no key or internet needed) | None |
| `npm run test:e2e` | The app in a real browser: the board loads, every screen opens, RSVP works, LoopGuard blocks a fake location, the review queue, and switching languages | `npm install` then `npx playwright install chromium` (one time) |
| `npm run test:all` | Both of the above | Same as above |

The browser tests keep AI off and set the date to December 6, 2026, so results are the same on every machine.

---

## Project structure

```
communityloop/
├── src/
│   ├── app.html           The whole app: HTML, CSS and JavaScript in one file
│   ├── local-runtime.js   Connects the app to the local server's AI and the browser's voice input
│   ├── demo.json          The 14 sample flyers
│   └── icon.png           App icon (embedded during the build)
├── assets/logo.png        Full logo
├── scripts/build.mjs      Builds dist/index.html from src/
├── server.mjs             Local server: serves the app and forwards AI requests
├── tests/                 Unit tests (Node) and browser tests (Playwright)
├── .env.example           Settings template (copy to .env)
└── package.json           Commands: start, build, test
```

## How it works

- **Frontend:** one HTML file with plain JavaScript, no framework. The flyer cleanup (edge finding, perspective correction, glare and tape repair) is our own JavaScript image pipeline running in the browser.
- **AI:** Claude models. A vision model reads flyer photos and marks glare and tape. Language models translate, simplify, plan, moderate chat and power LoopGuard's checks. Quick tasks use `claude-haiku-5-5`; harder ones use `claude-sonnet-5-5`. You can change both in `.env`.
- **Data:** when you run it yourself, everything (posts, RSVPs, points, settings) is saved in your browser's local storage, so each browser has its own board. The hosted version on claude.ai uses a shared real-time database so a whole town sees the same board.

## Good to know

- **Sample dates:** the sample flyers are dated December 11 to 20, 2026. After that they show as past events. Edit the dates in `src/demo.json` and rebuild to refresh them.
- **Start over:** clear the site data for `localhost:5173` in your browser settings to return to the sample flyers.
- **Social sharing is simulated.** Real posting would need developer apps with Instagram, TikTok and others, with sign-in handled on a server.
- **Prototype:** community posts may contain mistakes. The app shows a notice saying so on every flyer.

## Troubleshooting

| Problem | Fix |
|---|---|
| "Port already in use" | Add `PORT=3000` to `.env` (or any free port), then run `npm start` again. |
| "dist/index.html not found" | Run `npm run build`, or use `npm start`, which builds first. |
| AI says it couldn't answer | Check that the key in `.env` is correct and your Anthropic account has credit. The terminal shows the error. |
| `npm run test:e2e` can't find a browser | Run `npx playwright install chromium` once. |
