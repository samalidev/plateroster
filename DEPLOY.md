# Deploying PlateRoster (Supabase + GitHub Pages)

Follow these steps to host **PlateRoster** on any device with automatic cloud backups and offline Android PWA support.

---

## 1. Set Up Supabase (Free Cloud Database & Auth)

1. Go to https://supabase.com and create a free account and a **New Project** (e.g., `plateroster`).
2. In your Supabase dashboard, open **SQL Editor → New Query**.
3. Copy and paste the contents of `supabase/schema.sql` and click **Run**.
   - This creates the `plateroster_states` table with **Row Level Security** so each user can only access their own data.
4. Go to **Project Settings → API** (or **Data API / API Keys**) and copy:
   - **Project URL** (e.g., `https://xxxxxxxx.supabase.co`)
   - **Anon / Publishable Key** (`eyJ...` or `sb_publishable_...`)
   *(Both values are safe to place in frontend code because RLS restricts access to the signed-in user.)*
5. Open `js/config.js` and paste those two values:
   ```js
   window.PLATEROSTER_CONFIG = {
     SUPABASE_URL: "https://YOUR-PROJECT.supabase.co",
     SUPABASE_ANON_KEY: "YOUR-ANON-OR-PUBLISHABLE-KEY"
   };
   ```
   *(Optional: In Supabase **Authentication → Providers → Email**, you can turn off "Confirm email" if you want instant sign-up without waiting for a confirmation link.)*

---

## 2. Host on GitHub Pages (Free Permanent HTTPS URL)

1. Create a new repository on https://github.com (e.g., `plateroster`).
2. Upload or push the files in this `meal-planner` folder to the repository's `main` branch:
   ```powershell
   cd "C:\Users\samal\.gemini\antigravity\scratch\meal-planner"
   git init
   git add .
   git commit -m "Initial PlateRoster web app with Supabase sync"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/plateroster.git
   git push -u origin main
   ```
   *(Or use GitHub Desktop / GitHub web **Add file → Upload files** if Git isn't installed locally.)*
3. In your GitHub repo, go to **Settings → Pages**:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` / `/ (root)` → click **Save**.
4. After ~1 minute, PlateRoster will be live at:
   `https://YOUR-USERNAME.github.io/plateroster/`
5. In Supabase **Authentication → URL Configuration**, add your GitHub Pages URL as the **Site URL** (and under **Redirect URLs**).

---

## 3. Sign In & Install on Android

1. Open your GitHub Pages URL on your PC, click the **Sign in** pill in the top-right, and create your account (your existing local data will automatically upload if you sign in from the same browser, or you can import your JSON backup).
2. Open the same URL in **Chrome on Android**, sign in with the same account, and tap **⋮ → Install app / Add to Home screen**.
3. PlateRoster now runs full-screen on Android, works offline via `sw.js`, and syncs automatically with every computer you sign into!
