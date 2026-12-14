# Resort Expense Tracker

Log resort expenses from photos, text and voice. The app sorts them into categories and saves them to a shared Google Sheet. It is a React web app hosted free on GitHub Pages, with a Google Apps Script backend.

**Live address (after setup):** https://suhash752.github.io/resort-expense-tracker/

**Status:** Step 1 of 6 (sign-in, allowlist, category loading, deployment). Expense entry, dashboard and import come next.

## How it fits together

```
Phone (installable web app)  ->  Google sign-in  ->  Apps Script (checks allowlist)  ->  Google Sheet
```

- This repo is **public**. It contains no secrets and no data.
- Secrets (API keys) live only in Apps Script **Script Properties**.
- Allowed emails and categories live only in the sheet's **Config** tab.

## Setup, in order

### 1. Create the repo and upload the code

Create a new **public** repo named `resort-expense-tracker` under your GitHub account, then push these files to the `main` branch.

```bash
cd resort-expense-tracker
git init -b main
git add .
git commit -m "Step 1: sign-in and allowlist"
git remote add origin https://github.com/SuhasH752/resort-expense-tracker.git
git push -u origin main
```

(You can also drag the files into the GitHub web page with "Add file > Upload files". Make sure the `.github` folder is included.)

The first deploy will show the "Almost there" screen until you finish steps 2 to 6. That is expected.

### 2. Create the Google Sheet and backend

1. Go to sheets.google.com and create a blank spreadsheet named **Resort Expenses**.
2. Open **Extensions > Apps Script**.
3. Delete the sample code and paste in the contents of `apps-script/Code.gs`. Save.
4. In the function dropdown choose **setup** and click **Run**. Approve the permissions when asked (you may need "Advanced > Go to project"). This creates the **Expenses** and **Config** tabs and adds you as the first allowed email.

### 3. Create the Google sign-in client ID

1. Open console.cloud.google.com and create a project (for example "Resort Expense Tracker").
2. Go to **APIs & Services > OAuth consent screen**. Choose **External**, fill in the app name and your email.
3. Either add every user's Gmail under **Test users**, or click **Publish app**. Publishing is fine because the app only asks for basic sign-in information.
4. Go to **Credentials > Create credentials > OAuth client ID**, type **Web application**.
5. Under **Authorized JavaScript origins** add exactly: `https://suhash752.github.io` (no path, no trailing slash). For local testing you can also add `http://localhost:5173`.
6. Create it and copy the **Client ID** (it ends in `.apps.googleusercontent.com`).

### 4. Save the client ID in Apps Script

In the Apps Script editor open **Project Settings (gear icon) > Script Properties > Add script property**:

| Property | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | the client ID from step 3 |

(Later you will also add `GEMINI_API_KEY` and `GROQ_API_KEY` here. Never paste them into the code, the repo, or a chat.)

### 5. Deploy the backend

1. In Apps Script click **Deploy > New deployment**, choose type **Web app**.
2. **Execute as:** Me. **Who has access:** Anyone.
3. Click Deploy, approve the permissions, and copy the **Web app URL** (ends in `/exec`).

"Anyone" only means anyone can reach the URL. Every request still needs a valid Google sign-in from an allowed email, and the code checks that.

Whenever the backend code changes later, use **Deploy > Manage deployments > Edit > New version** so the same URL is updated.

### 6. Connect the site

In the GitHub repo go to **Settings > Secrets and variables > Actions > Variables tab > New repository variable** and add:

| Name | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | the client ID from step 3 |
| `APPS_SCRIPT_URL` | the `/exec` URL from step 5 |

Then **Settings > Pages > Build and deployment > Source: GitHub Actions**.

Finally open the **Actions** tab, choose "Deploy to GitHub Pages" and click **Run workflow**. After it turns green, open https://suhash752.github.io/resort-expense-tracker/ and sign in.

### 7. Add the other users later

Open the sheet's **Config** tab and add each Gmail address in column C (one per row). No redeploy is needed. If you left the consent screen in testing mode, also add them under **Test users** in Google Cloud.

## Installing on a phone

- **Android (Chrome):** menu > Install app.
- **iPhone (Safari):** Share > Add to Home Screen.

## Running locally (optional)

```bash
cp .env.example .env.local   # then fill in the two values
npm install
npm run dev
```

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| "Almost there" screen | The two GitHub variables are missing. Add them, then re-run the workflow. |
| Google button missing or "origin not allowed" | The authorized JavaScript origin must be exactly `https://suhash752.github.io`. |
| "No access yet" | The email is not in Config column C (check spelling). |
| "unexpected response" | Web app access must be **Anyone**, and the URL must end in `/exec`. |
| "Sign-in was issued for a different app" | `GOOGLE_CLIENT_ID` in Script Properties differs from the one in the GitHub variable. |

## Build plan

1. Sign-in, allowlist, deployment (this step)
2. Text entry to category to sheet (Gemini with Groq fallback)
3. Photo and voice entry
4. Dashboard, edit and review screens
5. WhatsApp history import
6. Offline and install polish, Android share target
