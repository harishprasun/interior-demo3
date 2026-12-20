# Kolam Interiors: multi-customer interior design website

A premium, mobile-first interior design website (66 pages) built with plain HTML, CSS and JavaScript for GitHub Pages. One website serves many customers: each customer gets a unique demo link that shows **their** business name, phone, WhatsApp, address, map, social links, colours, fonts and selected pages, all configured in an Excel sheet. Customers can edit their site in a visual dashboard.

"Kolam Interiors" and all phone numbers, emails and addresses are placeholders.

---

## 1. What's inside

```
website/                      ← upload THIS folder to GitHub
  index.html                  home page
  about/ process/ pricing/ testimonials/ faq/ contact/ gallery/
  services/                   services hub
    home-interior/            14 service pages + hub
    office-interior/          13 service pages + hub
    commercial-interior/      13 service pages + hub
  projects/                   portfolio + 6 category pages
  privacy-policy/ terms-and-conditions/ cookie-policy/ disclaimer/ refund-and-return-policy/ sitemap/
  404.html  robots.txt  sitemap.xml  .nojekyll
  admin/                      customer dashboard (index.html) and owner tools (owner.html)
  assets/
    css/styles.css, responsive.css
    js/site-config.js         ← central configuration (default business, colours, fonts, host lock, publishing)
    js/boot.js                host lock, frame-busting, theme before first paint
    js/main.js                loads the customer profile and applies it
    js/navigation.js          mega menu + mobile drawer
    js/gallery.js             filters + lightbox
    js/editor.js              visual editor (only inside the dashboard)
    images/                   121 photos × 3 crops (phone 720×900, tablet 1200×900, laptop 1920×1080)
    video/                    hero video (phone 9:16, tablet 3:4, laptop 16:9) + showreel
  data/
    t/<demo-key>.json         one profile per customer (generated from Excel)
    services.json             all services
    image-manifest.json       which image is used on which page
    pages.json                page list used by the dashboard
owner-tools/                  ← keep PRIVATE, do not upload
  tenants.xlsx                customer sheet (has admin passwords)
  excel_to_tenants.py         Excel → data/t/*.json + demo-links.csv
  check_site.py               link / image / SEO checker
  publish-worker/worker.js    optional one-click publishing (Cloudflare Worker, free)
  generator/                  page generator (python3 generator/build.py website) if you change services
```

## 2. Put it on GitHub Pages (10 minutes)

1. Create a repository, e.g. `interiors-demo`. Upload everything **inside** `website/`.
2. Repository → Settings → Pages → Source: *Deploy from a branch*, branch `main`, folder `/ (root)`. Tick **Enforce HTTPS**.
3. Edit `assets/js/site-config.js`:
   - `security.allowedHosts`: replace `'*.github.io'` with `'yourname.github.io'` (and your custom domain, if any). The site refuses to render anywhere else.
4. Replace `https://YOUR-GITHUB-USERNAME.github.io/YOUR-REPO/` in `sitemap.xml`, `robots.txt` and the page `<link rel="canonical">` tags (one find-and-replace across the folder), or re-run the generator after editing `SITE_URL` in `generator/build.py`.
5. Your site is live at `https://yourname.github.io/interiors-demo/`. It works in any sub-folder.

To preview on your computer: open a terminal in `website/` and run `python3 -m http.server 8080`, then visit `http://localhost:8080/`. (Opening `index.html` directly from disk is blocked on purpose so offline copies don't work; set `allowFileProtocol: true` if you need it.)

## 3. Add customers (multi-tenancy)

1. Open `owner-tools/tenants.xlsx`, sheet **Customers**. One row per customer: business name, tagline, designer, phone, WhatsApp, email, address, city, areas served, map text, social links, prices, colours (`theme_preset` or `color_*`), fonts, `visible_pages`, quotas and `admin_password`.
2. Convert, either way:
   - **Browser:** open `https://yourname.github.io/interiors-demo/admin/owner.html`, drop the Excel file, download `customer-profiles.zip`, upload its `data/t/` files to the repository.
   - **Python:** `pip install openpyxl` then `python3 excel_to_tenants.py tenants.xlsx ../website https://yourname.github.io/interiors-demo/`
3. Send each customer their link from `demo-links.csv`:
   - Website: `https://yourname.github.io/interiors-demo/?demo=<demo_key>`
   - Dashboard: `https://yourname.github.io/interiors-demo/admin/?demo=<demo_key>`

The demo key is remembered on the visitor's device, so every page they open shows their business. `?demo=reset` returns to the default.

**Choose which pages each demo shows** with the `visible_pages` column, e.g. `home, about, services/home-interior/*, projects, contact`. Blank shows all 66 pages. Hidden pages vanish from menus, footer and sitemap, and show "not part of this demo" if opened directly. The **Pages** sheet lists every path.

Sample customers included: `kolam-demo-7q2x` (all pages, dark), `aaravam-demo-k8m3` (home interiors only, light theme), `tharai-demo-p4v9` (office and commercial only). Their sample passwords are in the Excel file; change them before real use.

## 4. Customer dashboard (Elementor-style)

`/admin/?demo=<key>` → sign in with the password from the Excel sheet.

- **Click any text** in the live preview and type. `*word*` gives the accent italic; `{name}`, `{city}`, `{phone}`, `{email}` fill in automatically.
- **Click any image or video** to replace it. Every slot needs a phone, tablet and laptop version:
  | Slot | Phone | Tablet | Laptop |
  |---|---|---|---|
  | Page photos | 720×900 (4:5) | 1200×900 (4:3) | 1920×1080 (16:9) |
  | Gallery photos | 720×900 (4:5) | 1200×900 (4:3) | – |
  | Hero video / poster | 720×1280 (9:16) | 960×1280 (3:4) | 1600×900 (16:9) |
  | Showreel | 720×900 (4:5) | – | 1280×720 (16:9) |
  A wrong-size upload is detected and explained, with an **Auto-crop** button (choose top / centre / bottom) and step-by-step resize instructions (Canva, Photopea, HandBrake, ffmpeg). Larger correct-ratio photos are resized automatically.
- **Sections** tab: show / hide any section; each section keeps its own last **3 changes for undo and redo** (also Ctrl+Z / Ctrl+Y).
- **Business** tab: name, phones, address, map, social links, prices, real stats (blank stats stay hidden).
- **Theme** tab: 5 presets, 8 colour pickers with a contrast warning, heading and body fonts.
- **Media** tab: usage meter for the plan quota (default **200 images, 30 videos, 1 GB**; set per customer in Excel). Uploads beyond the quota are blocked with a "billed extra" notice.
- **Pages** tab / page picker: edit any page included in the customer's plan.
- Changes are a private **draft** on that device until **Publish**. **Preview** opens the draft in a new tab.

### Publishing modes (`publish.mode` in site-config.js)

| Mode | Who publishes | Setup |
|---|---|---|
| `download` (default) | Customer downloads a ZIP and sends it to you; you upload it to GitHub | none |
| `github` | You, from the dashboard, with a fine-grained GitHub token | set `publish.repo` |
| `worker` | **Customers themselves, one click** | deploy `owner-tools/publish-worker/worker.js` to Cloudflare Workers (free); instructions at the top of the file; set `publish.endpoint` |

GitHub Pages rebuilds about a minute after each publish.

## 5. Enquiry form

The contact form opens WhatsApp with the visitor's details filled in (name, phone, service, preferred site-visit date, location, message). It does not pretend to send email. To also receive emails, create a free Formspree or Web3Forms form, put its URL in `form.endpoint` in `site-config.js`, and add the form's domain to `connect-src` in the page CSP. Call, WhatsApp and email buttons work immediately.

## 6. Copy protection, honestly

The site makes copying hard: it refuses to render on other domains or from saved files, blanks without JavaScript, blocks right-click, drag, save/view-source shortcuts and long-press saving, disables video download buttons, and tells AI crawlers and site-copier tools to stay away (`robots.txt`, `noai`). No website can be made completely un-copyable: anything shown on a screen can be screenshotted. See `SECURITY-CHECKLIST.md` for every check and its test result.

## 7. Choices made where the brief conflicted

- **Images:** freely licensed Unsplash photos, downloaded into `assets/images/` (no hotlinking), credited in `IMAGE-CREDITS.md`. No image website of your own was supplied, so `image-manifest.json` maps Unsplash photos to services. "Pooja Shelves", "Fire and Safety" and "Door System" use the closest available photos (noted in the manifest); replace them with your own.
- **Lazy loading:** all images use `loading="eager"` as the detailed spec asked; the hero still loads fast because its poster is preloaded with `fetchpriority="high"` and the video starts only after the page is shown (and never on Save-Data / 2G).
- **Reference site:** used only as a mood reference (dark, image-led). The layout, kolam geometric motif, typography and components are original. Fonts are Cormorant Garamond + Manrope, switchable per customer.
- **Testimonials, stats, awards:** none invented. Testimonials are clearly marked "Sample" placeholders until a real name is entered; stat counters stay hidden until real numbers are added.
- **ZIP name:** the brief's `…-petclinic-static-site.zip` looked like a leftover, so it is `kolam-interiors-static-site.zip`.
- **"Photographer's name"** is used as the lead designer's name; **"preferred event date"** became "preferred site-visit date".

## 8. Tested

66 pages, 11,500+ internal links and image references, 0 broken. No horizontal scroll at 320, 360, 375, 390, 393, 414, 430, 768, 820, 1024, 1280, 1366, 1440 and 1920 px across 10 page types; 0 console errors; touch targets ≥ 44 px; unique titles and descriptions; valid JSON-LD (LocalBusiness + ProfessionalService, BreadcrumbList, FAQPage only where FAQs are visible); one H1 per page with no skipped heading levels. Mega menu (mouse, keyboard, Escape, outside click) and mobile drawer (accordions, focus trap, scroll lock and restore) verified.
