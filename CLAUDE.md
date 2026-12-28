# CLAUDE.md — Nestify Desk

Read this first in every session. It holds what the code alone does not tell you: who uses
the system, how they like to work, and the decisions already taken (and why).

## What this is

**Nestify Desk** is the internal business system of **nestify**, a smart-home company
(smart switches: "bases" in lines 120 and 147, printed "covers" in types Q and S, plus
products and services). One owner runs it day to day; a few staff accounts (Admin, Sales)
may use it on the office network.

It covers: contacts (clients, dealers, partners, custom types) · price offers → agreements →
invoices → deliveries (`Transaction`) · direct sales orders (`SO-` refs) · projects with work
stages up to Handover · stock (products, bases, covers with per-size quantities) · purchase
orders and suppliers · cover printing lists · money (client payments, advances kept on a
client's account, expenses, cheque book, cash ledger) · team and payroll · reports ·
warranty certificates · branded PDF documents · backups (download, restore, auto-email) ·
users with per-area permissions and region / own-records limits · history with undo and a
recycle bin.

## The person you work with

- **Always reply in Arabic (Levantine/Palestinian dialect)**, addressing her in the
  **feminine**. Keep code, commands and UI labels in English as they appear on screen.
- She is not a developer. Explain in plain words, step by step, one command per block,
  and say what she should expect to see. Ask before anything risky to her data.
- She sends screenshots and short requests ("شيلها", "رتبهم", "بدي كبسة…"). Read the
  screenshot carefully; when a request is ambiguous about business logic, ask one
  question with options rather than guess.
- **End every change with the update commands** for her PC:
  ```
  cd "C:\Users\e-life center\Documents\nestify"
  git pull origin main
  ```
  add `C:\xampp\php\php.exe artisan migrate` when a migration was added, then
  "اعملي Ctrl+F5 بالمتصفح".
- Summarise what changed in user terms (which page, which button, what it does now),
  mention what you tested, and send a screenshot of the result when it is visual.

## Branches

- **`main`** = the stable version she runs. Her PC tracks `main`.
- Work on a `claude/...` branch. Merge (fast-forward) into `main` only when she confirms
  the change is good, or when she explicitly asks for it to go live.
- **`release/v1.0`** = frozen snapshot of 28 Dec 2026 (first stable version, after the
  MariaDB 10.11 upgrade). Never push to `release/*`; make a new `release/vX.Y` for a new
  snapshot. (Tags cannot be pushed from the cloud session.)
- Commits: `git -c user.name="Claude" -c user.email="noreply@anthropic.com" commit`.

## Stack and layout

- **Laravel 12 / PHP 8.2+** JSON API under `/api` (`routes/web.php`), session auth.
  Middleware: `perm:area,level` (permissions), `history` (`app/Http/Middleware/RecordHistory.php`,
  whose `LABELS` map names each action for the history/undo list — add a label for new routes).
- **Frontend is plain HTML/CSS/JS, no build step**:
  - `resources/views/app.blade.php` — all views/sections and static markup.
  - `public/assets/js/app.js` — the whole client (~6k lines). Key helpers: `state`,
    `reload()`, `api`, `send(method, path, body, done, okMsg)`, `openForm(title, groups,
    onSave, onDelete)` (return `false` from onSave to keep the form open), `$`, `esc`,
    `num`, `money`, `fmtDate`, `toast`, `can(area, level)`, `isLive`, `txBalance`,
    `txTotal`, `openTx`, `openDoc` (printable documents), `figure`, `wireSegmented`.
    Months use `addMonths(YYYY-MM, n)`; dates use `addMonthsToDate(iso, n)` — do not
    create another function with either name.
  - `public/assets/css/app.css` — brand colours as CSS variables at the top.
- Models in `app/Models`, controllers in `app/Http/Controllers/Api`, shared logic in
  `app/Support` (Permissions, History/Undo/RecycleBin, Backups/BackupMailer, Installer,
  TableColumns, BigValues).
- Tests: `tests/Feature` (SQLite). CI: `.github/workflows/ci.yml`.

## Before every push

1. `php -l` on changed PHP; `node -e "new Function(require('fs').readFileSync('public/assets/js/app.js','utf8'))"` for JS syntax.
2. `php artisan test` — all must pass (118 at the time of writing). Add a feature test for
   new server behaviour.
3. For UI changes, check in a real browser: `php artisan serve --port=8130` with the SQLite
   `.env`, then a Playwright script (Chromium is preinstalled; `require('playwright')`).
   Demo login: `owner@example.com` / `change-me-now` (`php artisan db:seed --class=DemoSeeder`).
   Take a screenshot and send it to her when the change is visible.

## Her setup (main PC)

- Windows, **XAMPP** in `C:\xampp`, project in `C:\Users\e-life center\Documents\nestify`.
- Apache serves the app on **port 8000** (`setup-apache.bat`); other office PCs use
  `http://192.168.1.200:8000` (static IP set in Windows; firewall rule "Nestify Apache").
- Database: **MariaDB 10.11.20** (upgraded from XAMPP's 10.4 with `upgrade-mariadb.ps1`;
  the old copy is in `C:\xampp\mysql-10.4`, the export in `C:\xampp\mysql-upgrade-backup`).
- She starts and stops everything with the **"Nestify" desktop window** (`nestify.ps1`):
  it starts MySQL + Apache, opens the site, checks/repairs MySQL's system tables at start,
  restarts MySQL if it stops, logs to `storage\logs\launcher.log`, and on close shuts MySQL
  down properly. Tell her to close the system from that window, never by killing MySQL.
- Downloaded PDFs are also saved on the main PC in `Documents\Price offers\<client>\`
  (setting in Company settings → Your data); other PCs can pick a local folder
  (needs a Chrome flag for the LAN address).

## Online copy (cPanel hosting at Injazat)

- Live at **https://desk.nestify.ps** since 28 Dec 2026. Files in
  `~/public_html/desk.nestify.ps` (the cPanel forces document roots inside public_html, so
  the root `.htaccess` sends everything to `public/` and lets `/.well-known/` through for
  SSL). cPanel's own files there (php.ini, .user.ini, cgi-bin, .well-known) must be kept.
- Account PHP is 8.3 for the whole account (per-domain PHP is disabled by the host).
  Database `nestiqyc_desk`, user `nestiqyc_desk`, installed with the web installer.
- **Updating it** (no GitHub link yet: her Gmail/GitHub login was locked): run
  `./build-deploy.sh`, send her `nestify-desk.zip`; she uploads it to the home folder and
  runs in cPanel Terminal:
  `cd ~/public_html/desk.nestify.ps && unzip -o -q -j ~/nestify-desk.zip nestify-desk/update.sh -d . && bash update.sh --zip`
  (backs up the DB to `~/nestify-backups`, maintenance mode, copies the code keeping .env,
  storage and the hosting files, migrates). Once a read-only deploy key is added on GitHub
  (port 443 via ssh.github.com), `bash update.sh` pulls `main` instead.
- Only one copy (office or online) should be used for real work at a time; data moves
  between them with Download backup → Restore from a backup.

## Database rules (learned the hard way)

- XAMPP's MariaDB 10.4 crashed (access violation) on `information_schema.columns` and on
  updates of rows written before an "instant" ADD COLUMN. The real cause turned out to be
  damaged system tables (`mysql.columns_priv`, `mysql.db`) plus 10.4 bugs; it was fixed by
  repairing them and upgrading to 10.11. The workarounds stay in the code and are harmless:
  - read column lists with `App\Support\TableColumns::of()`, not the schema builder;
  - migrations that alter tables use `ALGORITHM=COPY`-style rebuilds on MySQL/MariaDB;
  - avoid new `information_schema` queries at runtime.
- Migrations must work on both SQLite (tests) and MySQL/MariaDB.

## Business decisions already taken

- **Offer reference**: `YYMM` + region (`W` = West Bank, `L` = 48 region, formerly `F`) +
  deal type (`D` direct, `P` partner) + monthly counter, e.g. `2612WD04`. Revisions add
  `-V2`; agreement `…A…`, invoice/delivery `…I…`, shipment note `…-S1`, warranty `…-W`,
  sales orders `SO-…`.
- Offer stages: Quotation → Agreement → Invoiced → Delivered (Cancelled). An Agreement can
  go **Back to quotation** (not after covers were sent to print or anything was delivered).
  Payment schedule can be edited on an Agreement without touching the items; stages take
  **% or amount**.
- **Programming** (Included / Supply only) is shown on the offer but **never changes prices**.
- "Something else" lines have no quantity. Lines can be reordered with ↑ ↓.
- Bases can be combined two on one line (one shared cover). Cover type Q/S can be set for
  all lines at once; cover colour can be set for all lines; lines at qty 0 need no colour.
- **Covers have sizes 120 and 147** with separate stock, edited on one row; a 120 base takes
  a 120 cover, a 147 base a 147 cover. Cover printing list stages:
  Print list → To print → Printed → With client (→ Reprint). Covers are **reserved** from
  the moment a colour is chosen and **leave stock when printed**.
- Delivery opens a preview where quantities can be lowered or lines removed. The delivery
  note lists what is still to deliver and where the covers are; the shipment note (per
  delivery day) has signature lines.
- **Warranty** is per offer and starts on the **delivery date**.
- Projects auto-move to **Handover** when every live offer is Delivered and fully paid
  (forward only). Sales has a Handover filter.
- Client payments can be recorded from Money, against a deal or **kept on the client's
  account** (advance), then applied to a deal. Cheques have two states only:
  **In hand / Deposited**; cheques kept on an account appear in the cheque book too.
- Salaries are recorded only in Team (they appear in the cash ledger and reports, never as
  expenses). Team figures live in Reports.
- Contact types are editable (End User / Dealer / Partner are fixed; custom ones pick
  dealer or end-user prices). Titles Mr./Mrs./Ms. can be overridden per offer.
  Partner deals may name a **Responsible engineer** (printed under the client name).
- Permissions: per area (none/view/edit), optional limit to a region and to **own records**
  (sales people see only their projects, offers and clients).
- Sales filters: "Office" = made by Owner/Admin accounts, "Sales person" = made by Sales accounts.
- Removed on request (do not bring back): "Owes money" filter, figures rows on Contacts,
  Inventory, Money and Team pages, Profit & loss tab, cheque totals box,
  Last activity / This month on Today.

## Brand

nestify brand guideline: Charcoal Black `#1B1B1D` (text, primary buttons), Warm White
`#F8F8F8` (page background), Stone Gray `#D9D9D9` (borders), Graphite `#565656` (secondary
text), Champagne `#B6A48D` (subtle accent), Rustic Terracotta `#CF8B57`, Olive Bronze
`#6E6658`. Font **SF Pro Display** everywhere (files in `public/fonts`, falls back to
Segoe UI). Minimal, lots of white space, ultra-thin line icons. Status colours (paid,
overdue, warning) keep their existing colours by her choice. Logo: "nest" dark + "ify"
gray in the app; "nestify®" on the offer cover/last page and warranty certificate;
favicon "n®". Offer cover stays white.
