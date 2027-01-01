# pay-tracker

A commission tracker for our employer.

## Track My Income (`index.html`)

*How much money am I making?*

Tracks each bi-weekly pay period (every 2 weeks; the start date is in My settings):
regular and overtime hours worked, GP entered day by day (commission is 6% of the pay period's total), and any other income.

Each month also takes total monthly GP and Accessory & VMP profit and works out the monthly bonuses,
each paid on the whole amount:

- Volume: 1% at $15,000, 3% at $20,000, 3.5% at $25,000, 4% at $30,000 of monthly GP
- Accessory & VMP: 5% above $5,100, 10% above $6,100, 15% above $7,100 (part-time: 15% above $3,600)

Each check is paid on the Thursday after its pay period ends, and counts in the month it's paid
(so the Nov 22 – Dec 5 check is paid Dec 10; April 2027 is the next month with 3 checks).
Each paycheck is hourly + commission. A month's bonuses are paid as a bonus check in the pay period
that includes the 1st of the next month (Nov 22 – Dec 5 pays November's bonuses). The month total is
everything paid that month (by payday).

Hourly rate, overtime rate, taxes, part-time, the pay period start date and "Clear this pay period"
live in My settings (the gear icon).

## My Why Plan (`#my-why`)

*What am I working toward, and what does it take?*

1. **My why:** "My why is to…" (buy a house, a car, savings, debt, an emergency fund, a trip, school,
   a wedding, family, or your own words), what it costs, what's already saved, how many months, and monthly
   bills. It works out what to save each month, when it'll be done, and the take-home needed (bills + savings),
   and lists the checks coming up (2 or 3 paychecks a month, plus last month's bonus check).
2. **My goal for the month:** the take-home goal (automatic from My why, or your own) split into hourly,
   overtime, GP (commission), GP bonus and Accessory & VMP bonus, with taxes taken out. GP fills in to hit
   the goal unless you type your own. Take-home shows green when it meets the goal and red when it's short.
   Days worked turns the month's GP into a daily GP goal.
3. **My progress:** what's saved, month by month, as a house, car, piggy bank, jar or thermometer that fills
   up, or a bar chart.

Track My Income shows the plan too: each day's GP goal in orange, and a "My why this month" card with
progress bars and an orange line for where you should be by today.

## Run it

There's nothing to install and no build step. The website is everything in `public/`.
Open `public/index.html` in a browser, or serve the folder:

    python3 -m http.server 8000 --directory public

Then open http://localhost:8000. Numbers are saved in the browser (localStorage) on that device only.

## Hosting (Cloudflare Pages)

The site is hosted on Cloudflare Pages, connected to this GitHub repo:

- Production branch: `main`
- Build command: none (leave empty)
- Build output directory: `public`

Every merge into `main` redeploys the site, so everyone gets the change at once. Other branches
get their own preview link, to try a change before it goes to everyone. Only `public/` is published;
the rest of the repo (tests, notes) stays off the website.

## Test

    npm test

Runs the pay math tests in `tests/` with Node's built-in test runner (Node 18 or newer). Use fake data only.

## Files

| Path | What it is |
| --- | --- |
| `public/` | The website (everything in it is published) |
| `public/index.html` | The app: Track My Income and My Why Plan |
| `public/css/styles.css` | Styles (light and dark mode) |
| `public/js/pay-calc.js` | Pay math, with no page code so it can be tested |
| `public/js/pay-tracker.js` | Track My Income |
| `public/js/why-plan.js` | My Why Plan |
| `public/js/app.js` | Switches between the two pages |
| `tests/` | Tests for `public/js/pay-calc.js` |
