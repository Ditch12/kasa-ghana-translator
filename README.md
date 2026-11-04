# Kasa

**A translation studio and language atlas for Ghanaian languages.**

Kasa translates between English and Ghana's living languages, keeps every documented Ghanaian language on the map, and gives learners a small phrasebook to start with. It runs on plain Node.js with no build step and no npm dependencies.

```
Live translation   7 Ghanaian languages + English
Language atlas     101 languages and varieties
Phrasebook         20 everyday phrases in 7 languages
Voice             Recorded speech where available, device voice as fallback
Interface         Warm, editorial, responsive, light + dark, no sign-up
```

## Run it

Requires **Node.js 20 or newer**.

```powershell
node server.mjs
```

Then open <http://127.0.0.1:4173>.

No install step is needed. To use the npm scripts (if PowerShell execution policy allows them):

```powershell
npm start        # start the server
npm run dev      # restart on file changes
npm run phrasebook  # regenerate the phrasebook from public providers
```

## Deploy to Netlify

The repository includes `netlify.toml`, which tells Netlify to publish the `public/` directory. Connect the repository to Netlify and deploy with the default build settings; there is no build command.

This serves the static interface, atlas and phrasebook. The translation, recorded voice and feedback endpoints are implemented by `server.mjs`; Netlify's static hosting does not run that server. Those API features need a separately hosted Node server or a Netlify Functions implementation.

## What works today

| Language | Code | Translation route |
| --- | --- | --- |
| English | `en` | Bridge language; Google Translate + Khaya AI |
| Twi | `twi` | Google Translate, Khaya AI fallback |
| Fante | `fat` | Khaya AI |
| Ewe | `ewe` | Google Translate, Khaya AI fallback |
| Ga | `gaa` | Google Translate, Khaya AI fallback |
| Dagbani | `dag` | Khaya AI |
| Gurene (Frafra) | `gur` | Khaya AI |
| Kusaal | `kus` | Khaya AI |

- **English ↔ Ghanaian language** goes to the strongest available engine and falls back to the other.
- **Ghanaian ↔ Ghanaian** routes through English and labels itself as a cross-language route rather than pretending a direct model exists.
- **Atlas-only languages** are documented and searchable but clearly marked as not yet machine-translated.
- **Voice** uses the Khaya preview TTS endpoint for supported languages; if that is unavailable, the browser's own speech synthesis voices are used as a fallback.

The remaining languages in `public/data/languages.js` are the atlas: they are visible, searchable and requestable, but no machine-translation model is connected to them yet.

## Configuration

Copy `.env.example` to `.env` (or set environment variables) to change the setup.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4173` | Local server port |
| `HOST` | `127.0.0.1` | Bind address |
| `KHAYA_MODE` | `demo` when no key | `demo` uses Khaya's public preview endpoint; `official` uses the subscription API |
| `KHAYA_API_KEY` | empty | Subscription key for `KHAYA_MODE=official` |
| `KHAYA_BASE_URL` | `https://translation-api.ghananlp.org` | Official API base URL |
| `AI_TRANSLATE_BASE_URL` | empty | Optional OpenAI-compatible endpoint for an AI bridge |
| `AI_TRANSLATE_API_KEY` | empty | Key for the AI bridge |
| `AI_TRANSLATE_MODEL` | `gpt-4o-mini` | Chat model used by the AI bridge |

The public Khaya preview endpoint is convenient for demos, but it has no service guarantee. For a real deployment, subscribe at <https://translation.ghananlp.org/>, set `KHAYA_MODE=official` and provide `KHAYA_API_KEY`.

The optional AI bridge is disabled by default. When configured, it extends translation to atlas-only languages and acts as a fallback for the live ones. Results from it should be treated as drafts.

## API

The front end talks to the local server only; provider credentials never reach the browser.

### `POST /api/translate`

```json
{
  "text": "Good morning, how are you?",
  "source": "en",
  "target": "twi"
}
```

```json
{
  "translation": "Anɔpa pa, wo ho te dɛn?",
  "source": { "code": "en", "name": "English" },
  "target": { "code": "twi", "name": "Twi" },
  "provider": "google",
  "providerLabel": "Google Translate",
  "via": null,
  "cached": false,
  "latencyMs": 534,
  "warnings": []
}
```

Errors use an `{ "error": { "code", "message", "details" } }` shape. `LANGUAGE_NOT_LIVE` (HTTP 422) means the language is in the atlas but has no engine yet.

### `POST /api/tts`

```json
{ "text": "Akwaaba", "language": "twi" }
```

Returns `audio/wav`. Responses are cached in memory.

### `POST /api/feedback`

Accepts translation ratings, language requests and phrasebook review requests. Records are appended to `data/feedback.jsonl`. The file is created on first use and ignored by git.

### `GET /api/config` and `GET /api/health`

Config exposes coverage counts, provider modes and feature flags. Health returns uptime and the current time.

## Project layout

```
server.mjs                  Node HTTP server, provider routing, caching, rate limits
public/
  index.html                Page structure
  styles.css                Entire visual system (no framework)
  app.js                    Client state, translation, atlas, phrasebook, history
  favicon.svg
  data/
    languages.js            101-language atlas and live coverage flags
    phrasebook.js           20 curated phrases × 7 languages
scripts/
  fetch-phrasebook.mjs      Regenerates the phrasebook from public providers
data/                       Runtime feedback log (gitignored)
.env.example                Configuration template
```

## Design notes

- **No build step.** Plain HTML, CSS and ES modules keep the project easy to read, host and fork.
- **Provider honesty.** The UI says whether a result came from Google Translate, Khaya AI, or a two-step cross-language route. It never presents an atlas-only language as translated.
- **The atlas is the point.** Machine translation coverage is still thin for many Ghanaian languages. Keeping every documented language visible makes that gap legible and gives speakers a way to request coverage.
- **Local-first history.** Translation history lives in `localStorage` only. No account, no analytics.
- **Small guardrails.** Per-IP rate limits, a 1,000-character translation cap, request-size limits, input validation and `no-store` caching for HTML/CSS/JS.

## Data sources and credits

- **Glottolog** for the catalogue of Ghanaian languages and language families.
- **Khaya AI / GhanaNLP** for Ghanaian-language translation, speech and language data.
- **Google Translate** for additional Twi, Ewe and Ga coverage.
- **Wikipedia** for background reading on the languages of Ghana.

Language names, spellings and speaker estimates vary between sources. Corrections from speakers are welcome and can be filed through the app's feedback buttons.

## Caveats

Machine translation for low-resource languages is imperfect. The phrasebook and translations are starting points, not substitutes for a fluent speaker — especially for ceremonies, legal matters, health care and anything safety-critical. The atlas includes reconstructed, macrolanguage, sign-language and constructed entries alongside everyday spoken languages; the `group` and `family` fields say which is which.
