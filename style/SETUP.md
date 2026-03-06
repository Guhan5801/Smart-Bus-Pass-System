# Setup on Another Laptop

Follow these steps to run the same project on your other laptop.

## 1) Copy project folder
Copy this full folder to the new laptop:
- `index.html`
- `script.js`
- `style.css`
- `supabase-config.js`
- `supabase-schema.sql`
- `SUPABASE_SETUP.md`
- `supabase/` (optional, for local Supabase CLI work)

## 2) Install prerequisites
Install:
- **VS Code**
- **Google Chrome / Edge**
- One simple local server option:
  - Python 3 (recommended), or
  - VS Code Live Server extension

## 3) Open project
1. Open VS Code.
2. Open the copied project folder.

## 4) Setup Supabase (cloud)
If you are using the same Supabase project, keep `supabase-config.js` as is.

If you are using a new Supabase project:
1. Create a new project in Supabase.
2. Open SQL Editor and run all SQL from `supabase-schema.sql`.
3. Update `supabase-config.js`:

```js
window.__SUPABASE_CONFIG__ = {
  url: "https://YOUR_PROJECT_REF.supabase.co",
  anonKey: "YOUR_SUPABASE_ANON_KEY"
};
```

## 5) Run the app locally
### Option A: Python server
Open terminal in project folder and run:

```powershell
python -m http.server 5500
```

Then open:
- `http://localhost:5500`

### Option B: VS Code Live Server
1. Install **Live Server** extension.
2. Right-click `index.html` -> **Open with Live Server**.

## 6) Quick verification
1. Open Login/Register page.
2. Register a new user.
3. Login.
4. Submit application.
5. Check data in Supabase tables:
   - `profiles`
   - `applications`
   - `passes`
   - `notifications`

## 7) Razorpay Setup (Test Mode)
1. Login to Razorpay Dashboard.
2. Go to **Settings -> API Keys**.
3. Generate **Test Key ID** and **Test Key Secret**.
4. Open `supabase-config.js` and set:

```js
window.__RAZORPAY_CONFIG__ = {
  keyId: "rzp_test_xxxxxxxxxx",
  companyName: "Erode Smart Bus Pass System",
  themeColor: "#003366"
};
```

5. Save and reload `http://localhost:5500`.
6. Apply/Renew flow now opens Razorpay Checkout and records payment ID in app data.

Note:
- Never put `Key Secret` in frontend files.
- For production, create orders and verify signatures from a backend before marking payments as successful.

## 8) Troubleshooting
- If app works but no cloud sync: verify `supabase-config.js` URL/key.
- If uploads fail: ensure `documents` bucket and storage policies were created by schema SQL.
- If page doesn’t load scripts: hard refresh browser (`Ctrl+F5`).
- If payment popup does not open: verify `keyId` is set in `window.__RAZORPAY_CONFIG__`.

## Security note
`anonKey` is safe for frontend use, but do not share service-role keys in frontend files.
