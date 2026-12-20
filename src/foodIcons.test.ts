import { Banana, Beef, CookingPot, Croissant, CupSoda, Drumstick, Egg, EggFried, Fish, LeafyGreen, Milk, Nut, Sandwich, ShoppingBasket, Soup, UtensilsCrossed, Wheat } from "lucide-react";
import { describe, expect, it } from "vitest";
import { RECIPES } from "./data/catalog";
import { dishIcon, ingredientIcon } from "./foodIcons";

const recipe = (name: string, ingredients: string[] = []) => ({ name, ingredients });

describe("food icons", () => {
  it("knows foods by name, however they're written", () => {
    expect(ingredientIcon("Chicken breast", "Protein").icon).toBe(Drumstick);
    expect(ingredientIcon("Large Brown Eggs", "Dairy").icon).toBe(Egg);
    expect(ingredientIcon("bananas", "Produce").icon).toBe(Banana);
    expect(ingredientIcon("Baby spinach", "Produce").icon).toBe(LeafyGreen);
    expect(ingredientIcon("Shredded mozzarella", "Dairy").icon).toBe(Milk);
    expect(ingredientIcon("Peanut butter", "Condiments").icon).toBe(Nut);
    expect(ingredientIcon("Sourdough bread", "Grains").icon).toBe(Croissant);
  });

  it("falls back to the category for foods it doesn't know", () => {
    expect(ingredientIcon("Mystery snack", "Drinks").icon).toBe(CupSoda);
    expect(ingredientIcon("Paper towels", "Other").icon).toBe(ShoppingBasket);
  });

  it("shows the kind of dish first, then what it's made of", () => {
    expect(dishIcon(recipe("Avocado Toast with Egg", ["bread", "eggs"])).icon).toBe(Sandwich);
    expect(dishIcon(recipe("Veggie Omelette", ["eggs"])).icon).toBe(EggFried);
    expect(dishIcon(recipe("Pesto Pasta", ["pasta"])).icon).toBe(CookingPot);
    expect(dishIcon(recipe("Red Lentil Dal", ["lentils"])).icon).toBe(Soup);
    expect(dishIcon(recipe("Garlic Butter Salmon", ["salmon", "garlic"])).icon).toBe(Fish);
    expect(dishIcon(recipe("Beef & Broccoli", ["beef", "broccoli"])).icon).toBe(Beef);
    expect(dishIcon(recipe("Grandma's Special", ["chicken thighs", "rice"])).icon).toBe(Drumstick);
    expect(dishIcon(recipe("Something New", ["za'atar"])).icon).toBe(UtensilsCrossed);
    // Salt and water say nothing about the dish; the cornmeal does.
    expect(dishIcon(recipe("Arepa", ["salt", "water", "vegetable oil", "white cornmeal"])).icon).toBe(Wheat);
  });

  it("gives every built-in recipe a specific icon, not the plain fork and knife", () => {
    const plain = RECIPES.filter((entry) => dishIcon(entry).icon === UtensilsCrossed).map((entry) => entry.name);
    expect(plain).toEqual([]);
  });
});
