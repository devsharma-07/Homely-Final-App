# Project Plan

<!-- Claude keeps this file current; see "Keeping PLAN.md" in CLAUDE.md. -->

## The App

**Homely** (called Larder until 2026-10-31): a fridge inventory app for anyone who buys groceries. Every
inventory app hits the same wall: people stop typing in their groceries after
about a week. Homely makes adding food effortless: snap a photo of a receipt or
your grocery haul, and AI vision turns it into inventory items with estimated
expiry dates. From there it suggests what to cook tonight from what is about to
expire and builds a shopping list. Dev wants an app that makes a daily task
easier, is useful to lots of people, and shows off advanced tech, UI,
animations, and interaction.

Starting point: Dev's claude.ai prototype
(https://claude.ai/public/artifacts/7ba76430-f2e3-4653-bf29-0abe04156fb4), a
single HTML file with a dashboard (expiry alerts, stats, recipe matches), a
fridge list with manual entry, preferences (diet, goal, calories, allergies),
and goal-based shopping suggestions. It has no saved data, no AI, and a
desktop-only layout. We keep its visual style (sage/cream palette, Fraunces +
Figtree fonts), expiry logic, and recipe matching.

## Done

- 2026-10-13: Full Larder platform rebuilt from the prototype in React +
  TypeScript: dashboard (expiry alerts, stats, "Made for you" recipes with %
  match), recipe details, My Fridge (search, filters, +/− quantity, manual
  add), calorie goal, shopping suggestions, restock list, preferences, welcome
  setup with optional sample fridge. Saved in the browser. Phone layout with a
  bottom tab bar; laptop layout with a sidebar. Dev checked recipe details.
- 2026-10-13: Receipt scanning with Gemini: photo → editable review list with
  estimated expiry dates → My Fridge. 10 scans per device per day. Dev scanned
  a real receipt: 7 items, names and dates right, counter showed 9/10.
- 2026-11-20: Restock soon now matches the grocery list. It used to have its
  own narrower rule (only used-up or last-one items) and said "nothing to
  restock" while the grocery list and dashboard said 14. Now Restock soon, the
  Grocery list header, the dashboard's shopping alert, and the tab badge all
  read one "still to buy" list, so they update together as the fridge changes,
  meals are cooked, or items are checked off. Shows the first 5 with reasons,
  a "14 to buy" count, and a button to the full list. Dev saw it in the browser
  and kept every choice, including the title.
- 2026-11-26: Redesigned dashboard (redesign step 3): a My Fridge / Grocery
  list summary row under the greeting, a "Use it up" block (expiring in the
  next 3 days, and expired, 3 chips each with View all; tapping one searches
  recipes for it), and one recipe search box with a Filters button. Today's
  nutrition stays in the side panel. Dev tried each revision in the browser.
- 2026-11-26: Expired food counts as available for recipes but is flagged: a
  "Uses expired food" tag on recipe cards, and a ✓ with "Expired N days ago ·
  check before use" in the ingredient list. Grocery suggestions are unchanged,
  and cooking uses fresh items before expired ones.
- 2026-11-26: "Add N missing ingredients to grocery list" button in recipe
  details, skipping items already on the list, with Undo in the notification.
- 2026-11-26: "Recipes to add" under every opened folder: Gemini judges which
  recipes suit the folder's name, optional description, and current recipes;
  Homely ranks them 60% theme fit, 40% share in stock, with a nudge for goals
  and favorite foods, and hides anything against the diet or allergies. Picks
  are saved per folder; word matching fills in if the AI is slow (10 s) or
  unavailable; 20 AI picks per device per day. Folders gained an optional
  description. Built and tested; Dev asked to commit before trying it.
- 2026-11-26: Adding an item by hand fills in its category, unit, and an
  estimated use-by date from the name (a built-in guide of ~200 common foods,
  most specific name first, so "black pepper" isn't a bell pepper). The date
  stays editable, and "Use Homely's estimate" brings it back. The same guide
  now sets grocery categories and "Done shopping" dates. Not yet tried by Dev.
- 2026-11-26: Quantities by kind of food. Counted food (bananas, eggs) goes by
  the piece; packages (flour, pepper, milk) show Full / Half / Low / Empty, or
  "About 1.7 kg left" when the package size is entered. Cooking takes the
  recipe's amounts (pieces, or measured amounts converted with a density
  table); packages without a size are left alone. Recipes need enough
  ("Only 2 left · needs 3"), and Low packages go on the grocery list. Built and
  tested; Dev asked to commit before trying the finish-line check (Flour 2 kg
  shows the amount; Black pepper set to Low appears on the grocery list).
- 2026-12-06: Weekly meal plan. My Nutrition has a Meal plan panel (below
  Meals today) with breakfast, lunch, dinner, and snacks for the next 7 days,
  arrows to past and future weeks, and Ready / Missing N / Eaten for each meal.
  "Edit plan" opens a full-screen planner: the week grid, recommendations for
  the chosen day on the right (from what the fridge should hold by then, after
  earlier planned meals, filtered to the diet), drag-and-drop or tap-to-move,
  Undo, and "Generate the week" (Gemini, told each meal uses food up for later
  days; fill empty meals or start over; Homely's own planner fills in when the
  AI is busy). The dashboard shows a short version with an Edit plan link to
  My Nutrition. Dev asked to commit before trying the finish-line check
  (generate, drag one meal, see it on My Nutrition and the dashboard).
- 2026-12-07: Grocery amounts and Check all. Every grocery item has a − n +
  amount with its unit ("2 dozen"), set when adding ("How many") or any time
  on the list; Done shopping puts exactly that amount in the fridge. Check all
  / Uncheck all ticks the whole list. Dev asked to commit before trying the
  check (add 3 bananas, Check all, change to 4, fridge shows 4).
- 2026-12-07: Done shopping merges names written differently: "bananas" joins
  the existing "Banana" row instead of making a new one (case, punctuation,
  and plurals are ignored). Committed at Dev's request before Dev tried it.
- 2026-12-07: Hundreds more recipes. Homely downloads TheMealDB's whole
  library once a week and keeps it on the device, so recommendations, Explore,
  the meal planner, and folder picks have far more dishes. "Recommended for
  you" now ranks liked cuisines strongly (plus favorite foods, goals, and
  expiring food), and has a Show more button. Committed at Dev's request
  before Dev tried the check (Vegetarian + Indian → mostly Indian, all
  vegetarian, many more dishes).
- 2026-12-11: Professional line icons (Lucide) in tinted squares replace every
  food and meal emoji. Committed at Dev's request before Dev confirmed the check.
- 2026-12-11: Search in My Recipes' "Recommended for you", which also searches
  recipes online. Committed at Dev's request before Dev confirmed the check.
- 2026-12-11: Fridge and pantry scanning, above receipt scanning in the scan
  popup: take or choose up to 8 photos, retake one or all, then review the
  detected food with amounts estimated from the photos and expiry dates, add
  anything missed, and food already in the fridge is updated, not duplicated.
  Dev tried it on their phone.
- 2026-12-11: Signing up works on a phone opening the dev server over http://
  (Dev tried it), and the sign-in form can no longer get stuck on "One moment…".
- 2026-12-11: The scan's loading screen shows a progress bar with "About N
  seconds left", learned from this device's past scans, and fridge photos are
  sent smaller so scans are quicker. Committed at Dev's request before Dev
  tried the check.
- 2026-12-19: Published. The code is public on GitHub
  (https://github.com/devsharma-07/Homely-Final-App), and Dev deployed it on
  Vercel from that repo: https://welcome-to-homely.vercel.app. The sign-up
  screen loads, all seven server functions answer, and the Gemini and
  Unsplash keys work there. A photo scan hasn't been tried on the live link.

## Next

- **Database, stage 1: online sign-in and fridge sync** (built 2026-12-22 on the `supabase-sync` branch;
  Dev set up Supabase and tried it on laptop, phone, and a second account: "everything is working"):
  - Finish line: create an account on the laptop and add milk; sign in on the phone and see the milk; sign
    in as a second user and don't see it.
  - Setup (done by Dev for local testing): create the Supabase project, run `supabase/migrations/20261222000000_fridge_items.sql`,
    set the site address for confirmation emails, and put the two `VITE_SUPABASE_` values in `.env`.
  - Went live 2026-12-22, after Dev tried sign-in, the fridge, and a scan on a Vercel preview, and confirmed that
    emails arrive. Supabase sends them through a Gmail account made for Homely; "Confirm email" is on; the Site URL is
    the live address; the two `VITE_SUPABASE_` values are in Vercel for Production and Preview.
  - People with accounts from before this register again with the same email on the same device, which uploads their
    fridge and preferences.
  - To do: add `http://localhost:5173` to Supabase's Redirect URLs, so email links asked for locally open locally.
  - Stage 3: sync preferences (below), then the meal log, grocery list, meal plan, and saved recipes.

- **Database, stage 2: daily AI limits per account** (built 2026-12-22 on the `supabase-sync` branch, after Dev
  saw scans on the laptop not lowering the count on the phone; Dev ran
  `supabase/migrations/20261222000001_ai_usage.sql` and tried it: a scan on the laptop now lowers the count on
  the phone too. Clearing the browser's data hasn't been tried by hand; a test covers it):
  - Finish line: scan on the laptop, and the phone shows one fewer left; clearing the browser's data and signing
    back in doesn't reset the count; the scan endpoint refuses anyone not signed in, before asking Google.

- **Database, stage 3, part 1: preferences** (built 2026-12-22 on the `supabase-sync` branch; Dev ran
  `supabase/migrations/20261222000002_preferences.sql` and tried it: a diet changed on the laptop shows on the
  phone. Not reported yet: a brand-new device skipping the welcome questions, and the second account; tests cover both):
  - Finish line: set diet, allergies, and goals on the laptop, and a new device already knows them and skips the
    welcome questions; change the diet on the phone, and the laptop shows it on coming back; a second account sees
    none of it.

- **Going live, part 1: forgot password and delete account** (built 2026-12-22 on the `supabase-sync` branch;
  Dev ran `supabase/migrations/20261222000003_delete_account.sql`, set the site address in Supabase, and tried
  both: "Both worked"):
  - Finish line: "Forgot password?" emails a link, a new password can be chosen, and the fridge is still there;
    "Delete account" in Preferences signs out, the email can't sign in any more, and its rows are gone.

0. **Meal plan, next round (Dev, 2026-12-06):** after Dev tries it, more ways
   to tie the plan into the rest of Homely (for example, a "For your plan"
   group on the grocery list and planned meals on the calendar).
1. **Finish milestone 1:** try a photo of a grocery haul (not a receipt). The
   scanner already handles it; it just hasn't been checked with a real photo.
2. **Grocery planning** (built 2026-10-13, waiting for Dev to try it): an
   "I made this" button that logs meals and subtracts ingredients; a grocery list built from low stock,
   meals you make often, and your own additions; an in-app "time to go
   shopping" alert; and recipes to explore based on cooking history, diet, and
   liked cuisines/foods (asked during welcome setup, then learned over time).
   - Finish line (Dev's): cook two recipes, see the fridge drop, get a "time
     to shop" alert, and find the right missing items on the grocery list
     along with new recipe suggestions.
3. **Where expiry dates come from** (built 2026-10-31; Dev's verdict: "this
   is great"): every item records whether its date was estimated by a scan, set by
   you, estimated from a grocery-list purchase, or from the sample fridge.
   Fridge rows show an "Estimated" or "Set by you" tag; tapping an item's name
   or date opens details with the reason ("Fresh strawberries: … use within 5
   days") and lets you fix the date or quantity. The scan review screen shows
   each estimate's reason. The add form asks for the date from the package.
   - Finish line: scan a receipt and see a reason under each date; add the
     items and see "Estimated" in My Fridge; tap one to see where its date
     came from; change the date and see the tag switch to "Set by you".
4. **Tappable dashboard numbers** (built 2026-10-31, waiting for Dev to try
   it; Dev's idea from tester feedback on 2026-10-27): "Items in fridge",
   "Expiring within 3 days", and "Expired" open My Fridge with the All,
   Expiring soon, or Expired filter already selected. The normal Fridge tab
   still opens on All.
5. **Clear buttons** (built 2026-10-31, waiting for Dev to try it; Dev's
   choices): My Fridge clears whatever the current filter and search show
   ("Clear 2 expired items"). The grocery list has "Clear list" (deletes added
   items, hides automatic suggestions for a week) and "Clear checked" (only
   ticked items, nothing goes into the fridge). Every clear first asks for
   confirmation, listing what will be removed (Dev asked for this on top of
   Undo), then shows Undo. The single-item trash button has no confirmation
   (Claude's call: a pop-up per item is tedious; Undo isn't on it either).
   - Finish line: tap the Expired dashboard card, clear the expired items, see
     only those go and Undo bring them back; on the grocery list, tick two
     items and Clear checked, then Clear list.
6. **Cooking mode, step 1** (built 2026-10-31; Dev tried it on an iPhone: "everything works"):
   "Cook this recipe" opens one step per screen with Back/Next (bottom of the
   screen on phones), swipe and arrow keys, step dots, and an Ingredients
   sheet. Steps that mention a time get a timer that keeps running on other
   steps (amber chip), then chimes, vibrates, and shows an amber banner when
   done. "Done cooking" logs the meal; the session survives a refresh. Full
   screen on phones, a large focused panel on laptops. Added typical times to
   10 cooked recipes whose steps had none, so every cooked recipe has a timer.
   - Finish line: on a phone, cook Shakshuka, start the simmer timer, move on,
     hear the chime, tap Done cooking, and see the meal logged.
7. **Cooking mode, step 2** (built 2026-10-31; Dev tried it on phone and laptop: "perfect"):
   ⌄ minimizes cooking into a "now cooking" bar (recipe, step, live timer)
   above the bottom tabs on phones and narrower screens; on wide laptop
   screens it docks in the right-hand column with an expand button. Tapping
   the bar reopens the same step. Opening the current recipe offers "Resume
   cooking"; starting another asks before switching. The screen is kept awake
   while cooking on https pages (phones block it on the http dev address).
   - Finish line: on the phone, start a timer, tap ⌄, browse the Fridge tab
     while the bar counts down, tap the bar to return to the same step; on
     the laptop, dock it and browse the dashboard beside the steps.
8. **Nutrition tracking, step 1** (built 2026-10-31; Dev tried it: "it is working"):
   a "My Nutrition" tab (below Grocery list) with Today's nutrition:
   calories eaten as a big ring against the goal, protein/carbs/fat rings,
   fiber and sugar bars, and the meals eaten today. After cooking (or "Log
   it without cooking mode"), Homely asks how many servings you ate; 0 means
   "cooked for others" and adds no calories. "Log a meal" adds food eaten
   without cooking (leftovers). Tapping a meal changes servings or removes
   it. Recipes got estimated per-serving protein, carbs, fat, fiber, sugar.
   - Finish line: cook Shakshuka and choose 1 serving, see it in My
     Nutrition; cook another and choose "None, cooked for others", see it
     listed with 0 kcal and today's calories unchanged.
9. **Nutrition tracking, step 2** (built 2026-10-31; Dev tried it: "the
   calendar works great"): a calendar under Today's meals, styled after Dev's wireframe: a ring
   around each day filling with the share of the calorie goal eaten (green
   within 10%, yellow under, red over; no ring when nothing was logged),
   today shaded, future days disabled. Week | Month toggle, arrows to move,
   "Back to today", and a color legend. Tapping a day opens a panel (slides
   in on the right on laptops, a bottom sheet on phones) with a met/under/
   over headline, a goal checklist (calories, protein, fiber, sugar), the
   same breakdown as Today, and that day's meals (editable).
   - Finish line: tap a past day on the calendar and see its breakdown and
     whether the goal was met; switch to Week and back.
10. **Recipe search and AI recipe generator** (built 2026-11-01; Dev tried
    it and generated recipes; the renamed sections and no-duplicates change
    were not yet checked by Dev): the dashboard starts with a search box (recipes,
    ingredients, cuisines) and cuisine / cooking time / calorie filters;
    while searching, matching recipes replace "Recommended for you" (renamed
    from "Made for you" at Dev's request). Below is a "✨ Create new recipes
    with AI" panel (Dev wanted the two sections easier to tell apart): Gemini creates 4 recipes from the search,
    filters, fridge, diet, allergies, and favorite foods ("Generate more" adds
    4 more), limited to 10 generations a day. The server double-checks diet,
    allergies, and filters, and recomputes calories from macros. Generated
    recipes are saved (newest 40, plus any cooked or logged) and work in
    search, "Recommended for you", cooking mode, nutrition, and the grocery list.
    Generating took about 50 seconds while Google's models were busy.
    - Finish line: search "pasta", see Homely's pasta recipes, tap Find new
      recipes, get 4 new ones using the fridge, open one and cook it.
11. **Deploy to Vercel:** done 2026-12-19, see Done. Still to check on the
    live link: a real photo scan from a phone.
12. **Search groups egg dishes apart from dishes with eggs** (built
    2026-11-01; Dev tried it: "looks good"): each recipe records its 1–3 main
    ingredients (the AI generator returns them too). An ingredient search shows
    "Egg dishes" (in the name or a main ingredient) and "Also uses eggs" groups,
    with chips "All · Egg dishes · Also uses eggs" and counts when both have
    results. Search matches from the start of a word, so "egg" no longer finds
    "veggie". The browser's duplicate ✕ in the search box is hidden.
13. **Today's progress in the side panel** (built 2026-11-01; Dev saw it on
    My Nutrition): the goal card shows today's calories, a progress bar, kcal
    left/over, and protein/carbs/fat; tapping it opens My Nutrition. Every tab
    now opens scrolled to the top.
14. **Meals to reach your goal** (built 2026-11-01; Dev opened and cooked a
    suggestion): on My Nutrition the side panel suggests 3 recipes that fit
    the calories left, lean toward the goal's nutrient (protein, fiber, or low
    sugar), favor the fridge, and skip meals already eaten today.
15. **Built 2026-11-01, waiting for Dev to try them on the phone** (Dev asked to
    commit before checking):
    - Ingredient amounts (written for all 26 recipes, for the whole recipe;
      the AI generator returns them too) in the recipe preview, the cooking
      Ingredients sheet, and under each cooking step ("Garlic 2 cloves").
    - Phone: Preferences moved from the bottom bar to a gear in the header's
      top-right corner.
    - Shorter "✨ New recipes with AI" panel text, on laptop and phone.
    - Phone: the Today card sits at the top of the Dashboard only (Dev did
      not want it on top of the Grocery list); elsewhere it stays in the side
      panel.
    - "Other amount" box for typing a custom number of servings eaten (like
      0.75) when finishing cooking, logging, or editing a meal. Interpreted as
      servings eaten, not cooked; confirm with Dev.
    - Phone: recipes show one per row so no card spills outside its section
      (two columns were overflowing on 390–430px phones).
16. **Real recipes from the web in search** (built 2026-11-02; Dev tried
    "rice" and Load more: "yes it works"): searches also show recipes from
    TheMealDB, a free online recipe library, 10 at a time with "Load more
    recipes", grouped and filtered like Homely's own. Each has a photo, amounts,
    steps, and often a YouTube link; diet and allergens are worked out from
    the ingredients, and recipes that don't fit the user's diet are hidden.
17. **Cook and log online recipes** (built 2026-11-03; waiting for Dev to try
    it, Dev asked to commit first): online recipes get "Cook this recipe" (the
    same step-by-step mode with amounts and timers) and "Log it without
    cooking mode". Opening one asks Gemini for calories, macros, servings, and
    time (30 estimates a day, saved so each recipe is estimated once); if that
    fails, a built-in table of common ingredients gives a rough estimate for 4
    servings. The recipe says which ("about" vs "roughly … kcal"). Cooked or
    logged online recipes are saved so meal history keeps them.
    - Finish line: search "leek", open a "From the web" recipe, see "about …
      kcal", log 2 servings, and Today goes up by about twice that.
18. **Faster AI recipes** (built 2026-11-08 in the "Say what you saw" lesson;
    waiting for Dev to try it): a Gemini model that just timed out or was busy
    is skipped for 5 minutes, and a stuck model is given up on after 25
    seconds instead of 40. Measured: 56 s before; 40 s for the first request
    after a model gets busy, then 16 s.
19. **My Recipes tab, first piece** (built 2026-11-08; Dev checked it on the
    laptop: "it looks good"): a new tab with three green folders in a row
    (Favorites, Recently cooked, Recently viewed: the last 20 opened), "My
    folders" (create, rename, delete with Undo), and "Import my own recipe"
    with four choices, of which only "Type it in" works so far (blank
    calories are estimated from the ingredient table). The recipe popup got
    ♡ Favorite and "Save to folder". "Recommended for you" is repeated here.
    On laptops the daily calories card stays at the top of the side panel
    with the AI block right under it (Dev's request). Dev's renames: the AI
    block is "Create tailored recipes" with the description "Generate 4
    recipes to reach your diet goals with what you have in your fridge right
    now.", the "AI recipe" tag is now "Made for you" (light rust, no sparkle),
    the "Create recipes" button lost its sparkle, and the "Written by AI"
    fine print was removed.
20. **Built 2026-11-09, waiting for Dev to try them** (Dev asked to commit
    first):
    - Real food photos instead of emoji on every recipe: a photo banner on
      recipe cards, a large photo header in the recipe popup (with the
      "Photo by … on Unsplash" credit), small photos in lists. The 26 built-in
      recipes have photos picked by hand; AI-made and typed-in recipes get
      one looked up by name on Unsplash once, then saved. A sage tile with a
      fork and knife shows while there is none.
    - "Add recipes" in Favorites and in your own folders: a popup to search
      or browse All recipes and the other folders, tick several, and add them
      at once.
    - Plain water is always ticked: never missing, never on the grocery list.
    - Several goals at once in Preferences and the welcome survey (at least
      one). Macro targets are averaged across goals, the sugar limit is 25 g if
      Reduce Sugar is picked, and recipes rank higher the more goals they fit.
21. **Import recipes from a screenshot, website, or YouTube video** (built
    2026-11-09; waiting for Dev to try it, Dev asked to commit first): each
    fills in the "Type it in" form for Dev to check before saving. Websites
    are read from their built-in recipe data when they have it (BBC Good Food
    and NYT Cooking came back exact, no AI needed), otherwise Gemini reads the
    page; sites that block apps (AllRecipes) suggest a screenshot. Videos must
    be public YouTube links; TikTok and Instagram suggest a screenshot. 10
    imports a day. Ingredient notes ("1 onion, chopped") now stay with the
    amount so fridge matching still works.
    - Finish line: import one recipe each way, see the form filled in
      correctly, save, and the recipe opens ready to cook. A real YouTube
      recipe video hasn't been tried end to end yet.
22. **Mobile app** (discussed 2026-11-09, Dev hasn't chosen yet): Claude's
    suggestion is to finish the Vercel deploy, then make Homely installable
    to the home screen (a PWA, works on iPhone and Android). A Capacitor
    Android app is possible later; an iPhone app needs a Mac.
23. **Sign-in and accounts** (built 2026-11-12, Dev hasn't tried it yet):
    Homely opens on a sign-in / create-account screen in its own style. Each
    account's data is saved separately, so a new account gets the welcome
    survey and a returning one doesn't. Sign out is at the bottom of
    Preferences. It asks for the password again after a week without opening
    Homely (Claude's reading of "a week"; Dev can switch it to a week since the
    last password). For now accounts live on this device only.
    - Finish line (Dev's): register a new account and see the survey; sign out,
      sign back in, and see no survey.
    - Still to do: an online database (Supabase or Firebase, which Dev would
      set up) so the same account works on another phone; moving data saved
      before accounts into the first account; counting daily limits per
      account; requiring sign-in for the server functions.
    - 2026-11-20: Behind the sign-in card is Dev's own "Homely" wordmark design
      (tilted, connected letters), zoomed in 30% so the ends of the H, l, and y
      run off the screen. Phones show the design's left half above its right
      half so letters stay whole.
    - Open question: the Grocery tab badge only shows a number once 5+ items
      are on the list (the shopping alert's threshold).
24. **Redesign, continued** (Dev's chosen order): steps 1–3 done (design
    system and ivory sidebar; names, greeting, and Log out; dashboard). Next,
    one page at a time: My Fridge grouped by urgency; Grocery list grouped by
    category with source tags; My Recipes cards and filters; My Nutrition with
    a clear daily ring and empty state; Preferences saying what each setting
    changes. Then an interactions pass (hover, focus, disabled, loading, no
    dead buttons), QA at laptop, tablet, and phone sizes, then the play-test.
    - Waiting for Dev to try: "Recipes to add" in a folder (open a Breakfast
      folder and see breakfast picks with % in stock and an Add button).
25. Phone polish pass, including making Homely installable to the home screen.
26. Animations and swipe gestures (expiry timeline, swipe to use up / toss).

## Validation plan

Added 2026-11-10. Ways to check Homely works, from narrow to real use. Each
feature in **Next** should reach at least level 6 before it counts as done.

| # | Check | Catches | Misses | Status |
|---|-------|---------|--------|--------|
| 1 | Type check + lint | typos, wrong names, missing fields | whether anything works | every change |
| 2 | Logic tests (Vitest) | wrong rules (water, goals, import parsing) | the screen; shares Claude's assumptions | 148 pass |
| 3 | Screen tests (Testing Library) | broken flows | looks, real network | in place |
| 4 | Live service calls | real Gemini/Unsplash/site behavior | the app; uses quota | done for imports |
| 5 | Claude drives the app | parts that fail together, phone-width layout | touch, camera, feel | done so far |
| 6 | Dev tries one thing | does it do what Dev meant | newcomer confusion | imports, photos, Add recipes, water, goals waiting |
| 7 | Vercel deploy | missing keys, function time limits, build errors | people | not started |
| 8 | Play-test with real players (below) | confusing screens, hidden actions, first run | long-term use | needs 7 |
| 9 | Dev uses it for a week | whether it's actually useful | other people | not started |

Ideas not yet built: a Playwright phone-size "simulated user" journey, a
Diagnostics page with recent errors and timings, a daily health check of the
live API, and a fresh agent acting as a first-time user.

### Play-testing with real players

Suggested by Dev's partner (2026-11-10). Real people use Homely for a real task
while Dev watches.

- **Who:** 3 to 5 people who actually buy groceries (friends, roommates,
  family). At least one iPhone and one Android, and not only CS students.
- **Setup:** each person uses the Vercel link on their own phone, so they get
  the real first-run experience on a fresh device. Fallback before the deploy:
  Dev's phone on the Wi-Fi link, starting from a cleared app.
- **Bring:** a real grocery receipt (or a photo of one). Ask them to cover card
  digits; the photo goes to Gemini to be read.
- **Tasks** (give the goal, not the steps):
  1. Set Homely up for yourself.
  2. Add the groceries from your receipt.
  3. Find something to cook tonight.
  4. Save a recipe you like from a website.
  5. What do you need to buy this week?
- **During (15 to 20 minutes):** they think out loud; Dev stays quiet and
  notes every hesitation, wrong tap, and question. Help only if they are stuck
  for over a minute, and write that down as a finding.
- **After, three questions:** What was confusing? What would make you open it
  again? Would you use it this week?
- **Optional:** ask one or two people to keep using it for a week and check in.
- **Limits to plan around:** space the sessions out. Unsplash's demo key allows
  50 photo lookups an hour shared by everyone, and Gemini's free tier is shared
  across all testers (each phone also gets 10 scans a day).
- **Afterwards:** record findings here with the date, and turn the top three
  into items in **Next**.
- **Catches:** unclear labels, hidden buttons, a confusing welcome survey, real
  receipts that scan badly, iPhone or Android quirks.
- **Misses:** whether people keep using it after the first day (that needs the
  week-long follow-up), and testers being polite while Dev watches.

### Automated feature tests

Suggested by Dev's partner (2026-11-10). For each feature, a test does what a
user would do and checks the feature's finish line, so a later change can't
quietly break it. Run with `npm test`.

- **What exists:** 148 tests. 28 of them are screen-level tests in
  `src/App.test.tsx` that click through real flows (welcome survey, My Fridge
  filters and Undo, cooking with a timer, nutrition calendar, AI and web
  recipes, My Recipes folders, website import, Preferences). The other 120
  test the rules behind them (expiry, matching, grocery list, nutrition,
  import parsing, photos). Gemini, Unsplash, and recipe sites are replaced
  with recorded answers, so the tests are free, fast, and the same every run.
- **Rule going forward:** a feature's finish line in **Next** becomes a
  screen-level test before the feature is committed. A bug fix gets a test
  that would have caught it.
- **Gaps to fill:**
  1. Receipt scan from photo to review list to My Fridge (the test today
     only opens the scan dialog).
  2. Screenshot import and YouTube import (only website import is tested on
     screen).
  3. Grocery list and the "time to go shopping" alert as a user sees them.
  4. Add recipes popup choosing from another folder; water never on the
     grocery list, checked on screen.
- **Run on every push (not set up yet):** a free GitHub Actions job that runs
  the type check, linter, and tests whenever code reaches GitHub. Catches a
  commit that only worked on Dev's laptop; shows a red mark on GitHub.
- **Real-browser tests (not set up yet):** Playwright at phone size for the
  main journey, since the current tests run without CSS or real layout.
- **Catches:** something that used to work breaking after a change, wrong
  rules, buttons that stop doing their job, bad input not being rejected.
- **Misses:** how it looks and feels, confusing screens (that's play-testing),
  and real Gemini, Unsplash, or site behavior changing, because the recorded
  answers don't change. The tests are also written by Claude, so a feature
  Claude misunderstood can still pass; Dev's quick check (level 6) covers that.

### Human check of trackpad smoothness

Suggested by Dev's partner (2026-11-10). A person scrolls and swipes through
Homely on a laptop trackpad and judges how it feels, because tests can't tell
smooth from janky. On phones the same check is done with a finger. It matters
most before the planned animations and swipe gestures (item 24 in **Next**).

- **Who and where:** Dev, plus one play-tester on their own laptop. Try an
  older or cheaper laptop too, or Chrome's CPU slowdown setting, since a fast
  laptop hides stutter. Use the Vercel link once it exists (the dev server is
  slower than the real build).
- **What to scroll (two fingers, slow then fast):**
  1. My Fridge with the sample fridge loaded, and the recipe list with 20+
     results (cards with photos, which load as you scroll).
  2. A recipe popup and the Add recipes popup: does the popup scroll while
     the page behind stays still? (These popups blur the page behind them,
     which can make scrolling stutter.)
  3. The cooking screen, then minimize it and scroll the page.
  4. The search filter chips, which scroll sideways on narrow windows.
  5. The sticky header: does it stay put without flickering?
- **What to watch for:** stutter or jumps, photos popping in and shifting the
  page, the page behind a popup moving, a sideways swipe accidentally going
  back a page, scrolling that stops at the end of a popup and then suddenly
  moves the page.
- **How to record it:** rate each area 1 to 5 and write one line on anything
  below 4, with the laptop and browser. Claude then measures the flagged area
  with Chrome's performance recorder to find the cause.
- **Catches:** stutter, layout jumps, scroll getting stuck or leaking to the
  page behind, gestures that fight the browser's own back swipe.
- **Misses:** problems on laptops or browsers nobody tried (Safari on a Mac
  trackpad scrolls differently from Windows), and small differences people
  disagree on. Ratings are opinions, so the measurement is what proves a fix.

## Problems

- 2026-12-22: Scanning on the laptop said "Something went wrong while scanning." Cause: Norton Antivirus
  inspects HTTPS with its own certificate, which Node doesn't trust (the 2026-12-06 problem again, when the
  server is started without the special option). Fix: `npm run dev` now trusts Windows' certificates by itself.

- 2026-11-09: A YouTube import failed with "The server's API key isn't
  working." Cause: Gemini answers 403 for videos it can't watch (the test
  video ID wasn't available), and Homely read every 403 as a bad key. Now a
  video Gemini can't open says to check that it's public and the link is right.

- 2026-11-08: "Create recipes" with AI showed loading for a long time (Dev).
  Cause: the first model (Gemini 3.8 Flash) was busy and timed out after 40
  s on every request before the next model answered in ~15 s. Fix: busy
  models rest for 5 minutes, and the per-model wait is 25 s (see Next 18).
- 2026-11-02: Load more for "rice" added only 1–3 recipes (Dev). Cause: the
  library's ingredient search returns only names, so each page looked up 10
  meals and most were hidden by the user's diet. Fix: also search related
  ingredients (basmati, jasmine rice…) and keep looking up until 10 visible
  ones are found (at most 40 lookups); an end note says when the library
  has run out.

- 2026-11-01: Recipe cards spilled outside "Recommended for you" on Dev's
  phone. Cause: phones 381–760px wide got two grid columns sized by their
  content, so long names and tags widened them past the panel (a 375px test
  screen used one column, hiding it). Fix: one column under 560px, and
  columns that can't grow past their share (minmax(0, 1fr)).
- 2026-11-01: Searching "eggs" listed Veggie Fried Rice as an egg dish,
  because "veggie" contains "egg". Fix: match from the start of a word; the
  grouping test caught it.

- 2026-10-31: After minimizing or stopping cooking, no page could scroll (Dev
  saw it on phone and laptop). Cause: the cooking screen opened while the
  recipe popup was still closing, saved the page's "scrolling locked" state,
  and restored it later. Fix: src/useScrollLock.ts counts open popups and
  unlocks when the last one closes; a regression test follows Dev's steps.
- 2026-10-31: On Dev's iPhone (Safari at http://192.168.1.119:5173), the
  welcome screen's buttons did nothing. Cause: crypto.randomUUID only exists
  on secure pages (https or localhost), and the sample fridge, scans, and
  grocery entries all used it for IDs. Fix: src/newId.ts falls back to
  crypto.getRandomValues; a regression test removes randomUUID to check.
  Phones also needed Node.js allowed through the Windows firewall (private
  networks only), which Dev did.
- 2026-10-13: "Server is missing its GEMINI_API_KEY" even after Dev saved the
  key. Cause: the dev server had copied the empty key from before, and Vite
  never overwrites an environment value that is already set. Fix: the dev
  server now reads `.env` fresh on every scan.
- 2026-10-13: Gemini's newest Flash models returned 503 "high demand" to
  free-tier requests, and one took ~3 minutes to answer. Fix: the scan
  function tries 3.8 Flash → 3.5 Flash → 3.7 Flash → 3.1 Flash-Lite, skipping
  any model that is busy, retired, out of quota, or slower than 15 seconds.
- 2026-10-13: "Done shopping" put bought items back as "1 count", which the
  "last one left" rule flagged at once, so they reappeared on the list. Fix:
  buying adds to an item you still have, and replacements keep their unit.
  A regression test covers it.
- 2026-10-13: The calorie goal field silently refused to save values like 2230
  because the browser's built-in form check required multiples of 50. Fix:
  our own validation with a clear message; a test covers it.
- 2026-12-06: Every AI feature failed locally with "fetch failed". The cause
  was this computer's network or antivirus checking HTTPS with its own
  certificate, which Node doesn't trust by default. Fix: start the dev server
  with `$env:NODE_OPTIONS = '--use-system-ca'` (now in the README).
- 2026-12-06: The page went blank after adding the meal plan, because the
  browser code imported a value from the server file, which pulled server code
  into the page. Fix: import only types from `api/` files.
- 2026-12-07: Recommendations barely changed with diet or cuisine. Causes:
  only 26 built-in recipes, and cuisine preferences were used only in
  Explore, not in "Recommended for you". Fix: the online library plus a
  ranking that pulls liked cuisines up.
- 2026-12-11: Searching online recipes for several words found nothing,
  because the code split on the letter "s" (`/s+/`) instead of on spaces
  (`/\s+/`). Fixed, with a test.
- 2026-12-11: Dev's phone couldn't open the dev server on campus Wi-Fi, which
  keeps devices from reaching each other, and Windows treated the network as
  Public. Fix: Dev's iPhone hotspot, set to Private on the laptop.
- 2026-12-11: Sign-up on the phone stuck on "One moment…". Browsers only
  offer `crypto.subtle` (used to hash passwords) on https:// or localhost, so
  it was missing at http://172.20.10.13, and the error was never caught. Fix:
  Homely's own PBKDF2 code gives the same hash when it's missing (checked
  against published test values), and the form now always shows an error.

## Decisions

- 2026-12-22: Password resets and deleting accounts. Claude's choices:
  - Asking for a reset link gives the same answer whether or not the account exists.
  - Saving a new password signs out the person's other devices, in case someone else knew the old one.
  - Accounts are deleted by a database function that takes no input and only deletes its caller, so no secret key
    is needed. Deleting also clears what that browser saved for the account.
  - A test lists every table, so a new one can't be left out of account deletion.

- 2026-12-22: Preferences sync setting by setting, and the last change to one setting wins (agreed with Dev). For
  devices set up before this, the first to sync wins, except that allergies from both are kept (Claude's choice:
  losing an allergy could be unsafe). Until the preferences table exists, the rest of Homely syncs without it.

- 2026-12-22: Daily AI limits moved into the database. Claude's choices:
  - All six AI features are counted per account, with the same limits as before.
  - A try is counted before the AI is asked and never given back; a use is counted once it answers. People only
    see uses, so a failed scan is free, but tries stop at three times the limit so failures can't be endless.
  - The server passes on the person's own sign-in instead of holding a secret Supabase key.
  - Limits reset at the person's own midnight. If the count can't be checked, the AI doesn't run.
  - Without the Supabase settings the count stays in the browser and the endpoints are open.

- 2026-12-22: Dev chose to add a database (Supabase: Postgres and sign-in together), partly to prepare for
  technical interviews. Claude's choices:
  - Each device remembers the fridge as the server last had it, and compares both sides with that. Offline
    changes are kept, and deleted food doesn't come back.
  - If two devices change one item, the last to sync wins. An edit beats a deletion.
  - The database checks who owns every row (row-level security); a test runs those rules in a real Postgres.
  - Fridges saved before accounts were online are uploaded when someone registers with the same email.
    This was planned for stage 2, but without it their food could have been lost.
  - Without the Supabase settings Homely works as before, so the live site is unaffected until they're added.
  - Homely still asks for the password again after a week away.

- 2026-11-12: Accounts. Dev wants each person's data kept secure and personal,
  and Homely to feel like an established platform anyone can use. Claude
  pointed out a real account needs an online database Homely doesn't have, and
  that asking for a password after 2 days could annoy people; Dev went ahead
  and changed it to a week. First version keeps accounts on the device
  (passwords stored only as salted hashes) until Dev sets up a sign-in service.
- 2026-11-20: The sign-in background is Dev's design image, not typed
  letters. Claude first rebuilt it from tilted DM Sans letters, but Dev said it
  looked like separate blocks: the design's letters flow into each other, which
  typed letters can't do. Trade-off: changing the letters means editing the
  image.
- 2026-11-20: One "still to buy" list for every restock count. Dev wanted
  accuracy, transparency, and consistency in what the app recommends, after
  seeing Restock soon and the grocery list disagree.

- 2026-11-09: Food photos from Unsplash. Dev felt the emoji made Homely "look
  too AI" and wanted real photos that fit the theme. Dev picked Pexels first,
  but Pexels had paused new API keys, so Unsplash was the next choice (TheMealDB
  only has ~300 dishes; Wikimedia photos are uneven). The free key allows 50
  lookups an hour for everyone, so each photo is looked up once and saved.
  Deploying needs UNSPLASH_ACCESS_KEY on Vercel too.
- 2026-11-09: Several goals instead of one primary goal (Dev's request). With
  several, macro splits are averaged and shopping picks are combined (6 at
  most). Conflicting goals (Weight Loss + Muscle Gain) are allowed.

- 2026-11-03: Calories for online recipes (Dev's change to Claude's plan):
  Claude proposed Gemini estimates with "unknown" when they fail; Dev pushed
  back that "unknown" isn't helpful for someone tracking calories, and chose
  Gemini first with Homely's built-in ingredient table as the fallback.
  Claude chose a separate limit of 30 estimates a day (Dev didn't object).
  Typing or adjusting calories when logging was offered and left out.
- 2026-11-02: Online recipes from TheMealDB (Dev chose option C) so search
  feels like browsing recipes online, with variety beyond the 26 built-in
  and AI-made recipes. Free, no key, works from the browser.

- 2026-10-06: Set aside the campus study-spot social network prototype. Dev
  wanted something else; Claude also noted its value depends on many live
  users, which a single tester can't experience.
- 2026-10-13: Rebuild the fridge prototype (Larder) around effortless photo
  entry. On 2026-10-06 Dev had set the fridge idea aside as already built, then
  chose this direction for the project. Alternatives considered: a brain-dump
  day planner, a life-admin inbox, a point-and-ask camera assistant, a receipt
  expense splitter.
- 2026-10-13: Mobile-first web app, because groceries get scanned in the
  kitchen on a phone, and anyone can open it from a link with no install.
  Alternatives: Android app, desktop-only web.
- 2026-10-13: Stack: React + TypeScript + Vite, Framer Motion for animation,
  hosted on Vercel (Claude's choice; Dev can overrule).
- 2026-10-13: Claude API for photo scanning, called from a server function so
  the API key stays out of the browser. Alternative: Google Gemini (free tier).
- 2026-10-13: Scanning is a feature of the full Larder platform from the
  prototype (dashboard, My Fridge, recipes, shopping suggestions, preferences,
  welcome setup), not a standalone scan app. Dev's call: the prototype platform
  is the product. Works on phone (bottom tab bar) and laptop (sidebar).
- 2026-10-13: Switched scanning from Claude to Google Gemini's free tier
  (default model gemini-3.8-flash, overridable with GEMINI_MODEL). Dev chose it
  because it's free and comparable at reading receipts. Tradeoffs accepted:
  free-tier quotas can change, and Google may use free-tier inputs to improve
  its products (the scan screen says so). Alternatives considered: Claude
  (~3–5¢ per scan), on-device OCR (no grocery-haul photos), barcodes (one item
  at a time).
- 2026-10-13: Limit of 10 scans per device per day, counted in the browser.
  Covers a big shopping day plus retries; with a free key, abuse can only use
  up the quota, not cost money. A server-side limit can come later if needed.
- 2026-10-13: Milestone 1 covers both receipt and grocery-haul photos (Dev's
  choice).
- 2026-10-13: Collaboration style: Conversational.
- 2026-10-13: Grocery planning design (from Dev's answers): in-app alert
  rather than phone push (push needs a server and accounts); "I made this"
  subtracts one of each ingredient but leaves pantry staples (Condiments,
  Grains) alone, since recipes have no amounts; likes are asked at welcome
  setup and then learned from cooking. The alert appears at 3+ items to buy;
  "Not now" snoozes it a day; "Not needed" hides a suggestion for a week.
  Added 12 recipes across 7 cuisines so exploring has variety. Goal-based
  shopping suggestions now go to the grocery list, not straight to the fridge
  (Claude's call). A food you love outranks a cuisine you like.
- 2026-10-31: First change after tester feedback ([TESTER 1] and [TESTER 2],
  2026-10-27): show where every expiry date comes from. Both testers asked how
  Larder knows what's expired and what's automatic versus manual; Dev saw them
  hesitate on the fridge tab for the same reason. Chosen before Dev's other
  idea (tappable dashboard stats) because the dashboard shows the same dates
  people didn't trust yet. Dev's wording: the tag reads "Set by you". Tapping
  the date opens details too, because testers tried tapping dates (Claude's
  call). Items saved before this change show no tag and say so in details.
- 2026-10-31: Renamed the app from Larder to Homely, the name from Dev's own
  wireframes made a year earlier (a 12-page mockup: scan your fridge, meals
  from real-time stock, shopping lists, nutrition trackers). The saved-data
  keys stay "larder.v1" and "larder.scans.v1" so nobody's fridge or scan
  count is lost. Trying DM Sans (the wireframes' interface font) in place of
  Figtree, then (Dev's call) for headings too in place of the Fraunces serif,
  so the whole app uses one font as in the wireframes. Wireframe palette: deep sage #3a4335,
  mint-sage #b1c8ba, off-white #f7f6f3, coral #e96e62.
- 2026-10-31: iOS: Dev wants Homely on iPhone too but has no Mac, and a
  native iOS app needs Xcode on a Mac (plus a paid Apple account for
  TestFlight). Plan: keep it a web app, make it installable to the home screen
  (PWA) during the phone polish pass, and keep the code ready to wrap with
  Capacitor if a Mac becomes available.
- 2026-10-31: Nutrition tracking design (Dev's choices): track protein,
  carbs, fat, fiber, and sugar (Dev's "dairy" is a food group; macros are
  what nutrition apps track and can be estimated per recipe); ask servings
  eaten after cooking so parents cooking for family aren't counted as eating
  it all; calendar rings green/yellow/red; build in two steps. Macro goals
  come from the calorie goal and primary goal; sugar is a limit. Meals logged
  before this count as 1 serving eaten (Claude's call).
- 2026-11-01: Recipe search plus AI generator combined on the dashboard
  (Dev's idea, Claude's layout): search covers saved recipes first, and the
  AI panel creates more when they run out. 10 generations a day, 4 recipes
  each (Claude's suggestion, Dev didn't object). A shared recipe library
  (src/recipeLibrary.ts) lets generated recipes work everywhere built-in
  ones do. Vercel deploy postponed until Dev does the account step.
- 2026-11-01: Dashboard sections renamed so they're easy to tell apart (Dev's
  request after trying it): "Recommended for you" (matched to the fridge),
  "✨ Create new recipes with AI", and "Try something new" (was "Recipes to
  explore"), each with a one-line subtitle. Recipes showing in the AI section
  are left out of the other sections and search results, so nothing appears
  twice.
- 2026-11-26: Expired food (Dev's call): count it as available for recipes
  but flag it, since many foods are fine a few days past the date. Expired
  items made every recipe say "0 ready to cook" before. Dev first had a
  warning sentence on each card, then asked for a short "Uses expired food"
  tag instead, keeping the detailed tag in the ingredient list.
- 2026-11-26: Folder suggestions use Gemini (Dev's choice over word matching
  only) because only an AI understands themes like "Christmas"; stock is
  weighed in the app so fridge contents never go to the AI. Dev chose to add
  an optional folder description to help with vague names. Claude's calls:
  60/40 fit/stock weighting, 4 shown with Show more up to 8, the 10-second
  fallback, and 20 AI picks a day.
- 2026-11-26: Quantities (Dev's question about pepper and flour vs bananas).
  Claude proposed tracking food as counted, pantry package, or fresh package;
  Dev chose it and added that packages can take a total size so Homely can
  estimate grams, cups, or portions left. Dev chose to leave packages with no
  size alone when cooking (a pinch of pepper shouldn't halve the jar). Claude's
  calls: pantry and fresh packages behave the same in code; level cut-offs at
  two-thirds and one-third; the old "Grains and Condiments never go down" rule
  replaced by "no size, no change".
- 2026-11-26: Expiry estimates for hand-added food come from a built-in food
  guide (instant, no AI, works offline) rather than Gemini (Claude's call).
- 2026-12-03: License: Apache 2.0 (Dev's choice), in LICENSE as
  "Copyright 2026 Dev". Dev wants people to be able to use Homely; a
  permissive license keeps Dev's copyright notice on every copy, which marks
  Dev as the one who made it. Dev picked Apache 2.0 over MIT. The parts from
  elsewhere (libraries, Unsplash photos, fonts, TheMealDB recipes, starter
  template) keep their own terms.
- 2026-12-06: Weekly meal plan lives on My Nutrition, with a short version on
  the dashboard (Dev's design, from a mockup Dev reviewed). Week = the next 7
  days, with arrows to other weeks (Dev). "Generate the week" asks whether to
  fill only empty meals or start over (Dev). Dev wanted AI to plan around what
  is left each day after earlier meals; Claude's calls: one snack a day, past
  days never regenerated, tap-to-move as the phone fallback for dragging, and
  Homely's own planner when the AI is busy (10 AI plans a day).
- 2026-12-07: Grocery amounts are set on the running list itself, not in a
  review at Done shopping (Dev's choice: the app should already know what to
  add). Claude's calls: amounts 1 to 99; recipe ingredients start at 1.
- 2026-12-07: More recipe variety from an online library (Dev chose it over
  having the AI write more recipes or adding more built-in ones, because Dev
  wants many dishes to scroll through). Claude's calls: TheMealDB's free
  library, refreshed weekly; desserts left out of recommendations and the
  meal plan; a liked cuisine adds a large boost (+50, against at most 100 for
  fridge match), so changing cuisines clearly changes the list.
- 2026-12-11: Lucide line icons instead of emojis (Dev's choice: Homely should
  look like a professional, reputable platform, not AI-generated). Claude's
  call: four soft color tones by kind of food.
- 2026-12-11: Recommended search in My Recipes only, and it includes online
  results (both Dev's choices).
- 2026-12-11: Fridge scanning updates food already logged instead of adding a
  duplicate (Dev's choice). Dev picked up to 4 photos; Claude's call was to
  allow 8 (each sent smaller). Dev can ask to lower it back to 4.
- 2026-12-11: Scan wait: a learned countdown plus smaller fridge photos (Dev
  chose this over also lowering the AI's image detail, which could miss
  small items).
