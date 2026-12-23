# PlateRoster — Family Meal Rotation

A mobile-first meal planning web app designed to transition cleanly into an Android app later (via PWA or Capacitor).

## Features
- **Meals Library (Lunch & Dinner)**: Add meals tagged for Lunch, Dinner, or both, along with their grocery ingredients and notes.
- **Last Had Tracking**: Instantly see how many days ago each meal was eaten (and view its full eating history) so you can decide what to make next.
- **Daily & Weekly Plan**: Schedule or log Lunch and Dinner for today or any day of the week, and mark meals as eaten with one tap.
- **Groceries Checklist**: Check off items while shopping, add custom items by category, and automatically pull ingredients from upcoming planned meals.
- **Offline-First Persistence**: Saved automatically in `localStorage` with JSON export/import backup.

## Running Locally
- **Option 1 (Direct)**: Open `index.html` directly in Chrome, Edge, or Firefox.
- **Option 2 (Local Server)**: Serve this folder with any static server (e.g., `npx serve .` or `python -m http.server 8080`).

## Next Steps for Android
1. **Quickest (PWA)**: Host on HTTPS (GitHub Pages, Netlify, Cloudflare Pages), open in Chrome on Android, and tap **Add to Home Screen**.
2. **Native APK (Capacitor)**: When you install Node.js and Android Studio, initialize Capacitor (`npx cap init`, `npx cap add android`), copy these static files into `www/`, and run `npx cap sync android`.
