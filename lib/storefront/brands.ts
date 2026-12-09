import { connectDB } from "@/lib/mongodb";
import { unstable_cache } from "next/cache";

async function loadBrands() {
  const db = await connectDB();
  return db.collection("brands")
    .find()
    .sort({ createdAt: -1 })
    .toArray();
}

async function loadBrandBySlug(slug: string) {
  const db = await connectDB();
  return db.collection("brands").findOne({ slug });
}


const getCachedBrands = unstable_cache(
  loadBrands,
  ["store-brands-v1"],
  { revalidate: 300, tags: ["store-brands"] },
);

const getCachedBrandBySlug = unstable_cache(
  async (slug: string) => loadBrandBySlug(slug),
  ["store-brand-by-slug-v1"],
  { revalidate: 300, tags: ["store-brands"] },
);

export function getBrands() {
  return getCachedBrands();
}

export function getBrandBySlug(slug: string) {
  return getCachedBrandBySlug(slug);
}
