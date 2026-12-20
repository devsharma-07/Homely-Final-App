// Which line icon (from Lucide) stands for a food or a dish, so Homely shows clean icons instead of emojis.
import {
  Amphora,
  Apple,
  Banana,
  Bean,
  Beef,
  Beer,
  CakeSlice,
  Candy,
  Carrot,
  Cherry,
  Citrus,
  Coffee,
  Cookie,
  CookingPot,
  Croissant,
  CupSoda,
  Drumstick,
  Egg,
  EggFried,
  Fish,
  Grape,
  Ham,
  Hamburger,
  LeafyGreen,
  Milk,
  Nut,
  Pizza,
  Salad,
  Sandwich,
  Shell,
  ShoppingBasket,
  Shrimp,
  Snowflake,
  Soup,
  UtensilsCrossed,
  Wheat,
  Wine,
  type LucideIcon,
} from "lucide-react";
import type { Recipe } from "./data/catalog";
import type { Category } from "./types";

/** The tint behind an icon, by food group: greens for plants, warm tones for meat and grains, cool for cold things. */
export type FoodTone = "green" | "amber" | "rust" | "cool";

export interface FoodIconChoice {
  icon: LucideIcon;
  tone: FoodTone;
}

interface Rule extends FoodIconChoice {
  /** Word beginnings to look for: "egg" matches "eggs", "tomato" matches "tomatoes". */
  words: string[];
}

const rule = (icon: LucideIcon, tone: FoodTone, words: string[]): Rule => ({ icon, tone, words });

// Kinds of dish, checked against a recipe's name before its ingredients ("Avocado Toast with Egg" is toast).
const DISH_RULES: Rule[] = [
  rule(Pizza, "amber", ["pizza", "flatbread"]),
  rule(Hamburger, "rust", ["burger"]),
  rule(Croissant, "amber", ["pancake", "waffle", "french toast", "crepe", "croissant", "muffin", "pastry", "scone"]),
  rule(Sandwich, "amber", ["sandwich", "toast", "wrap", "burrito", "quesadilla", "taco", "panini", "sub ", "bolani", "pita"]),
  rule(EggFried, "amber", ["omelet", "frittata", "shakshuka", "fried egg", "scrambled", "eggs benedict"]),
  rule(Soup, "rust", ["soup", "stew", "chili", "curry", "dal", "dhal", "broth", "chowder", "ramen", "pho", "gumbo", "tagine", "bisque", "goulash", "korma", "masala"]),
  rule(Salad, "green", ["salad", "slaw"]),
  rule(CookingPot, "amber", ["pasta", "spaghetti", "noodle", "alfredo", "lasagn", "linguine", "penne", "risotto", "paella", "biryani", "fried rice", "stir fry", "pilaf", "casserole", "mac and cheese"]),
  rule(CakeSlice, "amber", ["cake", "pie", "tart", "pudding", "dessert", "brownie"]),
];

// Foods, most specific first: what a dish is mostly made of wins over its seasonings ("Garlic Butter Salmon" is fish).
const FOOD_RULES: Rule[] = [
  // Named after a food but not that food: "vegetable oil" isn't a vegetable, "chicken stock" isn't chicken.
  rule(Amphora, "amber", ["vegetable oil", "olive oil", "vegetable stock", "chicken stock", "beef stock", "fish sauce", "oyster sauce", "peanut oil", "coconut oil"]),
  rule(Shrimp, "rust", ["shrimp", "prawn"]),
  rule(Shell, "rust", ["crab", "mussel", "clam", "oyster", "scallop", "lobster", "squid", "calamari"]),
  rule(Fish, "cool", ["salmon", "fish", "tuna", "cod", "seafood", "mackerel", "trout", "haddock", "sardine", "anchov", "tilapia", "halibut", "sushi"]),
  rule(Drumstick, "rust", ["chicken", "turkey", "duck", "wing", "poultry"]),
  rule(Ham, "rust", ["ham", "bacon", "pork", "sausage", "prosciutto", "salami", "pepperoni", "chorizo"]),
  rule(Beef, "rust", ["beef", "steak", "lamb", "goat", "mince", "meatball", "veal", "brisket"]),
  rule(Egg, "amber", ["egg"]),
  rule(Nut, "amber", ["peanut", "almond", "walnut", "cashew", "pecan", "pistachio", "hazelnut", "nut"]),
  rule(Bean, "green", ["bean", "lentil", "chickpea", "pea", "tofu", "tempeh", "edamame", "hummus"]),
  rule(Banana, "amber", ["banana", "plantain"]),
  rule(Apple, "green", ["apple", "pear"]),
  rule(Cherry, "rust", ["cherry", "berry", "berries", "strawberr", "raspberr", "blueberr", "cranberr", "pomegranate"]),
  rule(Grape, "green", ["grape", "raisin"]),
  rule(Citrus, "amber", ["lemon", "lime", "orange", "citrus", "grapefruit", "clementine", "mandarin"]),
  // Before vegetables, so "cornmeal" isn't read as corn.
  rule(Wheat, "amber", ["cornmeal", "corn flour", "cornflour", "cornstarch", "polenta", "grits", "masa", "semolina"]),
  rule(Carrot, "amber", ["carrot", "potato", "sweet potato", "onion", "garlic", "beet", "parsnip", "radish", "ginger", "turnip", "yam"]),
  rule(LeafyGreen, "green", ["lettuce", "spinach", "kale", "cabbage", "broccoli", "green", "herb", "basil", "cilantro", "parsley", "mint", "arugula", "chard", "celery", "leek", "cucumber", "zucchini", "courgette", "pepper", "tomato", "avocado", "mushroom", "cauliflower", "asparagus", "eggplant", "aubergine", "corn", "squash", "pumpkin", "veg"]),
  rule(Milk, "cool", ["milk", "cheese", "cheddar", "mozzarella", "parmesan", "feta", "yogurt", "yoghurt", "butter", "cream", "paneer", "ricotta", "brie", "kefir"]),
  rule(Snowflake, "cool", ["frozen", "ice cream", "ice"]),
  rule(Croissant, "amber", ["bread", "bagel", "tortilla", "bun", "roll", "croissant", "naan", "pita", "baguette"]),
  rule(Wheat, "amber", ["rice", "oat", "flour", "grain", "quinoa", "pasta", "noodle", "cereal", "granola", "couscous", "barley", "porridge", "spaghetti"]),
  rule(Coffee, "amber", ["coffee", "tea", "espresso", "latte"]),
  rule(Wine, "rust", ["wine"]),
  rule(Beer, "amber", ["beer", "ale", "cider"]),
  rule(CupSoda, "cool", ["juice", "soda", "water", "drink", "lemonade", "kombucha", "smoothie"]),
  rule(Cookie, "amber", ["cookie", "biscuit", "cracker", "chocolate"]),
  rule(Candy, "rust", ["candy", "sweet", "gummy"]),
  rule(Amphora, "amber", ["oil", "vinegar", "sauce", "ketchup", "mustard", "mayo", "honey", "jam", "salsa", "dressing", "spice", "salt", "syrup", "pesto", "stock", "paste", "seasoning", "powder"]),
];

const CATEGORY_ICONS: Record<Category, FoodIconChoice> = {
  Produce: { icon: LeafyGreen, tone: "green" },
  Dairy: { icon: Milk, tone: "cool" },
  Protein: { icon: Drumstick, tone: "rust" },
  Grains: { icon: Wheat, tone: "amber" },
  Condiments: { icon: Amphora, tone: "amber" },
  Frozen: { icon: Snowflake, tone: "cool" },
  Drinks: { icon: CupSoda, tone: "cool" },
  Other: { icon: ShoppingBasket, tone: "green" },
};

const ANY_DISH: FoodIconChoice = { icon: UtensilsCrossed, tone: "green" };

// Seasonings and drinks say little about a dish ("salt" and "water" don't make Grits a jar or a cup).
const NOT_A_DISH_ICON = new Set<LucideIcon>([Amphora, CupSoda, Coffee, Wine, Beer]);

function dishFood(text: string): FoodIconChoice | undefined {
  const found = firstMatch(FOOD_RULES, text);
  return found && !NOT_A_DISH_ICON.has(found.icon) ? found : undefined;
}

const choice = ({ icon, tone }: Rule): FoodIconChoice => ({ icon, tone });

function matches(text: string, words: string[]): boolean {
  const lower = ` ${text.toLowerCase().replace(/[^a-z]+/g, " ")} `;
  return words.some((word) => lower.includes(` ${word}`));
}

function firstMatch(rules: Rule[], text: string): FoodIconChoice | undefined {
  const found = rules.find((candidate) => matches(text, candidate.words));
  return found && choice(found);
}

/** The icon for a category heading, like Produce or Dairy. */
export function categoryIcon(category: Category): FoodIconChoice {
  return CATEGORY_ICONS[category];
}

/** The icon for something in the fridge or on the grocery list: by its name when Homely knows it, otherwise its category. */
export function ingredientIcon(name: string, category?: Category): FoodIconChoice {
  return firstMatch(FOOD_RULES, name) ?? (category ? CATEGORY_ICONS[category] : ANY_DISH);
}

/**
 * The icon for a recipe: the kind of dish its name says, then a food in its name, then its main ingredients
 * and the rest in order (skipping seasonings and drinks), then a fork and knife.
 */
export function dishIcon(recipe: Pick<Recipe, "name" | "ingredients" | "mainIngredients">): FoodIconChoice {
  const ingredients = [...(recipe.mainIngredients ?? []), ...recipe.ingredients];
  return (
    firstMatch(DISH_RULES, recipe.name) ??
    dishFood(recipe.name) ??
    ingredients.map(dishFood).find(Boolean) ??
    ANY_DISH
  );
}
