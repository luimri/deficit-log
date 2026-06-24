# Deficit Log

A calm, scale-free way to track weight loss by logging daily calorie deficits
instead of stepping on the scale every day. Includes optional monthly weigh-ins
that become the new baseline for the running projection.

This guide gets it: in Supabase (free database) → on Vercel (free hosting) →
on your iPhone home screen (no App Store needed).

---

## 1. Create a Supabase project

1. Go to https://supabase.com → sign up / log in → **New project**.
2. Pick any name (e.g. `deficit-log`), set a database password (save it somewhere,
   you won't need it again for this setup), pick the region closest to you.
3. Wait ~1 minute for it to finish provisioning.

## 2. Create the database table

1. In your new project, go to **SQL Editor** (left sidebar) → **New query**.
2. Open `supabase_schema.sql` from this folder, copy its entire contents, paste
   into the SQL editor, and click **Run**.
3. You should see "Success. No rows returned." That created a `days` table with
   one row per logged day.

## 3. Get your API keys

1. In Supabase, go to **Project Settings** (gear icon) → **API**.
2. You need two values:
   - **Project URL** — looks like `https://abcdefgh.supabase.co`
   - **anon public** key — a long string under "Project API keys"
3. Keep this tab open, you'll paste these into Vercel in step 6.

## 4. Push this code to GitHub

From a terminal, inside this project folder:

```bash
git init
git add .
git commit -m "Initial commit"
```

Then create a new empty repo on https://github.com/new (don't initialize it
with a README), and follow the "push an existing repository" instructions it
shows you, e.g.:

```bash
git remote add origin https://github.com/YOUR-USERNAME/deficit-log.git
git branch -M main
git push -u origin main
```

## 5. Deploy on Vercel

1. Go to https://vercel.com → sign up / log in with your GitHub account.
2. Click **Add New** → **Project** → select your `deficit-log` repo → **Import**.
3. Vercel will auto-detect it's a Vite project. Leave the build settings as-is.
4. **Before clicking Deploy**, expand **Environment Variables** and add:
   - `VITE_SUPABASE_URL` = (your Project URL from step 3)
   - `VITE_SUPABASE_ANON_KEY` = (your anon public key from step 3)
5. Click **Deploy**. After ~1 minute you'll get a URL like
   `https://deficit-log-yourname.vercel.app`.

If you ever change these env vars later, you need to redeploy
(Vercel → your project → Deployments → ⋯ → Redeploy) for the change to apply.

## 6. Add it to your iPhone home screen

1. Open your Vercel URL in **Safari** on your iPhone (must be Safari, not Chrome).
2. Tap the **Share** button (square with an arrow, bottom of screen).
3. Scroll down and tap **Add to Home Screen**.
4. Tap **Add**.

You'll now have an app icon on your home screen that opens full-screen, with
no browser address bar — it behaves like a regular installed app. This is a
PWA ("Add to Home Screen" web app), not an App Store app, but functionally
it looks and feels the same for daily use.

---

## Local development (optional)

If you want to run it on your computer first:

```bash
npm install
cp .env.example .env.local
# edit .env.local and paste in your real Supabase URL + anon key
npm run dev
```

Then open the local URL it prints (usually `http://localhost:5173`).

## Notes on privacy / security

- There's no login screen — anyone with your exact Vercel URL *and* who
  inspects your app's network requests could find your Supabase anon key and
  read/write your data, since there's no per-user auth. This is appropriate
  for a private habit-tracking app you don't share, but it is **not**
  the same level of security as a banking app or a multi-user product.
- Don't post your Vercel URL publicly or share the repo if it ever contains
  real keys (it shouldn't — `.gitignore` excludes `.env` files by default,
  only `.env.example` with placeholder values is committed).
- All your data lives in your own Supabase project — Anthropic/Claude has no
  access to it once deployed.
