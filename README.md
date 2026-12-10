<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/9af7ce05-ecd4-4f56-a386-f6a753eee5db

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Copy [.env.example](.env.example) to `.env.local` and fill in:
   - `GEMINI_API_KEY`: your Gemini API key
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`: ask the team
3. Run the app:
   `npm run dev`

## Database (Supabase)

Saved briefs and Google sign-in use Supabase. The code is in
[src/services/supabase.ts](src/services/supabase.ts).

One-time setup for the Supabase project (already done if the app saves briefs):

1. In the Supabase dashboard, open **SQL Editor**, paste
   [supabase/schema.sql](supabase/schema.sql) and click **Run**. This creates the
   `briefs` table and its security rules.
2. In **Authentication → Sign In / Providers**, enable **Google** and add the
   Google OAuth client ID and secret.
3. In **Authentication → URL Configuration**, add your app URLs
   (e.g. `http://localhost:3000`) to **Redirect URLs**.
