# Terminal One Garage Builder — Save, Sign-in, PDF & Tracking Spec

This adds a **lead-capture layer** around the existing 3D garage tool (`public/index.html`).
The 3D tool stays as it is; three small additions plug into it:

| Piece | File | Runs where |
|---|---|---|
| Bridge (reads/applies the 3D tool's state, takes screenshots) | snippet pasted into `public/index.html` — see `docs/BRIDGE.md` | Browser |
| Save layer (sign-in, Save build, My builds, PDF button, tracking) | `public/t1-save.js` | Browser |
| Database, auth, storage, lead scoring | `supabase/migrations/0001_init.sql` | Supabase |
| PDF generator, Spark / ClickUp / webhook sync, config | `api/*.js` | Vercel functions |

---

## 1. The Build record

One saved garage = one row in `builds`. `config` holds everything needed to rebuild the
scene exactly. Only choices are stored, never geometry.

```jsonc
{
  "schemaVersion": 1,
  "plan": "a1",                       // a1 | a2 | b1 | b2 | c  (matches PLANS in index.html)
  "room": {
    "mezz": true,                     // mezzanine & stairs
    "art": true, "furn": false, "fans": false,
    "door": false, "leds": true,
    "time": "night",                  // night | day
    "accent": "Ember"                 // Ember | Ice | Crimson | Violet | White
  },
  "floor":    { "finish": "polished", "color": "Gray" },   // polished|matte ; Gray|Dark gray|Black
  "mezzWood": "Natural",                                   // Natural | Brown | Gray | Black
  "walls":    { "left": "panels", "right": "panels" },     // keys of RW in index.html
  "parts":    { "leftWall": "#efefec", "rightWall": "#efefec", "ceiling": "#19191b", ... },
  "cars": {
    "layout": 2,                      // 2 | 4
    "bays":   ["f50", "p911", null, null],
    "paint":  { "f50": "#c40000" },
    "spots":  [60, 60, 60, 60]        // spotlight % per bay
  },
  "lift": { "on": false, "bay": 0, "raise": 0, "under": null },
  "bike": false
}
```

Rules
- `schemaVersion` lets the bridge migrate old builds when the tool changes.
- Car IDs, wall finishes and plan IDs are the keys used in `index.html`. If a car is removed
  from the library (e.g. license clean-up), the bridge drops it and leaves the bay empty.
- `builds.plan_id` repeats `config.plan` as a column so it can be queried and reported on.

## 2. Accounts & sign-in

**Email + 6-digit code** (Supabase OTP), entered inside the builder. No passwords.

Why a code and not a magic link: the builder runs in an iframe on terminaloneseattle.com.
Browsers partition iframe storage, so a magic link opened in a new tab would sign the
person in *there*, not inside the iframe. A code typed into the iframe always works.

Flow
1. Visitor builds freely (anonymous). Events are logged against an anonymous ID.
2. **Save build** or **Download PDF** → sign-in card: first name, last name, email, phone
   (optional), marketing opt-in checkbox (unchecked by default).
3. Email arrives with a 6-digit code → typed in → signed in. Supabase keeps the session.
4. On first sign-in, the anonymous events are attached to the person (`claim_anon_events`).
5. The pending action (save or PDF) completes automatically.

Returning visitors stay signed in (refresh token), so a "login" is counted as a
**distinct day with a signed-in visit**, not a password entry.

## 3. Saving

On **Save build**:
1. `T1.getBuild()` → config JSON.
2. `T1.capture()` → 4 JPEG screenshots from the tool's own camera presets:
   `entrance`, `overview` (cutaway), `plan`, `art` (feature wall). Rendered at full quality,
   1600 px wide.
3. Upload to Storage: `build-shots/{user_id}/{build_id}/{view}.jpg` (private bucket).
4. Insert/update `builds` row; `shots` = list of storage paths.
5. Log `build_saved` event.

**My builds** lists the person's builds (name, plan, saved date, entrance thumbnail) with
Open, PDF, Rename, Delete. Open → `T1.applyBuild(config)`; a different plan reloads the page
and re-applies after load.

## 4. PDF

`GET /api/pdf?build=<id>` with the signed-in user's access token.
The function reads the build with the user's own token (row-level security guarantees they
own it), pulls the screenshots, and returns a letter-size PDF:

- Page 1: wordmark, prepared-for + date, entrance hero, plan & size, **Your selections**
  table (human-readable labels), floor-plan view, included-in-every-garage list.
- Page 2: cutaway + feature-wall views, sales contacts, full disclaimer
  ("Renderings are artist's concepts… not an offer to sell…").

Logs `pdf_downloaded`.

## 5. Tracking

Table `events` — one row per meaningful action:

| type | when | payload |
|---|---|---|
| `session_start` | tool opens | plan, referrer, utm |
| `option_change` | any choice changes (diff of the build, debounced 800 ms) | `{path, from, to}` |
| `plan_change` | new floor plan | `{from, to}` |
| `view_change` | camera preset clicked | `{view}` |
| `signin` | code verified | — |
| `build_saved` | Save build | `{build_id}` |
| `pdf_downloaded` | PDF generated | `{build_id}` |

`visits` — one row per person per day with a signed-in visit (`log_visit()` RPC).

Reporting views (service role only): `option_popularity`, `lead_summary`.

## 6. Lead score & campaign trigger

Score = visit days × 1 + builds saved × 2 + PDFs × 3 (weights in `app_settings`).
When score ≥ threshold (default **5**) the database inserts one row into
`campaign_triggers` (once per person). That insert fires a Supabase Database Webhook →
`/api/sync` → Spark (and optionally ClickUp task + any outbound webhook for email/ads).

New sign-ups also fire the webhook (`profiles` insert) → Spark contact created immediately.

To use the original "3 logins" rule instead: set weights to visit=1, others=0, threshold=3.

## 7. Spark

Confirmed from Spark's public API docs: REST v2, `POST/PUT /v2/contacts`, writes need a
**project-level** API key. Not publicly documented — confirm with support@spark.re before
relying on them: logging interactions, contact custom fields, triggering Spark email
automations. `api/_lib/spark.js` keeps these behind env flags.

## 8. Privacy & compliance

- Marketing opt-in is explicit and stored with a timestamp. Only opted-in people go to
  ad audiences / email campaigns (enforced in `/api/sync`).
- The builder shows the brokerage line and "Renderings are artist's concepts" disclaimer.
- Privacy policy on terminaloneseattle.com must mention account data, activity tracking
  and ad retargeting before launch.
