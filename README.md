# Accounts

A private, subscription-free app for keeping on top of a household's money: what was spent this
month, on what and with which card, how that compares with the months before, and what is still
shared between people. Your own profiles, your own Supabase database, your own domain.
Built to live at `account.mydietlog.com`.

- **Overview** — one page for a month: total spending and your share, spending by category and by
  the way it was paid, the last twelve months side by side, each category against the month before,
  and a year-in-review chart.
- **Budgets** — a monthly limit per category, with how much is left and, mid-month, where the
  current pace is heading.
- **Regular bills** — recognised from what repeats (rent, internet, a yearly fee), with the next
  due date and a note when a charge is higher than usual.
- **Accounts** — groups (home, a trip) and friends on one page, each a list that folds away, with
  balances and simplified settle-up. Friends don't need an account.
- **People** — invite someone to sign in, add someone for expenses only (just a name: no e-mail,
  no sign-in), see who has signed in, and remove someone again. Their expenses and balances are
  kept.
- **Backups** — a copy of everything is made by itself once a week (the two newest are kept), and
  you can make one, put one back, or keep one as a file at any time.
- **Dark mode** — light, dark, or follow the device, remembered per browser.
- **Categories** — the ones the app comes with, plus your own with a colour and an icon. Remove
  the ones you never use and add them back later; expenses keep the category they were given.
- **Add expense** — choose how it was paid (Cash, Scotiabank, PC, Costco CIBC, Walmart, Rogers
  card — rename them or add your own), attach a receipt photo, and get suggestions from your
  earlier expenses while you type. A new expense is yours alone until you pick people to share it
  with; then there are four ways to split: equal, exact, percent, shares.
- **Search and filters** — by name, category, way of paying, group, who paid, date and amount.
  Shortcuts: `>100`, `<50`, `#groceries`.
- **Continue as guest** — the sign-in page offers a look around with sample data, as Jane Doe;
  nothing a guest does touches an account.
- **Export to Excel** — one workbook with every expense plus month-by-category and
  month-by-way-of-paying sheets.
- **Import** — bring in an expense history from another app's CSV export, as your household's own
  spending or shared with balances kept; or import bank statements (Scotiabank, BMO, CIBC, PC
  Financial and others; PDF, CSV, Excel, OFX/QBO). Similar names are matched against your earlier
  expenses and a Canadian merchant list, and you confirm before anything is added. The names you
  confirm are remembered for next time.
- **Activity** — everything that changed, who did it and what exactly was edited.

---

## Try it first (no account needed)

```bash
npm install
npm run dev
```

Open the address it prints. With no Supabase settings the app runs in **demo mode** with sample
data that lives only in your browser. **Settings → Reset demo data** starts it over.

On a site with accounts, the sign-in page has **Continue as guest**: the same app with the same
sample data, signed in as Jane Doe. It lasts for that tab, nothing a guest does touches an
account or the database, and what they change stays in that browser. **Settings → Sign out**
leaves the sample data again, and **Settings → Reset sample data** starts it over.

No account can be made with sample data, so **People → Add person** offers only *Expenses only*
there: *Can sign in* and *Invite to sign in* are shown but marked unavailable.

The sample is a year in the life of four invented people. Jane Doe shares a home with Surya B;
Sarah H, who is invited but has not signed up, and Anya Z, who is on expenses only, share a
camping trip, a ski weekend and a monthly dinner club with them. There is rent of $1,000 a month,
spending in about 20 categories, six ways of paying, regular bills (the electricity one higher
than usual), budgets, and a settling-up at the end of every past month — so there is something to
see on every page. Nothing in it comes from anyone's real expenses.

## Connect your Supabase project

The app adds its tables to a Supabase project you already have (it does not need one of its own).
Everything it creates starts with `acct_`, and nothing else in the project is touched.

1. **Open the script in Supabase.** In Supabase: **SQL Editor → New query**. Copy the whole of
   [`supabase/schema.sql`](supabase/schema.sql) into the query.
2. **Say who may sign in.** In the query, find step 1 and replace the two example e-mail
   addresses with the real ones. Set each person's name and colour there too. Only these
   addresses can create a login.
3. **Run** the script (**Run**). It is safe to run again later.

> Make the change in the SQL Editor, not in the file on GitHub. This repository is public, so
> keeping real e-mail addresses out of it is up to you: don't save them into `supabase/schema.sql`.

4. **Copy your project's API settings.** In Supabase: **Project Settings → API**. You need the
   **Project URL** and the **anon public** key.
5. **Put them in a local file.** Copy `.env.example` to `.env.local` and fill in the two values.
   `.env.local` is ignored by git, so it will never be uploaded.
6. **Sign in.** Open the site (or run `npm run dev` and open the page), choose **Create account**
   with an allowed e-mail address. If Supabase asks for e-mail confirmation first, confirm, then
   sign in.

Each person who signs in gets the profile from step 1, and everyone who can sign in is
automatically friends with everyone else. Anyone else you want to join later is invited from the
app itself — see [People: who can sign in](#people-who-can-sign-in).

> If Supabase's "Confirm email" is switched on for your project, creating an account sends a
> confirmation e-mail. You can turn it off under **Authentication → Providers → Email** if you
> would rather not have that step for a two-person household.

> **Already set up before the People page, dark mode, backups and your own categories were
> added?** Run `supabase/schema.sql` once more. It tightens the access rules (see below) and adds
> what inviting and removing people, backups and categories need, and leaves everything else as it
> is. Until then the app says the database needs updating when you try to invite or remove someone
> or to change the categories, and the Backups screen says the same. Everything else keeps working.

## People: who can sign in

Open **Settings → People and sign-in** (or **Manage people and who can sign in** at the bottom of
the Accounts page).

- **Invite someone.** Give a name and an e-mail address. They then open the site, choose
  **Create account** with that address, and set their own password. Nothing is e-mailed: tell them
  yourself. A friend who is already in your list can be invited from their row, and keeps their
  history when they sign in.
- **Add someone for expenses only.** Press **Add person** at the top of the People page, choose
  **Expenses only**, and give just a name. No e-mail, no sign-in: they can be chosen when an
  expense is split and show up in balances like anyone else, and can be invited to sign in later
  from their row. (**Add a friend** on the Accounts page does the same.)
- **Remove someone.** They come off the sign-up list and out of every group, and they can no
  longer sign in to see or change anything. **Their expenses and balances stay** — nothing is
  deleted, and they still appear by name on what they paid or owe. You can't remove yourself.
- **Add someone back.** Removed people are listed at the bottom of the page. Adding someone back
  does not put them back in their groups; do that from each group's page.

What removal does *not* do: delete their Supabase login. They can still type their password at the
sign-in page, but they then land on a screen saying they no longer have access. To delete the
login itself: Supabase **Authentication → Users**, find the account, **⋯ → Delete user**.

## Backups

Open **Settings → Backups**.

- **Weekly copies, made by themselves.** The first time anyone opens the app after a week has
  passed since the last copy, a new one is made. The two newest weekly copies are kept and older
  ones go. A week in which nothing changed is skipped, and no copy is made while nobody opens the
  app — it is made the next time someone does.
- **Back up now** makes a copy straight away. The three newest copies made this way, or just
  before a restore, are kept.
- **Restore** puts every expense, person, group and setting back the way they were when the copy
  was made. Before it does, everything as it is *now* is saved as its own copy ("Before
  restoring"), so a restore can itself be undone. Whoever restores stays signed in.
- **Save as a file** (the download button on a copy) saves it as a small file on your device;
  **Restore from a saved file** brings such a file back in.

A copy holds the data, not the receipt photos: those stay where they are, and one deleted since
the copy was made does not come back.

Copies live in the database, next to the data itself. That protects against mistakes made in the
app, not against the database being lost — so save a file now and then, and keep it somewhere
other than this device. In demo mode copies live only in the browser.

## Categories

Open **Settings → Categories** (or **Add or remove categories** at the bottom of the category
picker on Add expense).

- **Add a category.** Give a name, a colour and an icon. It appears under **Yours** in the picker,
  after the everyday ones.
- **Remove one.** It leaves the picker, and imports stop filing things under it. **Expenses that
  already have it keep it**: they still show it, and the Overview and search still count it. Its
  monthly budget goes with it. **General** can't be removed — it is where anything without a
  category lands.
- **Add back.** Removed ones are listed at the bottom of the screen. Adding one back does not
  bring back its budget.
- **Change the look** of a category you added yourself (the pencil): its colour and icon.

## Appearance

**Settings → Appearance** (or the sun/moon button at the bottom of the sidebar on a computer)
switches between light, dark and system. Until you choose, the app follows the device's own dark
mode setting. The choice is kept in the browser, separately on each device.

## Put it online at account.mydietlog.com

The app is a static site, so Cloudflare (which already serves mydietlog.com) can host it. These
steps are for the **Workers** flow, which is what **Workers & Pages → Create → Import a
repository** sets up.

1. Push this repository to GitHub.
2. In Cloudflare: **Workers & Pages → Create → Import a repository** and pick `account`.
3. Check the build settings (**Settings → Build**):

   | Setting | Value |
   | --- | --- |
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler deploy` |
   | Root directory | *(empty)* — the repository's own folder |

   Leave **Root directory** empty. It means "where in the repository is the project", not where
   the built files go; the build itself creates a folder called `dist`, and `wrangler.jsonc` in
   the repository tells Cloudflare to publish that folder.

4. Under **Settings → Build → Build variables and secrets**, add:

   | Variable | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | your Project URL |
   | `VITE_SUPABASE_ANON_KEY` | your anon public key |
   | `VITE_DEFAULT_CURRENCY` | `CAD` |

   These have to be the *build* variables, not the runtime ones, because they are baked into the
   site when it is built.

5. Open **Deployments** and choose **Retry build** on the latest one.
6. Once it is deployed: **Settings → Domains & Routes → Add → Custom domain** and enter
   `account.mydietlog.com`. Because the domain is already on Cloudflare, the DNS record is created
   for you.

If the GitHub repository was ever deleted and created again, Cloudflare's connection to the old
one no longer works: under **Settings → Build**, disconnect the repository (or delete the Worker
and import the new repository with the steps above), then add the three variables again.

If a build fails, the reason is on the build's own page (click the build number under
**Deployments**). Three common ones:

| Message | Cause |
| --- | --- |
| `Failed: root directory not found` | Root directory is set to `/dist` or similar. Clear it. |
| `Invalid _redirects configuration` | A `_redirects` file is in `public/`. The Workers flow does not use one — `wrangler.jsonc` already serves `index.html` for unknown paths — so delete it. |
| The site opens in demo mode with sample data | The `VITE_…` variables are missing from the build variables, so add them and retry. |

`wrangler.jsonc` sets the Worker's name to `account`. If you rename the Worker in Cloudflare,
change `"name"` there to match.

<details>
<summary>Using Cloudflare Pages instead (the older flow)</summary>

In **Workers & Pages → Pages → Connect to Git**, pick the repository with framework preset
**None** (or Vite), build command `npm run build` and build output directory `dist`. Add the
same three variables under **Variables and Secrets**.

Pages needs a `public/_redirects` file containing the single line `/* /index.html 200` for deep
links to work. That file is deliberately not in the repository: the Workers flow rejects it at
deploy time. Add it only if you switch to Pages.
</details>

## Bring in an expense history from another app

If the app you used before can export expenses as CSV (a file with a `Date, Description, Category,
Cost` header and one column per member), it can be imported with every date, description, category
and amount kept.

1. In Accounts: **Settings → Import → From a CSV export**, and upload the file.
2. Choose how to bring it in:
   - **Household only** — for your own home. Each expense goes in once, belonging to whoever paid
     it, so nothing is split and nobody owes anybody. Payments and settle-ups in the file are left
     out: they only move money between people. Who paid is read from the file, or everything can go
     under your own name.
   - **Shared, with balances** — for a trip, or people you settle up with. Who paid and who owes
     what is kept for every expense, and the result is checked against the file's own "Total
     balance" row. Settle-ups typed up as expenses ("Settle all balances") come in as payments, so
     they don't count as spending.
3. Say which of your people the file's member columns belong to, and pick the group (your home
   group is chosen to begin with).
4. Review. It shows what is coming in — by category and by who paid, with every row under
   **What's coming in** — before you commit.

Importing the same file twice would duplicate its expenses. When most of a file is already in your
account, the app says so and asks you to confirm before adding it again.

## Import bank statements

1. Download an account's activity from your bank as **CSV, Excel, OFX/QBO**, or download the
   statement **PDF**.
2. In Accounts: **Settings → Import → Bank statement** (or **Import** on a group's page), and
   upload the file.
3. Check the three settings at the top — which group, who paid, and how to read positive amounts
   and dates like 05/01. The app works these out from the file and only asks when the file
   doesn't make it obvious.
4. Go down the **To add** list. Each line shows the name it was recognised as and the category it
   will get. Change either, or untick a line to leave it out. Lines you already had (same amount,
   same few days, similar name) are listed under **Duplicates** and left unticked.
5. Press **Add N expenses**. With "Remember the names I confirm" ticked, each name you kept or
   changed is saved under **Settings → Merchant rules** and filed automatically next time.

Like an expense added by hand, each line goes in under that person's name alone: it is not split
with the group. To share one, open it afterwards and tick the people who should share it.

What is left out by default: card payments, transfers, deposits, refunds and bank fees. The same
statement line is never imported twice, even across overlapping date ranges.

## Receipts

A receipt photo is shrunk in the browser before it is stored — to at most 1600 pixels on its
longest side, as WebP — which keeps the text readable at roughly 100–400 KB instead of the 3–12 MB
a phone photo takes. Photos already that small are kept as they are. In Supabase they sit in a
private bucket that only signed-in household members can open, through links that expire after an
hour.

## For developers

```bash
npm run dev         # local server with hot reload
npm run build       # type-check, then production build into dist/
npm run preview     # serve the production build
npx wrangler dev    # serve the production build the way Cloudflare does (run build first)
npm test            # unit tests (money, splits, balances, parsers, overview maths, the database schema)
npm run typecheck   # TypeScript only
```

**Stack:** Vite, React, TypeScript, Tailwind CSS, Supabase (auth + Postgres + Storage), pdf.js for
PDF statements, SheetJS for Excel.

**How data is protected**

- Row-level security is on for every table: only household members — people with an active
  profile — can read anything. Having an account in the Supabase project is not enough (so an
  account made for another app in the same project sees nothing here), the public anon key can do
  nothing, and someone removed on the People page is shut out from that moment on.
- The tables are read-only even for members. Every change goes through one Postgres function,
  `acct_bulk_write`, which checks that you are a household member and applies the whole change in
  one transaction — so a save either fully happens or not at all.
- Sign-up is limited to the e-mail addresses in `acct_allowed_emails` — the list the People page
  manages; anyone else is rejected.
- Receipt photos are in a private storage bucket with its own access rules, never public.
- Backups follow the same rules as everything else: only household members can see them, make
  them, or put one back.

**Layout**

```
wrangler.jsonc           how Cloudflare publishes the built site (dist/ as a single-page app)
supabase/schema.sql      database: tables, access rules, sign-up trigger, acct_bulk_write, backups, receipt bucket
src/lib                  money, splits, balances, categories, overview maths, import parsers, matching, backups, appearance
src/lib/store            data layer: Supabase storage, demo storage, the app store
src/pages, src/components  the screens
tests                    unit tests, including schema.sql run in an in-process Postgres
```

`tests/schema.test.ts` runs the real `schema.sql` in [PGlite](https://pglite.com) (Postgres
compiled to WebAssembly) and exercises the sign-up trigger, row-level security, inviting and
removing people, backups, and every kind of write the app makes, so changes to the schema are
checked without a Supabase project.

Dark mode lives in one place, `src/index.css`: under `.dark` the same colour names are given dark
values, so screens carry no dark-mode classes of their own except where something must stay the
same in both modes.

The `xlsx` dependency is installed from SheetJS's own release archive rather than npm, because
the version on npm has an unresolved security advisory.
