# Seamedu Admission Calling Hub

One secure dashboard that replaces the two separate sheets:

| Old sheet | Now in the Hub |
|---|---|
| **TeleCaller_Calling.xlsx → Telecaller Tracker** (L_ID, Date, Telecaller, Student, Contact, Call Status, Area of Interest, Lead Status Hot/Warm/Cold, Assigned To, Completion, TAT, SLA) | **Step 1 · Telecaller call** on every lead |
| **Counsellor_Calling_Tracker.csv** (Follow-up 1st/2nd/3rd Tgt-Act-Remark, Meeting Status, Lead Status, TAT Deadline, Completion, TAT Status, Delay) | **Step 2 · Counsellor follow-ups** on the *same* lead |
| **Weekly Summary** (Plan vs Act for leads, hot, connected, TAT, SLA compliance) | **Performance** page + Excel report |

When a telecaller picks a counsellor in "Hand over", the lead appears on that counsellor's dashboard straight away. Nothing is typed twice.

## How the numbers are worked out (same rules as your sheets)

- **Telecaller TAT** = hand-over date − lead date. **SLA** = ON TIME if ≤ 5 days, otherwise LATE. If the lead is not handed over yet, it shows PENDING, or OVERDUE once it passes 5 days.
- **Follow-up targets** = received date + 1, + 3 and + 7 days. In your sample, received 23 Nov gives 24, 26 and 30 Nov.
- **TAT deadline** = received + 7 days. A lead is **completed** when Follow-up 3 is done or its status is Admission Confirmed / Not Interested / Joined Other College.
- **TAT status** = ON TIME / LATE once completed, otherwise PENDING / OVERDUE. **Delay days** = days past the deadline.
- **Weekly plan** = 150 calls, 40 connected and 5 hot per telecaller per day × 5 days.

The Super Admin can change all of these in **Settings**.

## Who can do what (hierarchy)

```
Main Admin — Seamedu Admin (protected, OTP to yashinfotech13@gmail.com)
 └─ Super Admin ──► the ONLY role that creates accounts · settings · audit log · backups · upload files
     └─ Admission Manager ──► sees all leads · reassigns · pushes notices · reports · upload history (cannot create accounts)
          ├─ Telecaller ──► sees ONLY own leads · logs calls · uploads Excel · hands over to a counsellor
          └─ Counsellor ──► sees ONLY leads given to them · 3 follow-ups · closes the lead
```

## Seamedu security built in
- **Main admin password = OTP only.** The Seamedu main admin can change or reset the password only with a 6-digit OTP emailed to **yashinfotech13@gmail.com**. This address is fixed in the code (`public/core.js → SEAMEDU_OWNER_EMAIL`). Nobody else can reset, deactivate or demote the main admin. The OTP lasts 10 minutes, works once, allows 5 tries, and a new one can be asked for once a minute. The owner also gets an email every time the password changes.
- **Only the Super Admin creates accounts.** Only the main admin can create another Super Admin. There is no self sign-up.
- Passwords are hashed with bcrypt. Every new account must set its own password at first login (8+ characters, letters and numbers, common passwords refused).
- 10 wrong passwords lock that account for 15 minutes (the admin can unlock it). Login, OTP, upload and API calls are rate-limited.
- Sessions live on the server in httpOnly, SameSite=strict, `__Host-` cookies (Secure in production), end after 10 hours or 2 hours idle, and are ended at once on password change, reset or deactivation.
- API calls must carry the `X-Requested-With: Seamedu` header and come from the hub's own site (CSRF and Origin check). Helmet CSP, HSTS, frame blocking and no-store caching are on.
- Every permission is checked **on the server**. A telecaller cannot open another telecaller's leads, and a counsellor cannot edit call details.
- Exported Excel files are protected against formula injection.

## Background database (free Neon PostgreSQL)
- Online, all data is stored in a **free Neon PostgreSQL database** (`DATABASE_URL`). The free Render server can sleep or restart and nothing is lost, including logins in progress and uploaded files.
- Everything is **encrypted before it is sent to Neon** with AES-256-GCM using `SEAMEDU_DB_KEY` (Render generates it). Neon only ever sees scrambled data. Never change or delete this key, or the data cannot be opened.
- Saves are queued one after another, and a failed save is retried every 5 seconds until it works.
- **Automatic backups** inside the database: one every hour (last 48 kept) and one per day (last 90 kept), also encrypted. A background check every 10 minutes writes pending changes and re-reads the data.
- If the main record is ever damaged, the server restores the newest good backup by itself.
- Without `DATABASE_URL` (on your own computer) the same thing is kept in a local `data/` folder.
- The Super Admin can still download a full JSON backup from **Settings**.

## Excel upload with Source Code Name
**All Leads → ⬆ Upload Excel** (telecallers, managers and admins):
1. Type the **Source Code Name**, for example `FB-NOV-26`, `Website` or `Education-Fair-Pune`. It is required.
2. Choose the sheet (.xlsx, .xls or .csv, up to 10 MB) in the usual Telecaller Tracker format. Download the **Seamedu template** from the same window if needed. A `Source Code` column in the sheet, if present, overrides the name per row.
3. Upload. Every lead is tagged with its source code. The original file is kept (encrypted) and the **main admin gets an email at yashinfotech13@gmail.com** with who uploaded, the source code, counts, and the sheet attached.

Admins and managers see every upload in **All Leads → 🗂 Upload history**. The Super Admin can download the original file from there.

## Champions and prizes
- Points add up automatically from the work logged in the hub (connected call +2, hot lead +5, hand-over +3, follow-up on time +4, admission +25).
- Every dashboard shows a gold **champion highlight**: who leads, the top 3, and for telecallers and counsellors their own rank and how many points they need to move up.
- **Champions** page: podium, full leaderboard, last week's champion, and a switch for this week, last week or this month.
- **Prizes (Super Admin only):** Champions → 🎁 Announce a prize. Give the contest a title, dates and prizes for 1st, 2nd and 3rd place. Everyone gets an urgent notice, and the prize shows on every dashboard with a countdown. **End & declare winners** records the top 3 under Past prize winners.

## Finding leads fast
- **All Leads:** date presets (today, yesterday, this week, last week, this month, last 30 days) or **📅 Pick dates…** for any From–To range.
- **Follow-ups:** one search box filters Overdue, Due today and Coming up together (student, number, ID, counsellor, telecaller).

## Sample data
**Settings → 🧪 Sample data → Load sample data** adds the same team and about 90 sample leads as the demo (8 telecallers, 2 counsellors, 1 manager, follow-ups, notices), including the L-1001 entry from the Seamedu sheets. All sample logins use the password `Sample@1234`. Every sample lead has source `SAMPLE`. **Remove all sample data** takes it away again and keeps real work. On a server, `SEAMEDU_SAMPLE_DATA=on` loads it once automatically at start.

## Email setup (needed for OTP and upload emails)
Use a Gmail account to send the mails:
1. Turn on 2-Step Verification for that Gmail account.
2. Open Google Account → Security → **App passwords** and create one called "Seamedu Hub". Copy the 16-letter password.
3. Set `SMTP_USER` = that Gmail address, `SMTP_PASS` = the app password, `MAIL_FROM` = the same address.

**Until email is set up**, the main admin logs in with `ADMIN_PASSWORD` and works without OTP, and upload emails are not sent (the upload still works and shows "not sent" in the history). As soon as `SMTP_PASS` is added, OTP protection switches on by itself.

## Run it on your computer
```bash
npm install
npm start            # open http://localhost:3000
```
First login: **admin** with `ADMIN_PASSWORD` (on your own computer the default is `Seamedu@Setup1`). You will be asked to set a new password with the OTP right away, so set the SMTP variables first:
```bash
ADMIN_PASSWORD=YourStrong123 SMTP_USER=you@gmail.com SMTP_PASS=yourapppassword MAIL_FROM=you@gmail.com npm start
```

## Deploy online for free (Neon + Render free plan, no card)

**1. Free database on Neon**
1. Sign up at **neon.tech** (free plan, no card).
2. Create a project named `seamedu-calling-hub` and pick the region **AWS Asia Pacific (Singapore)**, the closest to India.
3. Copy the **connection string**. It looks like `postgresql://…@ep-…neon.tech/neondb?sslmode=require`. The tables are created by the app on its first start.

**2. Free server on Render**
1. On render.com choose **New → Blueprint** and paste `https://github.com/YashInfoTech13/Seamedu-CRM`. It reads `render.yaml` and uses the **free** plan.
2. Fill in `DATABASE_URL` (the Neon string), `ADMIN_PASSWORD`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` and `APP_URL`. `SEAMEDU_DB_KEY` is generated by Render. Click **Apply**.
3. Open the link Render gives you (`https://seamedu-calling-hub.onrender.com`) and log in as `admin`. Set a new password with the OTP sent to yashinfotech13@gmail.com.

Free plan notes: the Render server sleeps after 15 minutes without visits, and the first visit afterwards takes about a minute to wake it. Neon's free plan holds 0.5 GB, which is many thousands of leads.

**Other hosts:** any Node 18+ host works (Railway, a VPS with `pm2`). Set the same environment variables.

> GitHub Pages alone will **not** work for the live system, because it cannot run the secure login server. It only hosts the demo.

### Environment variables
| Name | Default | Meaning |
|---|---|---|
| `PORT` | 3000 | Port to listen on |
| `NODE_ENV` | — | Set to `production` online (turns on Secure cookies) |
| `DATABASE_URL` | — | Neon PostgreSQL connection string. When missing, data goes to `DATA_DIR` |
| `DATA_DIR` | `./data` | Local folder used only when there is no `DATABASE_URL` |
| `ADMIN_USER` / `ADMIN_PASSWORD` / `ADMIN_NAME` | admin / (required online) / Seamedu Admin | The protected main admin, created only on the very first start |
| `SEAMEDU_DB_KEY` | — | Encrypts all data and uploaded files before storing them. Keep it forever. |
| `SMTP_HOST` / `SMTP_PORT` | smtp.gmail.com / 465 | Mail server for OTP and upload emails |
| `SMTP_USER` / `SMTP_PASS` / `MAIL_FROM` | — | Gmail address + App Password that sends the mails |
| `APP_URL` | — | Link to the hub, shown in emails |
| `SEAMEDU_SAMPLE_DATA` | — | `on` = load the sample data once at start |
| `SESSION_HOURS` / `SESSION_IDLE_MINUTES` | 10 / 120 | How long a login lasts / idle logout |

## Bringing in your existing sheets
**All Leads → ⬆ Upload Excel** accepts your current `TeleCaller_Calling.xlsx` as it is. It reads the *Telecaller Tracker* sheet: Date, Telecaller Name, Student Name, Contact Number, Call Status, Area of Interest, Lead Status (Hot/Warm/Cold), Assigned To. Create the telecaller and counsellor accounts first, so the names match.
**⬇ Excel** downloads three sheets: *Master (Synced)*, *Telecaller Tracker* and *Counsellor Tracker*, with the same columns as your old files.

## Files
```
server.js          secure Express server (logins, sessions, OTP, uploads, emails)
lib/store.js       encrypted background database (Neon PostgreSQL or local folder) + automatic backups
lib/mailer.js      Seamedu mailer (Gmail SMTP, no extra packages)
public/core.js     all business rules (TAT, SLA, follow-ups, permissions, reports)
public/app.js      the dashboard screens
public/style.css   Seamedu black + red theme
public/demo.js     demo data (used only by the demo file)
build-demo.js      builds demo/Calling_Hub_Demo.html (no server needed)
```
Colours are set at the top of `public/style.css` (`--red`, `--ink`). The logo URL can be changed in **Settings**.
