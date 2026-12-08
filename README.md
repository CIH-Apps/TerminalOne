# Terminal One Garage Builder

3D garage configurator for terminaloneseattle.com with sign-in, saved builds, PDF spec
sheets, activity tracking and lead scoring that feeds Spark.

```
public/            the 3D tool (index.html + assets) + t1-save.js + t1-bridge.inc.js
api/config.js      public Supabase settings for the browser
api/pdf.js         GET  /api/pdf?build=<id>   → 2-page spec-sheet PDF
api/sync.js        POST /api/sync             ← Supabase webhooks → Spark / ClickUp / webhook
api/_lib/          pdf builder, labels, Spark client
supabase/          database schema, security rules, scoring (run once)
docs/SPEC.md       how it works: build record, sign-in, saving, PDF, tracking, scoring
docs/BRIDGE.md     the two edits that connect the 3D tool
docs/SETUP.md      GitHub → Supabase → Vercel → Divi, step by step
```

**Start with docs/SETUP.md.**

Stack: Three.js (existing tool) · Supabase (Postgres, Auth with email codes, Storage) ·
Vercel (static hosting + Node functions) · pdf-lib.

Local: `npm install && npx vercel dev` · sample PDF without a database: `npm run test:pdf`
