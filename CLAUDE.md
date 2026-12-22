# Homely

## The app

- **Vision:** Homely (called Larder until 2026-10-31), a fridge and recipe platform (dashboard, My Fridge, recipes, shopping suggestions, preferences) where adding food takes no effort: snap a photo of a grocery receipt or haul and AI vision turns it into inventory items with estimated expiry dates. Scanning is one feature of the platform, not the whole app. Started from a claude.ai prototype (https://claude.ai/public/artifacts/7ba76430-f2e3-4653-bf29-0abe04156fb4). Later: "cook tonight" suggestions from what is about to expire, shopping lists, polished animations and swipe gestures.
- **Platform:** Mobile-first web app, hosted on Vercel so anyone can open it from a link on their phone.
- **Current milestone:** Grocery planning: "I made this" cooking log, an automatic grocery list, an in-app "time to go shopping" alert, and recipes to explore based on what you cook and like. (Receipt scanning is done; a grocery-haul photo is still to be tried.)

`PLAN.md` holds the full history, what's next, decisions, and problems. Read it at the start of every session.

## Stack

- React 19 + TypeScript + Vite; `motion` for animation, `lucide-react` for icons (line icons, not emojis), `zod` for validating AI responses.
- Server functions in `api/` (Vercel serverless) call Google Gemini's free tier, so keys never reach the browser. `api/_gemini.ts` is the shared client. Daily limits (10 scans, 20 AI folder picks, and so on; `src/scanLimit.ts` lists them) are counted per account in Supabase and enforced by `api/_usage.ts`; the numbers are also in `supabase/migrations/`, and a test checks they match. Without Supabase they're counted per device.
- Recipe photos come from Unsplash; extra recipes from TheMealDB.
- App data is saved in the browser (`src/homelyStore.ts`). With Supabase set up, accounts are online (`src/cloudAuth.ts`, including password resets and deleting an account) and the fridge and preferences sync (`src/fridgeSync.ts`, `src/settingsSync.ts`, `src/useFridgeSync.ts`); tables and access rules are in `supabase/migrations/`. Without it, accounts stay in the browser (`src/auth.ts`).
- Secrets go in `.env` (git-ignored); `.env.example` lists the variables: `GEMINI_API_KEY`, optional `GEMINI_MODEL`, `UNSPLASH_ACCESS_KEY`, and the public `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (never the secret key).

## Commands

```bash
npm install
npm run dev      # http://localhost:5173, plus a Network: address for phones on the same Wi-Fi
npm test         # Vitest + Testing Library
npm run lint     # oxlint
npm run build    # type check + production build into dist/
```

The dev server trusts the computer's own certificates (`devCertificates.ts`), because antivirus such as Norton inspects HTTPS and otherwise every AI feature fails locally with `fetch failed`. See `README.md` for setup and deploy.

## Working style

- I guide direction and review results; Claude does the coding.
- Before building a feature, agree on its finish line: what I'll do in the app and what I expect to see. When it's built, give me one quick thing to try in the running app. Record in `PLAN.md` whether I've tried it.
- When something is wrong, ask what I saw before chasing a diagnosis.
- When Claude makes a choice I didn't ask for, say so in a sentence so I can overrule it.

## Conventions

- **Tests:** A feature's finish line becomes a screen-level test (`src/App.test.tsx`) before it's committed. A bug fix gets a test that would have caught it. Gemini, Unsplash, and recipe sites are replaced with recorded answers in tests. Run the type check, lint, and tests before committing.
- **PLAN.md:** Claude keeps it current with short, dated entries under The App, Done, Next, Decisions, and Problems. Don't invent progress or reasons I didn't give.

## Standing corrections

(none yet)
