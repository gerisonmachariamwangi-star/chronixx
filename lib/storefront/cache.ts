import { revalidateTag } from "next/cache";

export const STOREFRONT_TAGS = {
  settings: "store-settings",
  categories: "store-categories",
  brands: "store-brands",
  products: "store-products",
} as const;

export function invalidateStorefrontCache(...tags: string[]) {
  for (const tag of new Set(tags)) {
    revalidateTag(tag, "max");
  }
}
