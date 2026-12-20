import type { Category } from "../types";

/** What Homely knows about a common food: where it belongs, how long it usually keeps, and how it's usually counted. */
export interface FoodGuide {
  /** Words that name it, most specific first. "black pepper" is matched before "pepper". */
  names: string[];
  category: Category;
  /** Typical days it keeps once bought, stored the usual way. */
  days: number;
  /** How it's stored, for the explanation: "in the fridge", "in the pantry"… */
  storage: string;
  /** The usual unit, like "dozen" or "bag". */
  unit: string;
  /** Grams per millilitre, to turn cups into grams. Missing means about 1 for liquids and 0.6 for dry food. */
  density?: number;
}

const FRIDGE = "in the fridge";
const PANTRY = "in the pantry";
const COUNTER = "on the counter";
const FREEZER = "in the freezer";

// Typical home storage times (USDA FoodKeeper and common guidance), rounded. Package dates win when there is one.
export const FOOD_GUIDES: FoodGuide[] = [
  // Spices and seasonings come first so "black pepper" isn't taken for a bell pepper.
  { names: ["black pepper", "peppercorn", "ground pepper"], category: "Condiments", days: 730, storage: PANTRY, unit: "jar", density: 0.45 },
  { names: ["cinnamon", "paprika", "cumin", "turmeric", "oregano", "chili powder", "garlic powder", "onion powder", "nutmeg", "spice", "seasoning", "dried basil", "dried thyme", "bay lea"], category: "Condiments", days: 730, storage: PANTRY, unit: "jar", density: 0.5 },
  { names: ["salt"], category: "Condiments", days: 1825, storage: PANTRY, unit: "container", density: 1.2 },
  { names: ["vanilla"], category: "Condiments", days: 1095, storage: PANTRY, unit: "bottle" },
  { names: ["baking soda", "baking powder", "yeast"], category: "Condiments", days: 365, storage: PANTRY, unit: "container", density: 0.9 },
  { names: ["sugar"], category: "Condiments", days: 730, storage: PANTRY, unit: "bag", density: 0.85 },
  { names: ["honey", "maple syrup"], category: "Condiments", days: 730, storage: PANTRY, unit: "bottle", density: 1.42 },
  { names: ["olive oil", "vegetable oil", "canola oil", "sesame oil", "coconut oil", "oil"], category: "Condiments", days: 365, storage: PANTRY, unit: "bottle", density: 0.92 },
  { names: ["vinegar"], category: "Condiments", days: 730, storage: PANTRY, unit: "bottle" },
  { names: ["soy sauce", "fish sauce", "hot sauce", "sriracha", "worcestershire"], category: "Condiments", days: 365, storage: FRIDGE, unit: "bottle" },
  { names: ["pasta sauce", "marinara", "tomato sauce", "salsa", "pesto"], category: "Condiments", days: 365, storage: "unopened, in the pantry", unit: "jar" },
  { names: ["ketchup", "mustard", "mayonnaise", "mayo", "bbq sauce", "barbecue sauce", "dressing"], category: "Condiments", days: 180, storage: FRIDGE, unit: "bottle" },
  { names: ["peanut butter", "almond butter", "jam", "jelly", "nutella"], category: "Condiments", days: 180, storage: PANTRY, unit: "jar", density: 1.05 },
  { names: ["coconut milk"], category: "Condiments", days: 365, storage: "canned, in the pantry", unit: "can" },
  { names: ["broth", "stock"], category: "Condiments", days: 365, storage: "unopened, in the pantry", unit: "carton" },

  // Grains and baking
  { names: ["flour"], category: "Grains", days: 180, storage: PANTRY, unit: "bag", density: 0.53 },
  { names: ["rice"], category: "Grains", days: 730, storage: PANTRY, unit: "bag", density: 0.78 },
  { names: ["pasta", "spaghetti", "penne", "macaroni", "noodle", "ramen"], category: "Grains", days: 730, storage: PANTRY, unit: "box", density: 0.4 },
  { names: ["oats", "oatmeal", "granola", "cereal"], category: "Grains", days: 365, storage: PANTRY, unit: "box", density: 0.38 },
  { names: ["quinoa", "couscous", "barley"], category: "Grains", days: 730, storage: PANTRY, unit: "bag", density: 0.72 },
  { names: ["bagel"], category: "Grains", days: 5, storage: COUNTER, unit: "count" },
  { names: ["bread", "loaf", "baguette", "bun", "roll"], category: "Grains", days: 7, storage: COUNTER, unit: "loaf" },
  { names: ["tortilla", "pita", "naan", "wrap"], category: "Grains", days: 14, storage: PANTRY, unit: "pack" },
  { names: ["cracker", "chip", "pretzel"], category: "Grains", days: 90, storage: PANTRY, unit: "bag" },

  // Protein
  { names: ["egg"], category: "Protein", days: 28, storage: FRIDGE, unit: "dozen" },
  { names: ["ground beef", "ground turkey", "ground chicken", "ground pork", "mince"], category: "Protein", days: 2, storage: FRIDGE, unit: "lb" },
  { names: ["chicken", "turkey breast", "pork", "steak", "beef", "lamb"], category: "Protein", days: 2, storage: FRIDGE, unit: "lb" },
  { names: ["bacon", "sausage", "ham", "deli", "turkey slices", "salami"], category: "Protein", days: 7, storage: FRIDGE, unit: "pack" },
  { names: ["salmon", "tuna steak", "cod", "tilapia", "fish", "shrimp", "prawn"], category: "Protein", days: 2, storage: FRIDGE, unit: "lb" },
  { names: ["canned tuna", "tuna can"], category: "Protein", days: 1095, storage: PANTRY, unit: "can" },
  { names: ["tofu", "tempeh"], category: "Protein", days: 7, storage: FRIDGE, unit: "block" },
  { names: ["black bean", "kidney bean", "chickpea", "lentil", "bean"], category: "Protein", days: 730, storage: "canned or dried, in the pantry", unit: "can", density: 0.75 },
  { names: ["almond", "walnut", "cashew", "peanut", "pecan", "nuts", "seed"], category: "Protein", days: 180, storage: PANTRY, unit: "bag", density: 0.6 },

  // Dairy
  { names: ["almond milk", "oat milk", "soy milk"], category: "Dairy", days: 7, storage: "opened, in the fridge", unit: "carton" },
  { names: ["milk"], category: "Dairy", days: 7, storage: FRIDGE, unit: "carton", density: 1.03 },
  { names: ["greek yogurt", "yogurt", "yoghurt"], category: "Dairy", days: 14, storage: FRIDGE, unit: "cup", density: 1.03 },
  { names: ["parmesan", "cheddar", "hard cheese", "swiss"], category: "Dairy", days: 30, storage: FRIDGE, unit: "block", density: 0.42 },
  { names: ["mozzarella", "feta", "cream cheese", "ricotta", "cottage cheese", "goat cheese"], category: "Dairy", days: 10, storage: FRIDGE, unit: "pack", density: 0.45 },
  { names: ["cheese"], category: "Dairy", days: 21, storage: FRIDGE, unit: "pack", density: 0.45 },
  { names: ["butter"], category: "Dairy", days: 60, storage: FRIDGE, unit: "stick", density: 0.96 },
  { names: ["sour cream", "heavy cream", "whipping cream", "half and half", "cream"], category: "Dairy", days: 14, storage: FRIDGE, unit: "carton" },

  // Produce
  { names: ["banana"], category: "Produce", days: 5, storage: COUNTER, unit: "count" },
  { names: ["apple"], category: "Produce", days: 30, storage: FRIDGE, unit: "count" },
  { names: ["orange", "lemon", "lime", "grapefruit", "clementine"], category: "Produce", days: 21, storage: FRIDGE, unit: "count" },
  { names: ["strawberr", "raspberr", "blackberr", "blueberr", "berries", "berry"], category: "Produce", days: 5, storage: FRIDGE, unit: "pack" },
  { names: ["grape"], category: "Produce", days: 10, storage: FRIDGE, unit: "bag" },
  { names: ["avocado"], category: "Produce", days: 4, storage: COUNTER, unit: "count" },
  { names: ["tomato"], category: "Produce", days: 7, storage: COUNTER, unit: "count" },
  { names: ["bell pepper", "pepper"], category: "Produce", days: 10, storage: FRIDGE, unit: "count" },
  { names: ["spinach", "lettuce", "arugula", "kale", "salad mix", "greens"], category: "Produce", days: 5, storage: FRIDGE, unit: "bag" },
  { names: ["broccoli", "cauliflower", "zucchini", "cucumber", "green bean", "asparagus", "eggplant"], category: "Produce", days: 7, storage: FRIDGE, unit: "count" },
  { names: ["carrot", "celery", "cabbage"], category: "Produce", days: 21, storage: FRIDGE, unit: "bag" },
  { names: ["mushroom"], category: "Produce", days: 7, storage: FRIDGE, unit: "pack" },
  { names: ["potato", "sweet potato", "onion", "garlic", "squash"], category: "Produce", days: 30, storage: "in a cool, dark place", unit: "count" },
  { names: ["ginger"], category: "Produce", days: 21, storage: FRIDGE, unit: "count" },
  { names: ["cilantro", "parsley", "basil", "mint", "dill", "herb"], category: "Produce", days: 7, storage: FRIDGE, unit: "bunch" },
  { names: ["mango", "pineapple", "peach", "pear", "plum", "kiwi", "melon", "watermelon"], category: "Produce", days: 5, storage: COUNTER, unit: "count" },

  // Frozen
  { names: ["frozen", "ice cream", "peas"], category: "Frozen", days: 240, storage: FREEZER, unit: "bag" },

  // Drinks
  { names: ["orange juice", "apple juice", "juice"], category: "Drinks", days: 10, storage: "opened, in the fridge", unit: "bottle" },
  { names: ["coffee", "tea"], category: "Drinks", days: 180, storage: PANTRY, unit: "bag", density: 0.35 },
  { names: ["soda", "sparkling water", "kombucha", "beer", "wine"], category: "Drinks", days: 180, storage: PANTRY, unit: "bottle" },
];
