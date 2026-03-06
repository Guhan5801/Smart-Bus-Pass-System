# Supabase Setup

## 1) Create project
- Create a Supabase project.
- Copy your **Project URL** and **anon public key**.

## 2) Configure frontend
Edit `supabase-config.js`:

```js
window.__SUPABASE_CONFIG__ = {
  url: "https://YOUR_PROJECT_REF.supabase.co",
  anonKey: "YOUR_SUPABASE_ANON_KEY"
};
```

## 3) Create database schema and storage policies
- Open **SQL Editor** in Supabase.
- Run all SQL from `supabase-schema.sql`.
- If your project was already created earlier, re-run the updated SQL once to install the `handle_new_user` trigger (this auto-creates `public.profiles` row on every new auth signup).

## 4) Auth provider
- In Supabase Auth settings, keep **Email** provider enabled.
- If Email Confirmation is enabled, users must verify email before first login.

## 5) Storage bucket
The SQL creates a bucket named `documents` and policies so users can upload only inside their own folder path (`auth.uid()/...`).

## 6) Test flow
- Register a user in the app.
- Login.
- Upload photo + ID proof.
- Submit application.
- Track status by application ID.
- Renew pass.

Data will be stored in:
- `public.profiles`
- `public.applications`
- `public.passes`
- `public.notifications`
- `storage.objects` (`documents` bucket)
