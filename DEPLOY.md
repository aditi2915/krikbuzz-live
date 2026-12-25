# Deploy from a Chromebook (everything runs in the browser)

## 1. Accounts and keys (free)
1. GitHub: https://github.com
2. Database: https://neon.tech - create a project in Singapore, copy the connection string.
3. AI key: https://aistudio.google.com - "Get API key". Optional backup: https://console.groq.com
   Check the model names and your limits on each site; if a name differs, change `LLM_MODEL` / `LLM2_MODEL`.
4. Hosting: https://render.com - sign in with GitHub.

## 2. Put the code on GitHub
1. Create a new repository called `krikbuzz-live`, with "Add a README" ticked.
2. On the repository page: Code > Codespaces > Create codespace.
3. Drag `krikbuzz-live.zip` into the file list on the left.
4. In the terminal (replace YOUR_NAME):

       unzip krikbuzz-live.zip && cd krikbuzz
       npm install && npm test
       git init -b main && git add . && git commit -m "Krikbuzz Live: match centre"
       git remote add origin https://github.com/YOUR_NAME/krikbuzz-live
       git push --force origin main     # only safe because the repo is brand new

To try it before deploying: `npm start`, then open port 3000 from the Ports tab.
Commit again each time you change something; commit history is part of the marking.

## 3. Deploy on Render
1. New > Blueprint > pick the repository (it reads `render.yaml`).
2. Fill in `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `LLM_API_KEY` (and `LLM2_API_KEY`, or leave empty).
3. Deploy, then open `https://YOUR-APP.onrender.com/api/health`. It must show `{"status":"ok"}`.

## 4. Keep it awake (important)
Free Render services sleep after 15 minutes without traffic. At https://cron-job.org
add a job that opens `/api/health` every 10 minutes. Leave it running until results are out.

## 5. Check the live link
In the Codespace: `npm run loadtest -- https://YOUR-APP.onrender.com`
Then, on your phone:
- [ ] Sign up, log in, make a prediction, see points after the over
- [ ] Send a chat message; an insult is blocked; the 6th quick message is refused
- [ ] Ask "who is the top scorer?" and "who will win?" (the second must be refused)
- [ ] Commentary lines change to AI text within about 20 seconds
- [ ] Turn the internet off and on: no balls are missing
- [ ] "Add to Home screen", go offline, open Scorecard

## Optional: show two instances (G1)
Create a Render Key Value store and set `REDIS_URL` on the service. Add a second web
service from the same repo with the same variables plus `SIMULATOR=off` (same JWT_SECRET).
