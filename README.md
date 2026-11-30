# Property Searcher — deploy guide (Cloudflare, ~15 minutes)

What you get: search + filters, online AI search & chat (Cloudflare Workers AI, free tier),
**Add inventory** (anyone, optional passcode, photos), shared database, per-lister inventory pages,
shortlist, WhatsApp enquiry buttons, 361 listings from your sheet, Drive photos.

## Folder layout
```
public/            the website (index.html, style.css, app.js, config.js, properties.json, photo-map.json)
functions/api/     the backend (API, AI, uploads, photo proxy)  — deployed automatically
schema.sql         database tables
wrangler.toml      Cloudflare settings
scripts/sync-photos.mjs   links your Google Drive photos to properties
```

## Step 1 — Install tools (once)
Install Node.js 18+ from nodejs.org, unzip this folder, open a terminal inside it, then:
```
npx wrangler login
```
(Browser opens → log in to your Cloudflare account → Allow.)

## Step 2 — Create the database
```
npx wrangler d1 create propertysearcher-db
```
Copy the `database_id` it prints into `wrangler.toml` (replace PASTE-YOUR-D1-DATABASE-ID-HERE). Then:
```
npx wrangler d1 execute propertysearcher-db --remote --file=schema.sql
```

## Step 3 — Create photo storage (for photos people upload)
```
npx wrangler r2 bucket create propertysearcher-photos
```
(R2 needs a payment method on file; the free allowance is 10 GB.)

## Step 4 — Link your Google Drive photos
1. In Drive, share the photo folder as **Anyone with the link → Viewer** (it must stay public).
2. Go to console.cloud.google.com → create a project → **APIs & Services → Library → Google Drive API → Enable**.
3. **Credentials → Create credentials → API key** → copy it.
4. Run (Mac/Linux):
   `GOOGLE_API_KEY=PASTE_KEY node scripts/sync-photos.mjs`
   Windows PowerShell: `$env:GOOGLE_API_KEY="PASTE_KEY"; node scripts/sync-photos.mjs`
5. It writes `public/photo-map.json` and `photo-report.txt` (properties it could not match).
   To fix one, add it to `manual-photo-map.json`: `{"P003": "<drive folder id>"}` and re-run.

## Step 5 — Your details
Edit `public/config.js`: put your WhatsApp number (country code, digits only, e.g. 971501234567).

## Step 6 — Deploy
```
npx wrangler pages project create propertysearcher --production-branch main
npx wrangler pages deploy public --project-name propertysearcher
```
Your site is live at `https://propertysearcher.pages.dev`.

## Step 7 — Secrets (recommended)
```
npx wrangler pages secret put GOOGLE_API_KEY --project-name propertysearcher
npx wrangler pages secret put ADMIN_KEY --project-name propertysearcher
```
- GOOGLE_API_KEY (same key as Step 4): backup route for loading Drive photos.
- ADMIN_KEY (make up a long password): lets you delete spam listings, e.g.
  `curl -X DELETE https://YOURSITE/api/listings/U12345678 -H "x-admin-key: YOURKEY"`

Then run the deploy command from Step 6 once more so the secrets are picked up.

## Custom domain
Cloudflare dashboard → Workers & Pages → propertysearcher → Custom domains.

## Updating later
Change files → run the Step 6 deploy command again. New photos in Drive → re-run Step 4, then deploy.

## How the features work
- **AI search**: type a sentence and press Enter. If the AI is unreachable it falls back to built-in smart search.
- **AI advisor** (✨ button): answers only from real listings and links to them.
- **Add inventory**: paste a WhatsApp message and AI fills the form. Passcode optional:
  with it, only the lister can edit/mark sold/delete; without it the listing is permanent.
  A name already protected by a passcode can’t be reused by someone else.
- **Theme**: change colours/fonts in the first lines of `public/style.css`.
- Listings from the spreadsheet are read-only (`public/properties.json`); to refresh them, replace that file and redeploy.

## EASIER photo option (no Google API key)
1. Drive: right-click the photo folder → Download → unzip.
2. Copy the unzipped area folders into `public/photos/`.
3. Run `node scripts/local-photos.mjs` (writes photo-map.json; unmatched list in photo-report.txt).
4. Deploy (Step 6).

## Photos & videos (already linked)
`public/photo-map.json` (47 properties) and `public/video-map.json` (5 properties) hold Google Drive file IDs.
The Drive folder must stay shared as **Anyone with the link**. Videos play through Drive's preview player.
To add more: put the file ID under the property ID (e.g. "P003") in those files and redeploy.

## Every photo & video (live from Drive)
- Each linked property has an **📁 All photos & videos** button that shows its whole Drive unit folder live.
- The header **📁 Media library** shows every area folder (and the main folder) live, so nothing in Drive is left out.
- Folder IDs: `public/folder-map.json` (property -> unit folder) and `public/library.json` (area folders).
- Requires the Drive folder to stay shared as "Anyone with the link".
