# MY MONEY – Family Finance Manager

An offline-first, installable family finance app (PWA) for India. Currency: INR (₹). Android-first, works on desktop too.

## Features (v1.0)
Income and expense tracking, family-member labels, Personal / Family Shared tags, Cash / Bank / UPI / Other accounts with opening balances, dashboard, history with search and filters, monthly and category budgets (warning at 80%, over-budget at 100%), savings goals, manual loan and EMI tracker, Khata (Lena–Dena) ledger for money you gave to or got from people, reports, CSV export, JSON backup and restore.

## Run / deploy on GitHub Pages
1. Create a public repository named `my-money`.
2. Upload all files from this folder (keep the `icons` folder) to the `main` branch root.
3. Repository **Settings → Pages → Build and deployment → Deploy from a branch → main / (root) → Save**.
4. Open `https://<your-username>.github.io/my-money/` (the link appears in the Pages settings after about a minute).

To try it locally, run `python3 -m http.server` inside this folder and open `http://localhost:8000`. Service workers need http(s); opening `index.html` directly from disk will not install the PWA.

## Install on Android
Open the live URL in Chrome, then menu → **Install app** / **Add to Home Screen**.

## Offline behaviour
After the first successful load, the app shell is cached and all records are in IndexedDB, so the app opens offline. Offline support is **not** cloud sync.

**For developers:** the service worker serves cached files first. When you change any file, bump `VERSION` in `service-worker.js`; users then see an "Update" prompt.

## Backup and restore (important)
Data lives only in this browser on this device. Clearing browser or site data can erase it.
- **More → Settings & backup → Export full backup (JSON)** regularly and store the file safely.
- **Restore from backup** validates the file first. An invalid file changes nothing, and the restore runs as a single database transaction, so a failure keeps your current data. Restore replaces all current data.
- **Export transactions (CSV)** is for spreadsheets only and cannot be restored.

## Calculations
- Amounts are stored as integer paise, so there are no floating-point errors. Display uses Indian grouping (₹1,52,430).
- Account balance = opening balance + income − expenses. Total balance = sum of active accounts.
- Dates are local calendar dates (`YYYY-MM-DD`); months are filtered by local month.
- **Loans and EMI:** a loan's outstanding amount is a liability tracked separately and is never subtracted from balances by itself. When you tap **Mark EMI paid**, the app (1) records one expense (category "EMI & Loans", account you pick) so your balance drops once, and (2) lowers the loan outstanding by the amount paid. Interest is not split out. Loans do not create transactions otherwise, so nothing is deducted twice.
- Savings goals are tracked separately; contributions and withdrawals do not change account balances.

## Khata (Lena–Dena)
Add a party (person), then record **You gave** or **You got** entries. Balance = gave − got: positive means *you will get* that amount, negative means *you will give*. **Settle up** records the opposite entry for the full balance. **Share statement** uses the phone's share sheet (or copies the text); no data is put in a URL. Khata is a separate ledger and does not change account balances; add a normal transaction too if you want it reflected in an account. Khata data is included in JSON backups (older backups without Khata still restore).

## Limitations
- Local to one browser and device. No cross-device sync, no shared live ledger.
- Member names are labels, not secure accounts. There is no login.
- No bank, UPI or card integration, no SMS reading, no automatic import.
- Never enter PINs, OTPs, passwords, Aadhaar/PAN or banking credentials anywhere in the app.
- Fonts use the system serif and sans-serif stack so the app works fully offline.

## Files
`index.html`, `styles.css`, `app.js` (UI and logic), `db.js` (IndexedDB storage module), `manifest.json`, `service-worker.js`, `icons/`, `README.md`.
