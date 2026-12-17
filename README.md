# Resort Expense Tracker

Log resort expenses from photos, text and voice. The app sorts them into categories and saves them to a shared Google Sheet. It is a React web app hosted free on GitHub Pages, with a Google Apps Script backend.

**Live address (after setup):** https://suhash752.github.io/resort-expense-tracker/

**Status:** Steps 1 to 5 of 6 done: sign-in and allowlist, expense entry by text, photo and voice, dashboard, review/edit, and WhatsApp history import. Install polish (step 6) comes next.

## Upgrading from step 1 to steps 2-4

You already have the sheet, the Google client ID and the GitHub Pages site. Only these changes are needed:

1. **Replace the code on GitHub.** Unzip, then upload the new files over the old ones (Add file > Upload files, or `git push`). Drag the **contents** of the unzipped folder, not the folder itself, or you will end up with a duplicate nested folder in the repo. Pages redeploys by itself in about a minute. No new GitHub variables are needed.
2. **Replace the backend code.** In Apps Script, select everything in `Code.gs`, paste the new `apps-script/Code.gs`, and save.
3. **Add the AI keys** in Project Settings (gear) > Script Properties > Add script property:

   | Property | Value |
   |---|---|
   | `GEMINI_API_KEY` | key from aistudio.google.com (reads photos and notes) |
   | `GROQ_API_KEY` | key from console.groq.com (transcribes voice, backs up Gemini for text) |

   Never paste keys into the code, the repo or a chat. If one leaks, delete it and make a new one.
4. **Redeploy the backend:** Deploy > Manage deployments > pencil icon > Version: **New version** > Deploy. The `/exec` URL stays the same. If Google asks you to authorise again, click through "Go to ... (unsafe)" as before and avoid the email link.
5. Open the app, go to **Settings** and check that both AI services say "connected". Then try an expense from the **Add** tab.

The Expenses tab gets one new column (`logged_by`) automatically on first use. Deleting an entry in the app only marks it `deleted` in the sheet, so nothing is ever lost.

### Which AI does what

- **Typed notes and bill photos:** Gemini first. If it fails or is over its free limit, typed notes fall back to Groq. Photos have no Groq fallback unless you set `GROQ_VISION_MODEL` in Script Properties to a Groq model that accepts images.
- **Voice:** Groq Whisper transcribes (Hindi, English and mixed), then the text is read as above. Gemini transcribes if Groq is down.
- Model names change over time, so they are settings, not code. Defaults: `GEMINI_MODEL` = `gemini-flash-latest`, `GROQ_TEXT_MODEL` = `llama-3.3-70b-versatile`, `GROQ_STT_MODEL` = `whisper-large-v3-turbo`. If a call starts failing with a "model not found" error, set the property to a current model name from the provider's docs.
- Free tiers have daily limits. A household-sized team is normally well inside them, and when a limit is hit the app says so and you can type the details instead.
- Free-tier Gemini may use inputs to improve Google's products. Tell the other four people before they send bill photos.

### What the entry screens do

- Nothing is saved until you press **Save to sheet** on the confirm card, where every field can be corrected.
- Anything the AI is unsure about is marked "Please check" on the confirm card. Because a person looks at every card before saving, entries saved from it count as approved. The **Review** tab therefore holds duplicates you chose to "Save anyway", plus any entries whose status is set to `needs review` (the WhatsApp import saves everything it finds this way).
- A duplicate (same date, amount and vendor already saved) is stopped with a warning. "Save anyway" saves it into the Review queue.
- The Google sign-in lasts about an hour. If it runs out, the app returns to the sign-in screen with a note; anything unsaved in a form is lost, so save before long breaks.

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

## Importing your WhatsApp history (step 5)

1. In WhatsApp open the chat, tap its name, then **More > Export chat > Without media**. Save the `.txt` file somewhere on your computer or phone. Do not put it in this repo (the repo is public).
2. Make sure the new `Code.gs` is deployed. **Settings** in the app shows "Version running at your Apps Script address: steps-2-5" when it is.
3. Open the **Import** tab and choose the file. Check the counts and the date order (India is day first), untick anyone whose messages should be ignored, and edit each person's name to match the names your team uses in the app.
4. Press **Try 25 messages first**. Open **Review** and look at what it found. If the AI read your chat well, go back and press **Import all**.
5. Everything is saved as **Needs review**. In **Review** you can edit entries one by one, or press **Approve all**.

How it behaves:
- The chat is read in your browser. Only messages that look like they contain an amount are sent, about 20 at a time, to the AI through your backend. Amounts written only in words may be missed, and photos inside the chat are not read.
- The message date becomes the expense date, and the sender becomes "paid by".
- Duplicates (same date, amount and vendor) are skipped, so running an import again is safe.
- The screen shows the number of AI requests before you start. If a free limit is hit, the import waits and retries, then pauses. Press **Resume** later. Progress is remembered in this browser: choose the same file with the same settings and it carries on.
- Your Google sign-in lasts about an hour. A long import pauses itself shortly before it expires. Sign out, sign in, choose the same file and carry on.
- Keep the page open while it runs. You can use other tabs in the app.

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
| Banner "still running the old backend" | The address in `APPS_SCRIPT_URL` serves old code. Either the new `Code.gs` was not saved before deploying, or **New deployment** was used (it creates a *new* address): update the GitHub variable and re-run the deploy workflow, or edit the old deployment with pencil > **Version: New version**. Opening the `/exec` address in a browser shows `"version":"steps-2-5"` when the new code is live. |
| "No AI key is set yet" | Add `GEMINI_API_KEY` / `GROQ_API_KEY` in Script Properties, then redeploy a new version. |
| "Could not read that right now" | A free limit was hit or the service is busy. Wait a minute, or type it. Check Apps Script > Executions for the exact error. |
| Voice: "Microphone access was blocked" | Allow the microphone for the site in the browser's site settings. On iPhone, use Safari or the installed home-screen app. |

## Build plan

1. Sign-in, allowlist, deployment (done)
2. Text entry to category to sheet (done)
3. Photo and voice entry (done)
4. Dashboard, edit and review screens (done)
5. WhatsApp history import (done)
6. Offline and install polish, Android share target
