# Security checklist and test results

Tested on 20 December 2026 against a local copy served over HTTP (Chrome 13x, headless). ✅ = passed.

## Architecture (why most classic attacks do not apply)

| Risk | Status | How |
|---|---|---|
| SQL injection | ✅ Not applicable | There is no database and no server code. GitHub Pages only serves static files. |
| Database theft | ✅ Not applicable | Customer data lives in static JSON files; nothing sensitive is stored in them except a salted PBKDF2 password hash. |
| Server takeover | ✅ Not applicable | No server to attack. Optional publishing runs in a Cloudflare Worker that only accepts writes to one customer's own folder. |

## Cross-site scripting (XSS / "CSS attacks")

| Check | Result |
|---|---|
| Content-Security-Policy on every page: `script-src 'self'`, `object-src 'none'`, `base-uri 'self'`, no `unsafe-inline` for scripts or styles | ✅ |
| No inline `<script>` or `on*=` attributes in any page (the 404 page's one tiny script is pinned by SHA-256 hash) | ✅ static scan of 66 pages |
| No inline `style=""` attributes in HTML (so the CSP can forbid inline styles) | ✅ static scan |
| All customer data written with `textContent` / validated attributes, never `innerHTML` | ✅ code review |
| Test profile with `<img onerror>`, `<script>`, `javascript:` links, `data:` URLs, CSS-breaking colours, font-name injection, path traversal in media paths, HTML in alt text | ✅ all rendered as plain text or rejected; 0 dialogs, 0 injected elements, 0 requests to the attacker host |
| Colours accepted only as `#RRGGBB`; fonts only from a fixed list | ✅ |
| Media paths accepted only from `assets/…` (no `..`), this site's `blob:` previews, or the repository's raw URL | ✅ |
| Social / map links accepted only as `https:`; phone and WhatsApp reduced to digits | ✅ |
| Uploaded files limited to JPG/PNG/WebP/MP4/WebM; SVG, HTML and others refused | ✅ |

## URL manipulation and "URL poisoning"

| Check | Result |
|---|---|
| `?demo=` value must match `^[a-z0-9][a-z0-9-]{3,47}$`; `<script>…` and `../../admin/x` were ignored | ✅ tested |
| Unknown demo key falls back to the default profile and is forgotten | ✅ |
| Hidden pages (per Excel `visible_pages`) show "not part of this demo" even when the URL is typed directly | ✅ tested |
| Customer's demo key is unguessable (8 random hex characters when generated) | ✅ |
| Admin links in the dashboard accept only page paths, `https:`, `tel:` and `mailto:` | ✅ |

## Changing content in Chrome DevTools

Anyone can edit what *their own browser* shows with DevTools; that never changes the live site for anyone else. The live content can only change through a publish, which needs either the GitHub token (owner) or the customer's password checked by the Worker. ✅

## Admin dashboard

| Check | Result |
|---|---|
| Password stored only as salted PBKDF2-SHA256 (100,000 rounds) hash; plain passwords stay in the private Excel file | ✅ |
| Wrong password rejected; lock-out after 5 tries (doubling wait) | ✅ tested |
| Session expires after 2 hours or on Sign out | ✅ |
| Dashboard pages are `noindex`, `form-action 'none'`, frame only same-origin | ✅ |
| Worker re-checks the password, rate-limits, only writes `data/t/<key>.json` and `assets/uploads/<key>/`, enforces file types, sizes and plan quota, and never accepts password, limits, pages or active status from the browser | ✅ code review (deploy-time test needed once you create the Worker) |
| **Limitation:** in `download` mode (default) the login is a convenience check in the browser; real protection is that only you can upload the files to GitHub. Switch to `worker` mode for customer self-publishing. | ⚠️ by design |

## Clickjacking, framing, copying

| Check | Result |
|---|---|
| Frame-busting: pages refuse to render inside another site's frame | ✅ |
| Host lock: page wipes itself on any host not in `allowedHosts` | ✅ tested on 127.0.0.2 → "This copy of the website is not licensed" |
| `file://` copies refused (`allowFileProtocol: false`) | ✅ |
| Without JavaScript only a "please enable JavaScript" notice shows | ✅ |
| Right-click, drag, Ctrl+S/U/P, Ctrl+Shift+I/J/C and F12 intercepted; long-press save blocked by a shield layer; videos `nodownload`, no picture-in-picture | ✅ |
| `robots.txt` blocks GPTBot, CCBot, ClaudeBot, Google-Extended, PerplexityBot, Bytespider, HTTrack, wget and others; `noai, noimageai` meta | ✅ |
| **Limitation:** nothing a browser can display can be made truly un-downloadable. A determined person can screenshot or record the screen, or read files from the network tab. These measures stop casual saving, mirroring tools and well-behaved AI crawlers. | ⚠️ honest limit |

## Things GitHub Pages cannot do (and the workaround)

- No custom HTTP headers (HSTS, X-Frame-Options). Workarounds used: CSP meta tag, frame-busting script, HTTPS enforced by GitHub Pages ("Enforce HTTPS" checkbox). For full headers, put Cloudflare (free) in front of the site.
- Public repositories expose every file, including all customer profile JSON files. Keep the repository **private** (GitHub Pro allows Pages from private repos) if customers must not see each other's demo keys.

## Before each delivery

1. `allowedHosts` in `assets/js/site-config.js` lists only your real domain(s).
2. `allowFileProtocol` is `false`.
3. `tenants.xlsx` and `demo-links.csv` are **not** in the repository.
4. Every customer has a strong, unique `admin_password`.
5. Run the link/image check: `python3 owner-tools/check_site.py website`.
