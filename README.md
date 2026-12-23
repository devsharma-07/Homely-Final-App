# Homely

Homely targets a gap across all existing meal-tracking apps: how do I meet my goals with what I actually have left in the fridge? Homely omits tedious, manual work by scanning your fridge or grocery receipt to track real-time ingredients and their expiration. It maps meals for the week to meet both your diet goals and what you'll actually have left in stock over time. Get recommended meals from across the internet, proactively build grocery lists based on your learned preferences, track your nutrition across weeks, and learn any meal step-by-step in one place.

Available on your phone or laptop.

Homely brings the feeling of home: it knows what's in the fridge, has dinner planned, and teaches you how to make it.

![Homely's dashboard: fridge and grocery list summaries, today's nutrition, and shopping suggestions](docs/screenshots/dashboard.webp)

<p>
  <img src="docs/screenshots/my-fridge.webp" width="49%" alt="My Fridge, with expiry dates and quantities">
  <img src="docs/screenshots/fridge-scan.webp" width="49%" alt="Scanning a photo of the fridge">
  <img src="docs/screenshots/receipt-scan.webp" width="49%" alt="Scanning a grocery receipt">
  <img src="docs/screenshots/recipe.webp" width="49%" alt="A recipe showing which ingredients you have and which to buy">
  <img src="docs/screenshots/cooking-mode.webp" width="49%" alt="Cooking mode, one step at a time with a timer">
</p>

## Try it

Open **<https://welcome-to-homely.vercel.app>** on your phone or laptop.

Create an account, open the link in the confirmation email (check spam too), and answer the short welcome
questions. Start with the sample fridge, or scan your own. Then you can:

- Sign in on another device and find the same fridge and preferences there
- Scan a receipt, or up to 8 photos of your fridge and pantry, and check the items before adding them
- Open a recipe and cook it step by step, with timers
- Log what you ate and see calories and protein against your goal, by day and on a calendar
- Search recipes scraped across the internet, or have AI create recipes from what's in your fridge

Scanning and the other AI features have daily limits, such as 10 scans a day, shared across your devices. Recipes,
meals, and your grocery list stay in the browser you used for now. You can reset a forgotten password from the
sign-in screen, or delete your account and its data in Preferences.

## How it was made

I built Homely by first drafting a PRD outlining technical requirements, pain points, and features and then transitioning into iteratively prototyping, wireframing, and mapping out the user journey, page by page. With weekly usability testing sessions, I integrated feedback from other college students and working professionals living on their own to replace manual ingredient entry with fridge scanning, legitimize expiration tracking, simplify the user dashboard, and diversify recipe recommendations. While using these materials to direct Claude Code in building out the frontend and backend, I reviewed code and integrated the Google Gemini Vision and TheMealDB APIs to build the basic functionality of diet-informed recipe recommendations and fridge scanning. 

With this project, I deepened my experience in iterative feature integration, AI prompt engineering, UX design, and product deployment to 30+ current users.

## Run it from the code

You need [Node.js](https://nodejs.org) 22 or newer and a free Gemini API key from
<https://aistudio.google.com/apikey>.

```bash
npm install
cp .env.example .env    # then paste your key after GEMINI_API_KEY=
npm run dev
```

Open <http://localhost:5173>. To use it on your phone, join the same Wi-Fi and open the `Network:`
address that `npm run dev` prints. `UNSPLASH_ACCESS_KEY` is optional: it adds photos to AI-made recipes.

Online accounts are optional too. Create a [Supabase](https://supabase.com) project, run each SQL file in
`supabase/migrations/` in its SQL Editor, oldest first, and fill in the two `VITE_SUPABASE_` values in `.env`. Without
them, accounts and data stay in the browser.

If every AI feature fails with `fetch failed`, your network or antivirus is probably inspecting HTTPS.
Homely handles this on recent versions of Node (22.19 or 24.5 and newer), so update Node and try again.

`npm test` runs the tests, `npm run lint` the linter, and `npm run build` makes a production build.

## Built with

React 19, TypeScript, and Vite, with `motion` for animation and Lucide icons. Server functions in
`api/` (made for Vercel) call Google Gemini, so the API key never reaches the browser. Recipe photos
come from Unsplash, accounts and fridge sync use Supabase (Postgres), and extra recipes from [TheMealDB](https://www.themealdb.com).

## License

[Apache 2.0](LICENSE)
