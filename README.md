# JustDot — Private Cycle & Pregnancy Tracker

A local-first, privacy-first web app that tracks menstrual cycles (with a
FIGO-aligned abnormality checker) and, when needed, switches into a
gestational tracking mode with week-by-week fetal development and
ICMR-NIN nutrition targets. Everything runs entirely in the browser —
there is no backend, no account, and no analytics. All health data is
encrypted with AES-256-GCM and stored locally in IndexedDB.

## Deploying to GitHub Pages

This is a static site — plain HTML/CSS/JS, no build step — so GitHub
Pages can serve it as-is.

1. Create a new GitHub repository (or use an existing one) and push the
   contents of this folder to the repository root (or to a `/docs`
   folder — either works, you'll pick one below).

   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```

2. In the repository on GitHub: **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **Deploy from a
   branch**.
4. Under **Branch**, choose `main` and the folder you pushed to (`/root`
   or `/docs`), then **Save**.
5. GitHub will publish the site at
   `https://<your-username>.github.io/<your-repo>/` within a minute or
   two. Re-visit **Settings → Pages** for the exact URL.

That's it — no build pipeline, no environment variables, no server to
provision. The only two runtime dependencies (Dexie.js and Google Fonts)
load from public CDNs at page-load time, so they work the same way on
GitHub Pages as anywhere else.

### A couple of things worth knowing

- **iOS Safari** clears IndexedDB after about 7 days of not opening the
  site *unless* it's been added to the Home Screen. The app shows a
  one-time banner nudging iOS visitors to do that — worth knowing if you
  test on an iPhone and your data seems to vanish.
- **Passphrases can't be recovered.** There's no server, so there's no
  "forgot password" flow — mention this to anyone you share the app
  with.
- If you fork this and change the repo name, GitHub Pages project sites
  are served from a sub-path (`/your-repo/`), which is why every asset
  in `index.html` is referenced with a relative path (`css/styles.css`,
  not `/css/styles.css`). Keep it that way if you edit the HTML.

## Project structure

```
index.html            App shell + all view containers
manifest.json          PWA manifest (installable, themed icons)
service-worker.js      Offline app-shell caching
css/styles.css         Design tokens + all component styles (incl. dark mode)
js/crypto.js           PBKDF2 key derivation + AES-256-GCM encrypt/decrypt
js/db.js               Dexie/IndexedDB schema + encrypted read/write layer
js/content.js           Hormone/phase table, fetal development data, nutrition RDAs
js/figo.js             FIGO-aligned menstrual bleeding analysis engine
js/gestation.js         LMP→EDD, gestational week, nutrition target calculator
js/app.js               UI controller: gate, navigation, all five views
icons/                  App icons (192, 512, apple-touch)
```

## Architecture notes

- **Encryption model:** a passphrase is stretched via PBKDF2-SHA256
  (200,000 iterations) into a non-extractable AES-256-GCM `CryptoKey`
  that lives only in page memory for the session. Dates and boolean
  flags used for range queries (e.g. cycle date, `isBleeding`,
  `gestationalWeek`) are stored in plaintext so IndexedDB can index and
  query them; everything clinically sensitive (mood, notes, symptoms,
  volume, weight) is bundled into a single payload and encrypted with a
  fresh random IV per record before it's written.
- **Two tracking engines, one app:** `js/figo.js` powers menstrual-mode
  insights; `js/gestation.js` powers gestational-mode insights. The
  active mode is stored (encrypted) in the `AppConfig` table and re-tints
  the whole UI (moss green ↔ plum) as a visual cue that the underlying
  engine has switched.
- **Conception possibility:** the Today tab (menstrual mode) shows a
  calendar-based fertile-window estimate — Low / Elevated / Peak — grounded
  in the published fertile-window research (Wilcox et al., NEJM 1995;
  Dunson et al., Human Reproduction 1999). Ovulation isn't measured (no
  BBT/LH data), so it's back-estimated from cycle length using a ~14-day
  luteal phase and clearly labeled as an estimate, not a contraception
  method. See `Content.getFertility()` in `js/content.js`.
- **Offline-first:** `service-worker.js` caches the full app shell on
  first load (cache-first, versioned) so the app opens instantly and
  works without a connection after that first visit.
