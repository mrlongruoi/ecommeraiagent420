import { Suspense } from "react";
import { CategoryTiles } from "@/components/app/CategoryTiles";
import { FeaturedCarousel } from "@/components/app/FeaturedCarousel";
import { FeaturedCarouselSkeleton } from "@/components/app/FeaturedCarouselSkeleton";
import { ProductSection } from "@/components/app/ProductSection";
import { ALL_CATEGORIES_QUERY } from "@/lib/sanity/queries/categories";
import {
  FEATURED_PRODUCTS_QUERY,
  FILTER_PRODUCTS_BY_NAME_QUERY,
  FILTER_PRODUCTS_BY_PRICE_ASC_QUERY,
  FILTER_PRODUCTS_BY_PRICE_DESC_QUERY,
  FILTER_PRODUCTS_BY_RELEVANCE_QUERY,
} from "@/lib/sanity/queries/products";
import { sanityFetch } from "@/sanity/lib/live";

interface PageProps {
  searchParams: Promise<{
    q?: string;
    category?: string;
    color?: string;
    material?: string;
    minPrice?: string;
    maxPrice?: string;
    sort?: string;
    inStock?: string;
  }>;
}

export default async function HomePage({ searchParams }: Readonly<PageProps>) {
  const params = await searchParams;

  const searchQuery = params.q ?? "";
  const categorySlug = params.category ?? "";
  const color = params.color ?? "";
  const material = params.material ?? "";
  const minPrice = Number(params.minPrice) || 0;
  const maxPrice = Number(params.maxPrice) || 0;
  const sort = params.sort ?? "name";
  const inStock = params.inStock === "true";

  // Select query based on sort parameter
  const getQuery = () => {
    // If searching and sort is relevance, use relevance query
    if (searchQuery && sort === "relevance") {
      return FILTER_PRODUCTS_BY_RELEVANCE_QUERY;
    }

    switch (sort) {
      case "price_asc":
        return FILTER_PRODUCTS_BY_PRICE_ASC_QUERY;
      case "price_desc":
        return FILTER_PRODUCTS_BY_PRICE_DESC_QUERY;
      case "relevance":
        return FILTER_PRODUCTS_BY_RELEVANCE_QUERY;
      default:
        return FILTER_PRODUCTS_BY_NAME_QUERY;
    }
  };

  // Fetch all data in parallel with error handling
  try {
    const [productsResult, categoriesResult, featuredProductsResult] =
      await Promise.allSettled([
        sanityFetch({
          query: getQuery(),
          params: {
            searchQuery,
            categorySlug,
            color,
            material,
            minPrice,
            maxPrice,
            inStock,
          },
        }),
        sanityFetch({
          query: ALL_CATEGORIES_QUERY,
        }),
        sanityFetch({
          query: FEATURED_PRODUCTS_QUERY,
        }),
      ]);

    // Extract data with fallbacks
    const products =
      productsResult.status === "fulfilled"
        ? (productsResult.value.data ?? [])
        : [];
    const categories =
      categoriesResult.status === "fulfilled"
        ? (categoriesResult.value.data ?? [])
        : [];
    const featuredProducts =
      featuredProductsResult.status === "fulfilled"
        ? (featuredProductsResult.value.data ?? [])
        : [];

    // Log errors if any
    if (productsResult.status === "rejected") {
      console.error("Failed to fetch products:", productsResult.reason);
    }
    if (categoriesResult.status === "rejected") {
      console.error("Failed to fetch categories:", categoriesResult.reason);
    }
    if (featuredProductsResult.status === "rejected") {
      console.error(
        "Failed to fetch featured products:",
        featuredProductsResult.reason,
      );
    }

    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-900">
        {/* Featured Products Carousel */}
        {featuredProducts.length > 0 && (
          <Suspense fallback={<FeaturedCarouselSkeleton />}>
            <FeaturedCarousel products={featuredProducts} />
          </Suspense>
        )}

        {/* Page Banner */}
        <div className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
          <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:px-8">
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              Shop {categorySlug || "All Products"}
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Premium furniture for your home
            </p>
          </div>

          {/* Category Tiles - Full width */}
          {categories.length > 0 && (
            <div className="mt-6">
              <CategoryTiles
                categories={categories}
                activeCategory={categorySlug || undefined}
              />
            </div>
          )}
        </div>

        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <ProductSection
            categories={categories}
            products={products}
            searchQuery={searchQuery}
          />
        </div>
      </div>
    );
  } catch (error) {
    console.error("Failed to load page data:", error);
    // Return a basic error state - in production you might want a more sophisticated error page
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-900">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
              Something went wrong
            </h1>
            <p className="mt-2 text-zinc-500 dark:text-zinc-400">
              Please try refreshing the page.
            </p>
          </div>
        </div>
      </div>
    );
  }
}
