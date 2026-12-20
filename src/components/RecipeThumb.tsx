import type { Recipe } from "../data/catalog";
import { dishIcon } from "../foodIcons";
import { photoSrc, type PhotoSize } from "../recipePhotos";
import { FoodIcon } from "./FoodIcon";

const ICON_SIZES: Record<PhotoSize, number> = { thumb: 18, card: 30, hero: 30 };

/** The recipe's real photo, or a tinted tile with an icon for the kind of dish while it has none. */
export function RecipeThumb({ recipe, size = "thumb", className = "recipe-emoji" }: { recipe: Recipe; size?: PhotoSize; className?: string }) {
  const src = photoSrc(recipe, size);
  if (src) return <img className={`${className} recipe-photo`} src={src} alt="" loading="lazy" decoding="async" />;
  return <FoodIcon choice={dishIcon(recipe)} size={ICON_SIZES[size]} className={`${className} recipe-photo-empty`} />;
}
