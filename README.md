# Homely

Homely keeps track of what's in your fridge so you don't have to type it in: take a photo of a grocery
receipt or of your fridge, and it lists the food with estimated expiry dates. It then suggests recipes
that use what you have, starting with food that's about to go off, and builds your grocery list. It's
for anyone who buys groceries and wants to waste less food, and it works on a phone or a laptop.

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

Create an account (accounts and data stay in your browser), answer the short welcome questions, and
start with the sample fridge or scan a receipt. Then you can:

- scan a receipt, or up to 8 photos of your fridge and pantry, and check the items before adding them
- open a recipe and cook it step by step, with timers
- log what you ate and see calories and protein against your goal, by day and on a calendar
- search Homely's recipes and recipes from TheMealDB, or have AI create recipes from what's in your fridge

## Run it from the code

You need [Node.js](https://nodejs.org) 20 or newer and a free Gemini API key from
<https://aistudio.google.com/apikey>.

```bash
npm install
cp .env.example .env    # then paste your key after GEMINI_API_KEY=
npm run dev
```

Open <http://localhost:5173>. To use it on your phone, join the same Wi-Fi and open the `Network:`
address that `npm run dev` prints. `UNSPLASH_ACCESS_KEY` is optional: it adds photos to AI-made recipes.

If every AI feature fails with `fetch failed`, your network or antivirus is probably inspecting HTTPS.
On Windows, start the server with `$env:NODE_OPTIONS = '--use-system-ca'; npm run dev`.

`npm test` runs the tests, `npm run lint` the linter, and `npm run build` makes a production build.

## Built with

React 19, TypeScript, and Vite, with `motion` for animation and Lucide icons. Server functions in
`api/` (made for Vercel) call Google Gemini, so the API key never reaches the browser. Recipe photos
come from Unsplash and extra recipes from [TheMealDB](https://www.themealdb.com).

## How it was made

I built Homely by directing [Claude Code](https://claude.com/claude-code): I decided what to build
and tried each feature, and Claude wrote the code. The full session logs are in [`ai-logs/`](ai-logs/),
and [`PLAN.md`](PLAN.md) records what was built, when, and why.

## License

[Apache 2.0](LICENSE)
