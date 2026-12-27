# Tasks

Everything outstanding in one place — deadlines, bills, subscriptions and trip prep — at **https://tasks.jascui.com**. Add it to your iPhone Home Screen and it behaves like an app, with push notifications.

## What it does

- **One dashboard** grouped by Overdue / Today / Tomorrow / Next 7 days / Later, or by urgency.
- **Urgency levels**: Low, Normal, High, Critical — shown as colour on each task.
- **Categories**: Work, Trips, Subscriptions, Payments, Personal, Home, Health, or your own. Filter with the chips.
- **Subscriptions & payments**: amount, repeat (daily → yearly, every N), and “renews on its own” so subscriptions/autopay roll forward automatically. Filtering by either shows your monthly and yearly total.
- **Reminders**: per task (when due, 1 hour, 1 day, 3 days, 1 week before) plus a one-off “remind me at”. Snooze 1 hour / 1 day / 1 week.
- **Specific notifications**, e.g. “Payment due tomorrow: Rent — $1,800.00/month”, “Netflix renews in 3 days — cancel before then if you don’t want it”, “Needs attention: Expense report — overdue, was due yesterday”, “Tokyo starts in 3 days — 2 prep tasks still open: Book ryokan, Get yen”. Overdue Critical tasks nag every 4 hours, High once a day. Optional morning summary and quiet hours.
- **Trips from travel.jascui.com**: upcoming trips appear as cards; link prep tasks to a trip; heads-ups 2 weeks, 3 days and 1 day out.
- **Workspace (computer)**: the whole window is a grid (24 × 16 cells, so it always fills the screen — a bigger window gives bigger boxes). Place boxes on it and choose what each shows from its title menu: Today, All tasks, Calendar, Day view, Events, Trips, Stay in touch, Gift cards, or any task category. Drag a box by its title bar to move it (drop it on a box that fits your old spot to swap), drag any corner to resize. Boxes in the way shrink back; one squeezed below the minimum size is removed (with Undo). “+ Add box” places a new one in the first free space. The layout is saved on each device; “Reset layout” restores the default.
- **Top bar**: a message that changes with the time of day (27 of them, some just for weekends, Mondays and Fridays), a live clock, the time in Boulder and Stanford, Boulder and Stanford side by side — local time, weather now, today and tomorrow, sunrise and sunset (Open-Meteo, free), and the days until your next trip.
- **Day view**: click a day on any calendar and the Day view shows it midnight to midnight. Drag on the timeline to pick a time in 30-minute steps and type a task or event right there (events keep the range you dragged); drag a task or event to move it (on a phone, press and hold first, so scrolling never triggers it). A red line marks the current time. On trip days it shows the actual itinerary from travel.jascui.com — each planned event with its place and booking status, flights, where you're staying, rental cars and free-cancellation deadlines. Connect once in the Trips box with your travel.jascui.com login; the tasks app only reads your trips there.
- **Phone**: four tabs along the bottom — Today, Tasks, Calendar (with Events) and More, which holds Travel (Trips, Upcoming, Packing), Planner, Stay in touch, Gift cards and the Daily summary.
- **Today**: the one list to work from, each thing once and ready to tick off — overdue, today's events and tasks, then “Don't forget” (trips starting within 3 days with prep left, gift cards expiring within a week, people overdue for a catch-up) and what's coming up in the next 7 days.
- **New task**: title, date and category (plus the amount and repeat for bills); urgency, reminders, notes and the rest are under “More options”, which lists what's set while it's folded.
- **Calendar**: a month grid of tasks, events, trips, gift card expiries and catch-ups; pick a day to see its agenda and add a task or event on it.
- **Planner**: the year from planning.jascui.com — PTO and sick days left, paid holidays, days off, trips and what each costs in PTO, breaks, notes, points and card credits, on a 12-month calendar. A box view (under Calendar) and a page in the phone's More tab. Connect once with your planning.jascui.com login (the owner can leave the name blank); it's read-only here, so make changes on the planner.
- **Events**: birthdays, appointments, concerts — a date, optional time and place, and reminders (1 week / 3 days / 1 day / 1 hour before, or when it starts). Grouped Today / Tomorrow / Next 7 days / by month. (Trips have their own tab, with each trip's prep tasks.) Today's events are in the morning summary.
- **Stay in touch**: people you want to keep up with and how often (every week → every year, or a custom number of days). Tap **Reached out** to log today, or open someone to log a catch-up on another date with a note (“called, 40 min”) and see the history. They're sorted into Reach out / Coming up / Later, and you get “Time to reach out to Mom — last time: Oct 28 (12 days ago)” the day someone's due, then weekly until you log it.
- **Gift cards**: store, balance, original value, expiry, and where the card is (wallet, email, an app…). Tap **Spend** to take a purchase off the balance; a card at $0 moves to “Used up”. Shows the total left to spend, and sends “Starbucks gift card expires in 5 days — $25.00 left to spend” 30, 7 and 1 day before expiry while there's money on it.

## Setup

1. **Database** — create a Turso database (`turso db create tasks`, then `turso db show tasks --url` and `turso db tokens create tasks`).
2. **Vercel** — import this repo as a new project and set the environment variables from `.env.example`:
   - `TASKS_SESSION_SECRET` — `openssl rand -hex 32`
   - `TASKS_DATABASE_URL`, `TASKS_DATABASE_AUTH_TOKEN`
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` — from `npm run vapid`; `VAPID_SUBJECT=mailto:<your email>`
   - `CRON_SECRET` — another random string
   - `TRAVEL_FEED_SECRET` — copy the value of `TRAVEL_FEED_SECRET` from the travel_budget Vercel project
3. **Domain** — Project → Settings → Domains → add `tasks.jascui.com`, and add the `CNAME tasks → cname.vercel-dns.com` record at your DNS provider.
4. **Login** — open tasks.jascui.com: the first visit shows **Create your account**. Enter your `CRON_SECRET` value as the setup code, then a username and password. The form disappears once an account exists. (To reset a password later: `node scripts/set-password.mjs <username> --env .env.prod` with the production database values.)
5. **Reminder schedule** — in this GitHub repo: Settings → Secrets and variables → Actions → add secret `CRON_SECRET` (same value as in Vercel). The “Send reminders” workflow then runs every ~10 minutes; you can run it by hand from the Actions tab.
6. **iPhone** — open tasks.jascui.com in Safari → Share → **Add to Home Screen**. Open it from the Home Screen, tap the bell → **Turn on**, allow notifications, then **Send a test notification**.

## Local development

```bash
npm install
cp .env.example .env.local   # set TASKS_SESSION_SECRET at minimum
node scripts/set-password.mjs <username>
npm run dev
```
