# Tradewars: trading web app

Teams log in with their team name, see live prices, their cash and shares, and buy or sell during timed
rounds. The admin panel sets prices and headlines, runs the rounds and shows the rankings.

Tools: React (the screens), Convex (database, live updates and logins), Vercel (hosting). All have free plans.

## Part 1: Set up and run it on your own computer

1. Install **Node.js (LTS)** from nodejs.org. Open the project folder in **VS Code** (File > Open Folder), then open a
   terminal (Terminal > New Terminal).
2. Run `npm install`.
3. Run `npx convex dev`. The first time, it opens the browser so you can log in to (or create) a free **Convex** account,
   then asks for a project name (for example `tradewars`). It uploads the backend in the `convex/` folder, writes the
   project address into `.env.local`, and keeps running: **leave this terminal open** while you work. Every change in
   `convex/` is uploaded automatically.
4. Set the admin login. In the Convex dashboard (`npx convex dashboard`) open **Settings > Environment Variables** and add
   `ADMIN_PASSWORD` and `ADMIN_USERNAME`. For the real event make both hard to guess: a long random password (20+
   characters from a password manager) and a name other than `admin` (see "Before the real day"). Or, in a
   second terminal: `npx convex env set ADMIN_USERNAME "your-admin-name"` and
   `npx convex env set ADMIN_PASSWORD "your-password"`. To change them later, edit the variables: the new
   name and password apply at the next admin login, and the admin is logged out on other devices.
5. Run `npm run dev` and open the address it prints (usually http://localhost:5173).
6. Log in with `ADMIN_USERNAME` as the name (capitals, spaces and punctuation do not matter; `admin` if it is not set)
   and `ADMIN_PASSWORD`. To check which name is set without showing the password: `npx convex env list`.
7. In the admin panel, under **Teams and logins**, press **Add team**. Type the team name, then the password twice (the
   eye button shows what you typed; at least 8 characters). The box stays open so you can add the next team.
   **Reset password** next to a team sets a new one (typed twice) and logs that team out everywhere. **Remove** deletes a team.
8. Enter a price for every company and press **Apply changes**. Round 1 cannot start until every company has a price.

Teams log in with their team name; capitals, spaces and punctuation do not matter ("Alpha Wolves" = "alphawolves").
Only the admin can create team logins: nobody can sign up from the website. Every password (team and admin) is stored
only as a secure hash, so nobody, not even the admin or whoever runs the Convex dashboard, can read one back. If a team
forgets its password, set a new one with **Reset password**. After 5 wrong passwords a login is paused, then allows one more
try per minute, whoever is trying. Devices that are already logged in are not affected.

To see the data, open the Convex dashboard (`npx convex dashboard`): the `teams`, `trades`, `holdings` and other tables
are there.

## Part 2: Let others test it

- **Same Wi-Fi (quickest):** run `npm run dev:lan`. It prints a "Network" address such as http://192.168.1.20:5173.
  Anyone on the same Wi-Fi can open it on their phone or laptop. Keep your computer on and both terminals open.
  This is for testing only: do not run the real event from `npm run dev:lan` (it is the development server).
- **Anywhere (needed for the real event):** put it online with Vercel, below.

## Part 3: Put it online so teams can open a link

`npx convex dev` uses a *development* backend. The live site uses a separate *production* backend with its own data and logins.

1. Put the project on **GitHub** (`.env.local` is ignored automatically, so it stays private).
2. In the Convex dashboard, open your project, switch to **Production**, go to Settings and create a **Production deploy key**.
3. Make a free **Vercel** account and choose Add New > Project, then import the repository.
4. In the Vercel project settings:
   - Build command: `npx convex deploy --cmd "npm run build"`
   - Environment variable: `CONVEX_DEPLOY_KEY` = the deploy key from step 2.
5. Press Deploy. This uploads the backend to Convex production and builds the site. Vercel gives a link like
   `tradewars.vercel.app`.
6. Set the admin login for the live site: in the Convex dashboard switch to **Production** and add `ADMIN_PASSWORD`
   and `ADMIN_USERNAME` under Settings > Environment Variables, or run
   `npx convex env set --prod ADMIN_USERNAME "your-admin-name"` and
   `npx convex env set --prod ADMIN_PASSWORD "your-password"`. The admin cannot log in on the live site until
   `ADMIN_PASSWORD` is set there. Share them with the admin, who then creates the teams in
   the admin panel of the live site. Production and the test backend have separate variables.
7. After any code change, push to GitHub and Vercel redeploys by itself.

## Running a round (admin)

For each round: close the previous round, type and publish the headline, enter the new prices and press Apply changes,
then press Start round. Teams that do nothing keep the same portfolio automatically. After Round 6 closes the game shows
"Competition finished" and the admin rankings hold the final result.

## Reset, history and results

- **Reset whole game** (type RESET to confirm) is for after a practice run. It clears all prices, rounds, headlines,
  trades, shares and round history, and gives every team its starting cash back (1,000,000 by default). The teams, their
  logins and passwords, the admin login, and the company names and sectors are kept, so nobody needs a new password.
  To start for real: enter a price for every company, press Apply changes, then start Round 1. To get rid of a team,
  use **Remove** in the Teams section.
- Click **Export results (CSV)** before a reset: it saves the final ranking and every team's value after each round.
- Each team's dashboard shows % change since the start and since the last round, plus a round-by-round table.
- There is a 5-second grace period after the timer reaches zero, so a slow connection does not cost a team its last order.
- Each team can place at most 20 orders a minute; more gives "Too many orders. Wait a minute."
- Prices must be at least 0.01, and a round must last more than 0 minutes.

## Before the real day

- Do a full mock event with several phones and laptops on the venue Wi-Fi. Keep mobile data as backup.
- Use Reset after the mock event so the real event starts clean.
- Set `ADMIN_USERNAME` (not `admin`) and a long random `ADMIN_PASSWORD` on the production backend. Logins are paused
  after wrong passwords, so someone who knows a login name could keep it locked by guessing.
- Log every team device and the admin device in before the event starts. Devices already logged in stay logged in
  (for up to 7 days) even if someone keeps a login locked. Do not log out on the day.
- Starting cash (default 1,000,000), the number of rounds and the starting companies are in `convex/lib.ts`
  (`DEFAULT_GAME`, `DEFAULT_COMPANIES`). They are used the first time the admin logs in.
