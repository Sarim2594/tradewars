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
4. Open a second terminal. Edit `teams.txt`: one team name per line. For a test, use 3 or 4 names.
5. Run `npm run create-teams`. It sets up the game and the 10 starting companies, creates the `admin` login and one login
   per team, all stored in Convex, and writes `credentials.csv` with each name and password. Keep this file private.
   Running it again only adds teams that do not exist yet, and writes the new passwords to `credentials-2.csv`, and so on,
   so earlier passwords are never overwritten.
6. Run `npm run dev` and open the address it prints (usually http://localhost:5173).
7. Log in as `admin` with the password from `credentials.csv`. In the admin panel enter a price for every company and
   press **Apply changes**. Round 1 cannot start until every company has a price.

Teams log in with their team name; capitals, spaces and punctuation do not matter ("Alpha Wolves" = "alphawolves").
Only `npm run create-teams` can create logins: nobody can sign up from the website. After 5 wrong passwords in a row a
login is paused for a minute.

To see the data, open the Convex dashboard (`npx convex dashboard`): the `teams`, `trades`, `holdings` and other tables
are there.

## Part 2: Let others test it

- **Same Wi-Fi (quickest):** run `npm run dev:lan`. It prints a "Network" address such as http://192.168.1.20:5173.
  Anyone on the same Wi-Fi can open it on their phone or laptop. Keep your computer on and both terminals open.
- **Anywhere (needed for the real event):** put it online with Vercel, below.

## Part 3: Put it online so teams can open a link

`npx convex dev` uses a *development* backend. The live site uses a separate *production* backend with its own data and logins.

1. Put the project on **GitHub** (`.env.local` and `credentials*.csv` are ignored automatically, so they stay private).
2. In the Convex dashboard, open your project, switch to **Production**, go to Settings and create a **Production deploy key**.
3. Make a free **Vercel** account and choose Add New > Project, then import the repository.
4. In the Vercel project settings:
   - Build command: `npx convex deploy --cmd "npm run build"`
   - Environment variable: `CONVEX_DEPLOY_KEY` = the deploy key from step 2.
5. Press Deploy. This uploads the backend to Convex production and builds the site. Vercel gives a link like
   `tradewars.vercel.app`.
6. Create the logins for the live site: `npm run create-teams -- --prod`. Use the passwords from the new CSV it writes.
7. After any code change, push to GitHub and Vercel redeploys by itself.

## Running a round (admin)

For each round: close the previous round, type and publish the headline, enter the new prices and press Apply changes,
then press Start round. Teams that do nothing keep the same portfolio automatically. After Round 6 closes the game shows
"Competition finished" and the admin rankings hold the final result.

## Reset, history and results

- **Reset whole game** (type RESET to confirm) deletes every team and its login, all trades, holdings, round history and
  headlines, and clears all prices. Only the companies (names and sectors) stay. The admin login is kept. To run again:
  enter a price for every company, put the new team names in `teams.txt` and run `npm run create-teams` (add `-- --prod` for the live site). Every new team
  starts with 1,000,000 cash, so every portfolio value starts at 1,000,000.
- Click **Export results (CSV)** before a reset: it saves the final ranking and every team's value after each round.
- Each team's dashboard shows % change since the start and since the last round, plus a round-by-round table.
- There is a 5-second grace period after the timer reaches zero, so a slow connection does not cost a team its last order.

## Before the real day

- Do a full mock event with several phones and laptops on the venue Wi-Fi. Keep mobile data as backup.
- Use Reset after the mock event so the real event starts clean.
- Starting cash (default 1,000,000), the number of rounds and the starting companies are in `convex/lib.ts`
  (`DEFAULT_GAME`, `DEFAULT_COMPANIES`). They are used the first time `npm run create-teams` runs.
