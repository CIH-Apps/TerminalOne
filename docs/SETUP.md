# Setup: GitHub → Supabase → Vercel → Divi

About 45 minutes. Do the steps in order; each one gives you a value the next one needs.
Keep a scratch note open for the values marked **📋**.

---

## 1. GitHub — put the code in a private repo

1. Unzip `terminal-one-garage-builder.zip`.
2. Copy the 3D tool into `public/` and make the two small edits in **docs/BRIDGE.md**.
3. Create the repo (choose the owner: your account, or the client's org if they should own it):
   - github.com → **New repository** → name `terminal-one-garage-builder` → **Private** →
     do NOT add a README → **Create**.
4. Push from the unzipped folder (Terminal):
   ```bash
   cd terminal-one-garage-builder
   git add -A
   git commit -m "Add 3D tool and bridge"
   git remote add origin https://github.com/OWNER/terminal-one-garage-builder.git
   git push -u origin main
   ```
   (No Terminal? Use GitHub Desktop: File → Add Local Repository → Publish.)

---

## 2. Supabase — database, sign-in, storage

1. supabase.com → **New project** → name `terminal-one` → region **West US (Oregon)** →
   strong DB password (save it in your password manager) → Create. Wait ~2 min.
2. **SQL Editor → New query** → paste all of `supabase/migrations/0001_init.sql` → **Run**.
   It should finish with "Success. No rows returned".
3. **Authentication → Sign In / Providers → Email**: enabled, **Confirm email** on.
4. **Authentication → Emails (templates)** — the builder signs people in with a 6-digit
   code, so both templates must show the code. Edit **Magic Link** and **Confirm signup**:
   - Subject: `Your Terminal One sign-in code`
   - Body:
     ```html
     <h2>Your sign-in code</h2>
     <p>Enter this code in the Terminal One Garage Builder:</p>
     <p style="font-size:28px;letter-spacing:6px;font-weight:bold">{{ .Token }}</p>
     <p>It expires in 1 hour. If you didn't request it, ignore this email.</p>
     ```
5. **Authentication → Emails → SMTP settings** — turn on custom SMTP before launch.
   Supabase's built-in sender is limited to a handful of emails per hour and is for testing
   only. Use Resend, Postmark or SendGrid with a sender like `garage@terminaloneseattle.com`
   (add the DNS records they give you).
6. **Authentication → URL Configuration** → Site URL: `https://build.terminaloneseattle.com`
   (or your Vercel URL for now).
7. **Project Settings → API keys / Data API**, copy:
   - 📋 Project URL → `SUPABASE_URL`
   - 📋 `anon` public key → `SUPABASE_ANON_KEY`
   - 📋 `service_role` secret key → `SUPABASE_SERVICE_ROLE_KEY` (never put this in the browser or in GitHub)

(Webhooks come in step 4, once Vercel gives you a URL.)

---

## 3. Vercel — host the site and functions

1. vercel.com → **Add New → Project** → **Import** the GitHub repo
   (first time: "Install GitHub App" and allow access to this repo).
2. Framework Preset: **Other**. Leave build settings blank (`vercel.json` handles them).
3. **Environment Variables** — add (Production + Preview):
   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | 📋 from step 2 |
   | `SUPABASE_ANON_KEY` | 📋 |
   | `SUPABASE_SERVICE_ROLE_KEY` | 📋 |
   | `WEBHOOK_SECRET` | make one: 40+ random characters (📋 keep it) |
   | `SPARK_API_KEY` | Spark **project-level** API key (optional; blank = skip Spark) |
   | `CLICKUP_TOKEN`, `CLICKUP_LIST_ID` | optional hot-lead tasks |
   | `OUTBOUND_WEBHOOK_URL` | optional Zapier/Make hook for email & ad audiences |
4. **Deploy**. 📋 Note the URL, e.g. `https://terminal-one-garage-builder.vercel.app`.
5. Check: open `https://<your-url>/api/config` → shows your Supabase URL. Open the site → 3D loads,
   **Save build** appears under the logo.
6. **Custom domain** (recommended — keeps sign-in reliable inside the iframe):
   Project → Settings → **Domains** → add `build.terminaloneseattle.com` → add the CNAME record
   Vercel shows at the domain's DNS host. Then update the Supabase Site URL (step 2.6).

From now on every `git push` to `main` deploys automatically; other branches get preview links.

---

## 4. Supabase webhooks → Vercel (new leads & hot leads)

Supabase → **Database → Webhooks** → **Create a new hook**, twice:

| Name | Table | Events | Type | URL | Header |
|---|---|---|---|---|---|
| `new-lead` | `profiles` | Insert | HTTP Request, POST | `https://build.terminaloneseattle.com/api/sync` | `x-webhook-secret: <WEBHOOK_SECRET>` |
| `hot-lead` | `campaign_triggers` | Insert | HTTP Request, POST | same | same |

(If Webhooks asks to enable the `pg_net` extension, enable it.)

---

## 5. Divi — embed on terminaloneseattle.com

New page (template **Blank Page**) → one full-width section → **Code** module:

```html
<style>#page-container .et_pb_section:has(.t1-builder){padding:0!important}
#page-container .et_pb_row:has(.t1-builder){width:100%!important;max-width:100%!important;padding:0!important}
.t1-builder{display:block;width:100%;height:100vh;height:100dvh;border:0;background:#050506}</style>
<iframe class="t1-builder" id="t1b" title="Terminal One Garage Builder"
        src="https://build.terminaloneseattle.com/" allow="fullscreen; autoplay"></iframe>
<script>/* pass campaign tags (utm_*, gclid, fbclid) through to the builder */
(function(){var f=document.getElementById('t1b'),q=location.search;if(q)f.src=f.src+q;})();</script>
```

Link it from the Garages and Floor Plans pages ("Design your garage").

---

## 6. Test the whole journey (15 min)

1. Open the Divi page in a private window. Change the plan, cars and walls.
2. **Save build** → fill in the form with opt-in ticked → enter the code from the email.
3. Name it → Save → toast "Saved to My builds".
4. **PDF** → downloads a 2-page spec sheet with your screenshots.
5. **My builds** → the build is listed → Open restores it.
6. Supabase → **Table Editor**: `profiles` (your row), `builds`, `events` (option changes from
   *before* you signed in are attached to you), `visits`.
7. Score check: 1 visit day + 1 build (2) + 1 PDF (3) = 6 ≥ 5 → `campaign_triggers` has a row
   and `synced_at` is filled → the Spark contact / ClickUp task / webhook fired.
8. Reports: SQL Editor → `select * from lead_summary;` and `select * from option_popularity;`

## Tuning

- Scoring weights and threshold: `app_settings` row `lead_score`
  (`{"threshold":5,"w_visit_day":1,"w_build_saved":2,"w_pdf":3}`).
  "3 logins" rule = `{"threshold":3,"w_visit_day":1,"w_build_saved":0,"w_pdf":0}`.
- Spark extras (source field, opt-in field, interactions): set the `SPARK_*` variables once
  Spark support confirms the field names and endpoint (see docs/SPEC.md §7).
