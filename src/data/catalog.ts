// Recipes, preference options, and shopping picks, carried over from the Homely prototype.
import type { Category } from "../types";
import { BUILT_IN_PHOTOS } from "./builtInPhotos";

export const DIETS = ["Omnivore", "Vegetarian", "Vegan", "Pescatarian", "Keto", "Paleo"] as const;
export type Diet = (typeof DIETS)[number];

export const GOALS = ["Weight Loss", "Muscle Gain", "Increase Protein", "Reduce Sugar", "Eat Healthier", "Maintain Weight"] as const;
export type Goal = (typeof GOALS)[number];

export const ALLERGIES = ["dairy", "gluten", "eggs", "nuts", "soy", "fish", "shellfish"] as const;
export type Allergy = (typeof ALLERGIES)[number];

export const DIET_DESCRIPTIONS: Record<Diet, string> = {
  Omnivore: "Eats everything",
  Vegetarian: "No meat or fish",
  Vegan: "Plant-based only",
  Pescatarian: "Fish, no meat",
  Keto: "Low-carb focus",
  Paleo: "Whole-food based",
};

export const GOAL_DESCRIPTIONS: Record<Goal, string> = {
  "Weight Loss": "Lighter, lower-cal meals",
  "Muscle Gain": "Calorie & protein dense",
  "Increase Protein": "Protein-forward picks",
  "Reduce Sugar": "Lower added sugar",
  "Eat Healthier": "Balanced, whole foods",
  "Maintain Weight": "Steady & balanced",
};

export const CUISINES = ["American", "Mexican", "Italian", "Mediterranean", "Asian", "Indian", "Breakfast"] as const;
export type Cuisine = (typeof CUISINES)[number];

export interface Recipe {
  id: string;
  name: string;
  emoji: string;
  cuisine: Cuisine;
  ingredients: string[];
  /** The one to three foods the dish is built around, used to group search results. Missing on older AI recipes. */
  mainIngredients?: string[];
  /** How much of each ingredient the whole recipe uses, like "2 cloves". Missing on older AI recipes. */
  amounts?: Record<string, string>;
  /** Set on recipes from the online recipe library, which have no calories, time, or servings. */
  web?: WebRecipeInfo;
  /** A real photo of the dish from Unsplash. Recipes from the online library use web.imageUrl instead. */
  photo?: RecipePhoto;
  tags: string[];
  goalTags: Goal[];
  allergens: Allergy[];
  /** Per serving. */
  calories: number;
  time: number;
  servings: number;
  steps: string[];
  /** Estimated grams per serving, consistent with the calories. */
  nutrition: Nutrition;
}

/** An Unsplash photo: its address (sizes are added when shown) and the photographer to credit. */
export interface RecipePhoto {
  url: string;
  credit: string;
  creditUrl: string;
}

export interface WebRecipeInfo {
  /** Where the dish is from, like "Tunisian", or its category when that's unknown. */
  origin: string;
  /** False when the origin didn't map to one of Homely's cuisines, so cuisine filters leave it out. */
  cuisineKnown: boolean;
  imageUrl?: string;
  videoUrl?: string;
  sourceUrl?: string;
  /** How the calories were worked out: by Homely's AI, or roughly from Homely's ingredient table. Missing when unknown. */
  estimate?: "ai" | "table";
}

export interface Nutrition {
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
}

// Estimated grams per serving: [protein, carbs, fat, fiber, sugar]. Protein and
// carbs are 4 kcal/g and fat 9 kcal/g, so each row adds up to about the recipe's calories.
const NUTRITION: Record<string, [number, number, number, number, number]> = {
  r1: [18, 48, 6, 5, 30],
  r2: [22, 6, 30, 2, 3],
  r3: [36, 10, 30, 3, 2],
  r4: [16, 52, 17, 14, 4],
  r5: [36, 52, 14, 4, 5],
  r6: [13, 7, 19, 2, 5],
  r7: [42, 58, 24, 3, 4],
  r8: [11, 54, 5, 6, 22],
  r9: [12, 34, 18, 4, 3],
  r10: [16, 46, 4, 15, 6],
  r11: [14, 30, 20, 9, 3],
  r12: [22, 44, 5, 4, 24],
  r13: [7, 9, 18, 2, 5],
  r14: [34, 50, 20, 4, 4],
  r15: [18, 16, 22, 4, 9],
  r16: [15, 64, 22, 12, 8],
  r17: [44, 66, 18, 14, 4],
  r18: [14, 62, 14, 5, 5],
  r19: [18, 64, 26, 4, 3],
  r20: [34, 32, 17, 10, 7],
  r21: [38, 10, 22, 3, 5],
  r22: [22, 60, 16, 5, 9],
  r23: [20, 46, 24, 10, 3],
  r24: [15, 44, 11, 5, 16],
  r25: [28, 40, 15, 8, 4],
  r26: [20, 76, 6, 14, 6],
};

const RECIPE_LIST: Omit<Recipe, "nutrition">[] = [
  {
    id: "r1", name: "Greek Yogurt Parfait", emoji: "🥣", cuisine: "Breakfast", ingredients: ["greek yogurt", "banana", "oats", "honey"],
    mainIngredients: ["greek yogurt"],
    amounts: { "greek yogurt": "1 cup", banana: "1", oats: "¼ cup", honey: "1 tbsp" },
    tags: ["vegetarian"], goalTags: ["Weight Loss", "Increase Protein"], allergens: ["dairy"], calories: 320, time: 5, servings: 1,
    steps: ["Spoon greek yogurt into a glass or bowl.", "Slice the banana and layer it over the yogurt.", "Sprinkle oats on top for crunch.", "Drizzle honey to finish and serve chilled."],
  },
  {
    id: "r2", name: "Veggie Omelette", emoji: "🍳", cuisine: "Breakfast", ingredients: ["eggs", "spinach", "bell pepper", "cheddar cheese", "butter"],
    mainIngredients: ["eggs"],
    amounts: { eggs: "3", spinach: "1 handful", "bell pepper": "½", "cheddar cheese": "¼ cup, shredded", butter: "1 tbsp" },
    tags: ["vegetarian", "keto"], goalTags: ["Increase Protein", "Muscle Gain"], allergens: ["dairy", "eggs"], calories: 380, time: 10, servings: 1,
    steps: ["Whisk the eggs in a bowl with a pinch of salt.", "Melt butter in a pan over medium heat.", "Add spinach and bell pepper, cook until softened, about 3 minutes.", "Pour in eggs and cook 2 minutes until just set, then sprinkle cheddar, fold and serve."],
  },
  {
    id: "r3", name: "Garlic Butter Salmon", emoji: "🐟", cuisine: "American", ingredients: ["salmon", "garlic", "butter", "lemon", "broccoli"],
    mainIngredients: ["salmon"],
    amounts: { salmon: "2 fillets (about 300 g)", garlic: "3 cloves", butter: "2 tbsp", lemon: "1", broccoli: "1 head" },
    tags: ["pescatarian", "keto", "paleo"], goalTags: ["Increase Protein", "Weight Loss"], allergens: ["fish", "dairy"], calories: 460, time: 20, servings: 2,
    steps: ["Season salmon fillets with salt and pepper.", "Melt butter with minced garlic in a hot pan.", "Sear salmon 4 minutes per side, basting with garlic butter.", "Steam broccoli and finish the plate with a squeeze of lemon."],
  },
  {
    id: "r4", name: "Black Bean Tacos", emoji: "🌮", cuisine: "Mexican", ingredients: ["black beans", "tortillas", "avocado", "tomato", "onion", "cheddar cheese"],
    mainIngredients: ["black beans", "tortillas"],
    amounts: { "black beans": "1 can (15 oz)", tortillas: "6 small", avocado: "1", tomato: "1", onion: "½", "cheddar cheese": "½ cup, shredded" },
    tags: ["vegetarian"], goalTags: ["Eat Healthier"], allergens: ["dairy", "gluten"], calories: 420, time: 15, servings: 2,
    steps: ["Warm black beans in a pan with a pinch of cumin, about 5 minutes.", "Dice tomato, onion and avocado for topping.", "Warm tortillas and fill with beans.", "Top with cheese, avocado and salsa mix, then fold and serve."],
  },
  {
    id: "r5", name: "Chicken Stir Fry", emoji: "🍲", cuisine: "Asian", ingredients: ["chicken breast", "broccoli", "bell pepper", "garlic", "rice", "soy sauce"],
    mainIngredients: ["chicken breast"],
    amounts: { "chicken breast": "2 (about 400 g)", broccoli: "2 cups florets", "bell pepper": "1", garlic: "2 cloves", rice: "1 cup, uncooked", "soy sauce": "3 tbsp" },
    tags: ["omnivore"], goalTags: ["Muscle Gain", "Increase Protein"], allergens: ["soy", "gluten"], calories: 480, time: 25, servings: 2,
    steps: ["Cook rice according to package directions.", "Slice chicken breast and stir-fry until golden.", "Add broccoli, bell pepper and garlic, stir-fry 4 minutes.", "Splash in soy sauce, toss, and serve over rice."],
  },
  {
    id: "r6", name: "Caprese Salad", emoji: "🍅", cuisine: "Italian", ingredients: ["tomato", "mozzarella cheese", "basil", "olive oil"],
    mainIngredients: ["tomato", "mozzarella cheese"],
    amounts: { tomato: "2", "mozzarella cheese": "1 ball (125 g)", basil: "6 leaves", "olive oil": "1 tbsp" },
    tags: ["vegetarian", "keto"], goalTags: ["Weight Loss", "Eat Healthier"], allergens: ["dairy"], calories: 250, time: 10, servings: 1,
    steps: ["Slice tomato and mozzarella into rounds.", "Layer alternating slices on a plate.", "Tuck basil leaves between the layers.", "Drizzle with olive oil and a pinch of salt."],
  },
  {
    id: "r7", name: "Creamy Chicken Alfredo", emoji: "🍝", cuisine: "Italian", ingredients: ["chicken breast", "pasta", "parmesan", "butter", "garlic", "milk"],
    mainIngredients: ["chicken breast", "pasta"],
    amounts: { "chicken breast": "1 large (about 250 g)", pasta: "200 g", parmesan: "½ cup, grated", butter: "2 tbsp", garlic: "2 cloves", milk: "1 cup" },
    tags: ["omnivore"], goalTags: ["Muscle Gain"], allergens: ["dairy", "gluten"], calories: 620, time: 30, servings: 2,
    steps: ["Boil pasta until al dente, about 10 minutes, and set aside.", "Sear chicken breast slices until cooked through, about 6 minutes.", "Melt butter with garlic, whisk in milk and parmesan until creamy.", "Toss pasta and chicken through the sauce and serve."],
  },
  {
    id: "r8", name: "Overnight Oats", emoji: "🥛", cuisine: "Breakfast", ingredients: ["oats", "milk", "banana", "honey"],
    mainIngredients: ["oats"],
    amounts: { oats: "½ cup", milk: "½ cup", banana: "½", honey: "1 tsp" },
    tags: ["vegetarian"], goalTags: ["Weight Loss", "Eat Healthier"], allergens: ["dairy"], calories: 300, time: 5, servings: 1,
    steps: ["Combine oats and milk in a jar.", "Slice banana and stir half in, save the rest for topping.", "Drizzle in honey and stir well.", "Refrigerate overnight and top with remaining banana before eating."],
  },
  {
    id: "r9", name: "Spinach & Feta Wrap", emoji: "🌯", cuisine: "Mediterranean", ingredients: ["tortillas", "spinach", "feta cheese", "cucumber", "olive oil"],
    mainIngredients: ["spinach", "feta cheese"],
    amounts: { tortillas: "1 large", spinach: "1 handful", "feta cheese": "¼ cup, crumbled", cucumber: "¼", "olive oil": "1 tsp" },
    tags: ["vegetarian"], goalTags: ["Eat Healthier", "Weight Loss"], allergens: ["dairy", "gluten"], calories: 340, time: 10, servings: 1,
    steps: ["Lay a tortilla flat and drizzle with olive oil.", "Layer spinach, crumbled feta and sliced cucumber.", "Roll tightly, tucking in the sides.", "Slice in half and serve."],
  },
  {
    id: "r10", name: "Lentil & Vegetable Soup", emoji: "🍜", cuisine: "Mediterranean", ingredients: ["lentils", "onion", "garlic", "tomato", "carrot"],
    mainIngredients: ["lentils"],
    amounts: { lentils: "1 cup, dried", onion: "1", garlic: "2 cloves", tomato: "2", carrot: "2" },
    tags: ["vegan", "vegetarian"], goalTags: ["Eat Healthier", "Weight Loss", "Reduce Sugar"], allergens: [], calories: 280, time: 35, servings: 3,
    steps: ["Sauté onion and garlic until fragrant.", "Add diced carrot and tomato, cook 3 minutes.", "Stir in lentils and cover with water or broth.", "Simmer 25 minutes until lentils are tender, season and serve."],
  },
  {
    id: "r11", name: "Avocado Toast with Egg", emoji: "🍞", cuisine: "Breakfast", ingredients: ["bread", "avocado", "eggs", "lemon"],
    mainIngredients: ["bread", "avocado", "eggs"],
    amounts: { bread: "2 slices", avocado: "½", eggs: "2", lemon: "½" },
    tags: ["vegetarian"], goalTags: ["Increase Protein", "Eat Healthier"], allergens: ["eggs", "gluten"], calories: 350, time: 8, servings: 1,
    steps: ["Toast the bread until golden, about 3 minutes.", "Mash avocado with a squeeze of lemon and a pinch of salt.", "Fry or poach an egg to your liking, about 4 minutes.", "Spread avocado on toast and top with the egg."],
  },
  {
    id: "r12", name: "Cottage Cheese Bowl", emoji: "🥄", cuisine: "Breakfast", ingredients: ["cottage cheese", "banana", "oats", "honey"],
    mainIngredients: ["cottage cheese"],
    amounts: { "cottage cheese": "1 cup", banana: "½", oats: "2 tbsp", honey: "1 tsp" },
    tags: ["vegetarian"], goalTags: ["Muscle Gain", "Increase Protein"], allergens: ["dairy"], calories: 310, time: 5, servings: 1,
    steps: ["Spoon cottage cheese into a bowl.", "Slice banana over the top.", "Sprinkle with oats for texture.", "Finish with a drizzle of honey."],
  },
  {
    id: "r13", name: "Cucumber Feta Salad", emoji: "🥗", cuisine: "Mediterranean", ingredients: ["cucumber", "feta cheese", "tomato", "olive oil", "lemon"],
    mainIngredients: ["cucumber", "feta cheese"],
    amounts: { cucumber: "1", "feta cheese": "½ cup, crumbled", tomato: "2", "olive oil": "2 tbsp", lemon: "½" },
    tags: ["vegetarian", "keto"], goalTags: ["Weight Loss", "Reduce Sugar"], allergens: ["dairy"], calories: 220, time: 10, servings: 2,
    steps: ["Dice cucumber and tomato into bite-size pieces.", "Crumble feta over the top.", "Whisk olive oil with a squeeze of lemon and drizzle over.", "Toss gently and season with salt and pepper."],
  },
  {
    id: "r14", name: "Beef & Broccoli", emoji: "🥘", cuisine: "Asian", ingredients: ["beef", "broccoli", "garlic", "soy sauce", "rice"],
    mainIngredients: ["beef", "broccoli"],
    amounts: { beef: "300 g, thinly sliced", broccoli: "2 cups florets", garlic: "3 cloves", "soy sauce": "3 tbsp", rice: "1 cup, uncooked" },
    tags: ["omnivore"], goalTags: ["Muscle Gain", "Increase Protein"], allergens: ["soy"], calories: 520, time: 20, servings: 2,
    steps: ["Cook rice according to package directions.", "Slice beef thin and sear in a hot pan until browned.", "Add broccoli and garlic, stir-fry 3–4 minutes.", "Pour in soy sauce, toss to coat, and serve over rice."],
  },
  // Added so "Try something new" has variety across cuisines.
  {
    id: "r15", name: "Shakshuka", emoji: "🍳", cuisine: "Mediterranean", ingredients: ["eggs", "tomato", "onion", "bell pepper", "garlic"],
    mainIngredients: ["eggs", "tomato"],
    amounts: { eggs: "4", tomato: "3", onion: "1", "bell pepper": "1", garlic: "2 cloves" },
    tags: ["vegetarian", "keto"], goalTags: ["Increase Protein", "Eat Healthier"], allergens: ["eggs"], calories: 340, time: 25, servings: 2,
    steps: ["Sauté onion, bell pepper and garlic until soft.", "Add chopped tomato and simmer into a thick sauce, about 10 minutes.", "Make wells in the sauce and crack in the eggs.", "Cover and cook until the whites set, then serve with bread if you like."],
  },
  {
    id: "r16", name: "Chickpea Coconut Curry", emoji: "🍛", cuisine: "Indian", ingredients: ["chickpeas", "coconut milk", "onion", "garlic", "tomato", "rice"],
    mainIngredients: ["chickpeas"],
    amounts: { chickpeas: "1 can (15 oz)", "coconut milk": "1 can (13.5 oz)", onion: "1", garlic: "3 cloves", tomato: "2", rice: "1½ cups, uncooked" },
    tags: ["vegan", "vegetarian"], goalTags: ["Eat Healthier", "Maintain Weight"], allergens: [], calories: 510, time: 30, servings: 3,
    steps: ["Cook rice according to package directions.", "Sauté onion and garlic with curry spices until fragrant.", "Add tomato, chickpeas and coconut milk; simmer 15 minutes.", "Season to taste and serve over rice."],
  },
  {
    id: "r17", name: "Chicken Burrito Bowl", emoji: "🥙", cuisine: "Mexican", ingredients: ["chicken breast", "rice", "black beans", "avocado", "tomato", "lime"],
    mainIngredients: ["chicken breast", "rice"],
    amounts: { "chicken breast": "2", rice: "1 cup, uncooked", "black beans": "1 can (15 oz)", avocado: "1", tomato: "1", lime: "1" },
    tags: ["omnivore"], goalTags: ["Muscle Gain", "Increase Protein"], allergens: [], calories: 610, time: 25, servings: 2,
    steps: ["Cook rice, about 18 minutes, then stir in a squeeze of lime.", "Season and sear the chicken breast, about 6 minutes per side, then slice.", "Warm the black beans and dice tomato and avocado.", "Build bowls with rice, beans, chicken and toppings."],
  },
  {
    id: "r18", name: "Veggie Fried Rice", emoji: "🍚", cuisine: "Asian", ingredients: ["rice", "eggs", "carrot", "peas", "soy sauce", "garlic"],
    mainIngredients: ["rice"],
    amounts: { rice: "2 cups, cooked", eggs: "2", carrot: "1", peas: "½ cup", "soy sauce": "2 tbsp", garlic: "2 cloves" },
    tags: ["vegetarian"], goalTags: ["Maintain Weight", "Eat Healthier"], allergens: ["eggs", "soy"], calories: 430, time: 15, servings: 2,
    steps: ["Use cold, cooked rice if you have it.", "Scramble the eggs in a hot pan, about 2 minutes, and set aside.", "Stir-fry garlic, carrot and peas, then add the rice.", "Toss in the eggs and soy sauce and fry until hot, about 3 minutes."],
  },
  {
    id: "r19", name: "Pesto Pasta", emoji: "🍝", cuisine: "Italian", ingredients: ["pasta", "basil", "parmesan", "garlic", "olive oil"],
    mainIngredients: ["pasta", "basil"],
    amounts: { pasta: "200 g", basil: "2 cups leaves", parmesan: "⅓ cup, grated", garlic: "1 clove", "olive oil": "¼ cup" },
    tags: ["vegetarian"], goalTags: ["Maintain Weight"], allergens: ["dairy", "gluten"], calories: 560, time: 15, servings: 2,
    steps: ["Boil pasta until al dente, about 10 minutes.", "Blend basil, garlic, parmesan and olive oil into a pesto.", "Toss the pasta with the pesto and a splash of pasta water.", "Top with extra parmesan."],
  },
  {
    id: "r20", name: "Turkey Chili", emoji: "🌶️", cuisine: "American", ingredients: ["ground turkey", "black beans", "tomato", "onion", "bell pepper"],
    mainIngredients: ["ground turkey"],
    amounts: { "ground turkey": "450 g (1 lb)", "black beans": "1 can (15 oz)", tomato: "1 can (28 oz), crushed", onion: "1", "bell pepper": "1" },
    tags: ["omnivore"], goalTags: ["Increase Protein", "Weight Loss"], allergens: [], calories: 420, time: 40, servings: 4,
    steps: ["Brown the ground turkey with onion and bell pepper.", "Add chili spices and cook 1 minute.", "Stir in tomato and black beans.", "Simmer 25 minutes and season to taste."],
  },
  {
    id: "r21", name: "Greek Chicken Salad", emoji: "🥗", cuisine: "Mediterranean", ingredients: ["chicken breast", "cucumber", "tomato", "feta cheese", "olive oil", "lemon"],
    mainIngredients: ["chicken breast"],
    amounts: { "chicken breast": "2", cucumber: "1", tomato: "2", "feta cheese": "½ cup, crumbled", "olive oil": "2 tbsp", lemon: "1" },
    tags: ["omnivore", "keto"], goalTags: ["Weight Loss", "Increase Protein"], allergens: ["dairy"], calories: 390, time: 20, servings: 2,
    steps: ["Season and grill or pan-sear the chicken, about 6 minutes per side, then slice.", "Chop cucumber and tomato.", "Whisk olive oil and lemon juice with salt and oregano.", "Toss everything with crumbled feta."],
  },
  {
    id: "r22", name: "Tofu Teriyaki Bowl", emoji: "🍱", cuisine: "Asian", ingredients: ["tofu", "rice", "broccoli", "soy sauce", "garlic"],
    mainIngredients: ["tofu"],
    amounts: { tofu: "1 block (400 g), firm", rice: "1 cup, uncooked", broccoli: "2 cups florets", "soy sauce": "3 tbsp", garlic: "2 cloves" },
    tags: ["vegan", "vegetarian"], goalTags: ["Increase Protein", "Eat Healthier"], allergens: ["soy"], calories: 470, time: 25, servings: 2,
    steps: ["Cook rice, about 18 minutes.", "Press and cube the tofu, then pan-fry until golden, about 8 minutes.", "Steam the broccoli, about 5 minutes.", "Simmer soy sauce and garlic into a glaze and toss with the tofu."],
  },
  {
    id: "r23", name: "Black Bean Quesadillas", emoji: "🫓", cuisine: "Mexican", ingredients: ["tortillas", "cheddar cheese", "black beans", "bell pepper"],
    mainIngredients: ["tortillas", "black beans", "cheddar cheese"],
    amounts: { tortillas: "4", "cheddar cheese": "1 cup, shredded", "black beans": "1 can (15 oz)", "bell pepper": "1" },
    tags: ["vegetarian"], goalTags: ["Maintain Weight"], allergens: ["dairy", "gluten"], calories: 480, time: 12, servings: 2,
    steps: ["Mash the black beans lightly and slice the bell pepper.", "Fill tortillas with beans, pepper and cheese.", "Toast in a dry pan until crisp and the cheese melts, about 3 minutes per side.", "Cut into wedges and serve."],
  },
  {
    id: "r24", name: "Banana Oat Pancakes", emoji: "🥞", cuisine: "Breakfast", ingredients: ["banana", "eggs", "oats"],
    mainIngredients: ["banana", "oats"],
    amounts: { banana: "1 ripe", eggs: "2", oats: "½ cup" },
    tags: ["vegetarian"], goalTags: ["Reduce Sugar", "Eat Healthier"], allergens: ["eggs"], calories: 330, time: 15, servings: 1,
    steps: ["Blend banana, eggs and oats into a batter.", "Rest 5 minutes to thicken.", "Cook small pancakes in a lightly oiled pan.", "Flip when bubbles form and serve warm."],
  },
  {
    id: "r25", name: "Shrimp Tacos", emoji: "🦐", cuisine: "Mexican", ingredients: ["shrimp", "tortillas", "cabbage", "lime", "avocado"],
    mainIngredients: ["shrimp"],
    amounts: { shrimp: "300 g, peeled", tortillas: "6 small", cabbage: "2 cups, shredded", lime: "1", avocado: "1" },
    tags: ["pescatarian"], goalTags: ["Increase Protein", "Weight Loss"], allergens: ["shellfish", "gluten"], calories: 410, time: 15, servings: 2,
    steps: ["Season shrimp with chili and lime.", "Sear 2 minutes per side.", "Shred cabbage and slice avocado.", "Fill warm tortillas and finish with lime."],
  },
  {
    id: "r26", name: "Red Lentil Dal", emoji: "🥘", cuisine: "Indian", ingredients: ["lentils", "onion", "garlic", "tomato", "rice"],
    mainIngredients: ["lentils"],
    amounts: { lentils: "1 cup red, dried", onion: "1", garlic: "3 cloves", tomato: "2", rice: "1½ cups, uncooked" },
    tags: ["vegan", "vegetarian"], goalTags: ["Eat Healthier", "Reduce Sugar"], allergens: [], calories: 440, time: 30, servings: 3,
    steps: ["Rinse the lentils.", "Sauté onion and garlic with turmeric and cumin.", "Add lentils, tomato and water; simmer until soft, about 20 minutes.", "Serve over rice."],
  },
];

export const RECIPES: Recipe[] = RECIPE_LIST.map((recipe) => {
  const [protein, carbs, fat, fiber, sugar] = NUTRITION[recipe.id];
  return { ...recipe, photo: BUILT_IN_PHOTOS[recipe.id], nutrition: { protein, carbs, fat, fiber, sugar } };
});

export interface ShoppingPick {
  name: string;
  category: Category;
  reason: string;
}

export const GOAL_SHOPPING: Record<Goal, ShoppingPick[]> = {
  "Increase Protein": [
    { name: "Salmon Fillet", category: "Protein", reason: "Lean, high-quality protein source" },
    { name: "Lentils", category: "Protein", reason: "Plant-based protein for variety" },
    { name: "Almonds", category: "Other", reason: "Protein-rich snacking option" },
    { name: "Turkey Slices", category: "Protein", reason: "Quick lean protein for meals" },
  ],
  "Weight Loss": [
    { name: "Mixed Greens", category: "Produce", reason: "Low-calorie, high-volume base" },
    { name: "Blueberries", category: "Produce", reason: "Sweet, fiber-rich, low calorie" },
    { name: "Salmon Fillet", category: "Protein", reason: "Filling protein, keeps you satisfied" },
    { name: "Sparkling Water", category: "Drinks", reason: "Calorie-free alternative to soda" },
  ],
  "Muscle Gain": [
    { name: "Chicken Thighs", category: "Protein", reason: "Calorie-dense protein for recovery" },
    { name: "Quinoa", category: "Grains", reason: "Protein-rich complex carbs" },
    { name: "Peanut Butter", category: "Other", reason: "Healthy fats & extra calories" },
    { name: "Cottage Cheese", category: "Dairy", reason: "Slow-digesting protein" },
  ],
  "Reduce Sugar": [
    { name: "Unsweetened Almond Milk", category: "Dairy", reason: "Cuts added sugar vs. regular milk" },
    { name: "Berries", category: "Produce", reason: "Naturally sweet, low in added sugar" },
    { name: "Plain Greek Yogurt", category: "Dairy", reason: "No added sugar, still creamy" },
    { name: "Sparkling Water", category: "Drinks", reason: "Swaps out sugary drinks" },
  ],
  "Eat Healthier": [
    { name: "Mixed Nuts", category: "Other", reason: "Healthy fats and fiber" },
    { name: "Quinoa", category: "Grains", reason: "Whole-grain variety for your shelf" },
    { name: "Kale", category: "Produce", reason: "Nutrient-dense leafy green" },
    { name: "Salmon Fillet", category: "Protein", reason: "Omega-3s for a balanced diet" },
  ],
  "Maintain Weight": [
    { name: "Whole Wheat Bread", category: "Grains", reason: "Balanced, steady-energy carbs" },
    { name: "Blueberries", category: "Produce", reason: "Antioxidant boost, easy to grab" },
    { name: "Mixed Nuts", category: "Other", reason: "Satisfying snack in moderation" },
    { name: "Plain Greek Yogurt", category: "Dairy", reason: "Balanced protein & calcium" },
  ],
};

export const ALLERGEN_KEYWORDS: Record<Allergy, string[]> = {
  dairy: ["cheese", "milk", "yogurt", "butter", "cream"],
  gluten: ["bread", "wheat", "pasta", "tortilla"],
  eggs: ["egg"],
  nuts: ["almond", "peanut", "walnut", "cashew", "nut"],
  soy: ["soy", "tofu", "edamame"],
  fish: ["salmon", "tuna", "fish"],
  shellfish: ["shrimp", "crab", "lobster"],
};

/** [name, category, quantity, unit, days until expiry] for the optional sample fridge. */
export const SAMPLE_FRIDGE: [string, Category, number, string, number][] = [
  ["Eggs", "Protein", 8, "count", 9],
  ["Spinach", "Produce", 1, "bag", 1],
  ["Greek Yogurt", "Dairy", 2, "cups", 4],
  ["Banana", "Produce", 3, "count", 2],
  ["Oats", "Grains", 1, "box", 45],
  ["Honey", "Condiments", 1, "jar", 180],
  ["Cheddar Cheese", "Dairy", 1, "block", 14],
  ["Butter", "Dairy", 1, "stick", 30],
  ["Milk", "Dairy", 1, "carton", -1],
  ["Garlic", "Produce", 5, "cloves", 20],
  ["Onion", "Produce", 4, "count", 25],
  ["Tomato", "Produce", 3, "count", 3],
  ["Bell Pepper", "Produce", 2, "count", 5],
  ["Broccoli", "Produce", 1, "head", 0],
  ["Lemon", "Produce", 4, "count", 12],
  ["Olive Oil", "Condiments", 1, "bottle", 200],
  ["Black Beans", "Protein", 2, "cans", 365],
  ["Tortillas", "Grains", 6, "count", 6],
  ["Avocado", "Produce", 2, "count", 2],
  ["Chicken Breast", "Protein", 1.5, "lbs", 2],
  ["Rice", "Grains", 1, "bag", 180],
  ["Parmesan", "Dairy", 1, "wedge", 25],
  ["Cucumber", "Produce", 2, "count", 5],
  ["Cottage Cheese", "Dairy", 1, "tub", 3],
  ["Carrot", "Produce", 5, "count", 18],
  ["Strawberries", "Produce", 1, "box", -2],
  ["Beef", "Protein", 1, "lb", 1],
];
