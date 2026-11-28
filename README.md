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
Super Admin ──► creates Admins, Managers, Telecallers, Counsellors · settings · audit log · backup
   └─ Admission Manager ──► creates Telecallers & Counsellors · sees all leads · reassigns · pushes notices · reports
        ├─ Telecaller ──► sees ONLY own leads · logs calls · hands over to a counsellor
        └─ Counsellor ──► sees ONLY leads given to them · 3 follow-ups · closes the lead
```

## Security built in
- Passwords are hashed with bcrypt and never stored as plain text.
- Every new account must set its own password at first login. Passwords need 8+ characters with letters and numbers.
- Sessions are kept on the server in httpOnly, SameSite=strict cookies (Secure in production) and expire after 10 hours.
- After 10 wrong passwords, login is blocked for 15 minutes. The API is rate-limited too.
- Every permission is checked **on the server**. A telecaller cannot open another telecaller's leads, and a counsellor cannot edit call details.
- Duplicate phone numbers are blocked.
- When someone is deactivated or their password is reset, they are logged out at once.
- The page sends security headers (Helmet CSP, frame blocking), and API calls must carry a CSRF header.
- An audit log records logins, account changes, imports and settings changes. The admin can download a backup, and the server also keeps one backup file per day.

## Run it on your computer
```bash
npm install
npm start            # open http://localhost:3000
```
First login: **admin / Admin@1234**. You will be asked to change it right away.
To choose your own first password, set it before the first start: `ADMIN_PASSWORD=YourStrong123 npm start`.

## Deploy online (pick one)

**Option A: Render.com (easiest)**
1. Push this folder to a GitHub repo. Keep it **private**, because it is the app with its data folder.
2. On Render, choose New → Blueprint → select the repo. It reads `render.yaml`.
3. Set `ADMIN_PASSWORD` when Render asks for it. Deploy.
4. `render.yaml` attaches a 1 GB persistent disk (`/var/data`) so your data survives restarts. That needs the paid *Starter* plan, about $7/month. The free plan wipes data on every restart.

**Option B: Hostinger VPS / any Linux server with Node 18+**
```bash
git clone <your repo> calling-hub && cd calling-hub && npm install
NODE_ENV=production PORT=3000 DATA_DIR=/home/hub-data ADMIN_PASSWORD=YourStrong123 npx pm2 start server.js --name calling-hub
```
Put it behind HTTPS, for example with Nginx and a free Let's Encrypt certificate.

**Option C: Railway.app.** Use New Project → Deploy from GitHub. Add a Volume mounted at `/data` and set `DATA_DIR=/data` and `NODE_ENV=production`.

> GitHub Pages alone will **not** work for the live system, because it cannot run the secure login server. Use it only for the demo file.

### Environment variables
| Name | Default | Meaning |
|---|---|---|
| `PORT` | 3000 | Port to listen on |
| `NODE_ENV` | — | Set to `production` online (turns on Secure cookies) |
| `DATA_DIR` | `./data` | Folder for `db.json` and daily backups |
| `ADMIN_USER` / `ADMIN_PASSWORD` / `ADMIN_NAME` | admin / Admin@1234 / Super Admin | First Super Admin, created only on the very first start |
| `SESSION_HOURS` | 10 | How long a login lasts |

## Bringing in your existing sheets
**All Leads → ⬆ Upload Excel** accepts your current `TeleCaller_Calling.xlsx` as it is. It reads the *Telecaller Tracker* sheet: Date, Telecaller Name, Student Name, Contact Number, Call Status, Area of Interest, Lead Status (Hot/Warm/Cold), Assigned To. Create the telecaller and counsellor accounts first, so the names match.
**⬇ Excel** downloads three sheets: *Master (Synced)*, *Telecaller Tracker* and *Counsellor Tracker*, with the same columns as your old files.

## Files
```
server.js          secure Express server (logins, sessions, storage)
public/core.js     all business rules (TAT, SLA, follow-ups, permissions, reports)
public/app.js      the dashboard screens
public/style.css   Seamedu black + red theme
public/demo.js     demo data (used only by the demo file)
build-demo.js      builds demo/Calling_Hub_Demo.html (no server needed)
```
Colours are set at the top of `public/style.css` (`--red`, `--ink`). The logo URL can be changed in **Settings**.
