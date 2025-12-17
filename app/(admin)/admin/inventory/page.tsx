"use client";

import {
  createDocument,
  createDocumentHandle,
  useApplyDocumentActions,
  useDocuments,
} from "@sanity/sdk-react";
import { Loader2, Package, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { Suspense, useState, useTransition } from "react";
import {
  AdminSearch,
  ProductRow,
  ProductRowSkeleton,
  ProductTableHeader,
  useProductSearchFilter,
} from "@/components/admin";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody } from "@/components/ui/table";

interface ProductListContentProps {
  filter?: string;
  onCreateProduct: () => void;
  isCreating: boolean;
}

function ProductListContent({
  filter,
  onCreateProduct,
  isCreating,
}: Readonly<ProductListContentProps>) {
  const {
    data: products,
    hasMore,
    loadMore,
    isPending,
  } = useDocuments({
    documentType: "product",
    filter,
    orderings: [
      { field: "stock", direction: "asc" },
      { field: "name", direction: "asc" },
    ],
    batchSize: 20,
  });

  const hasFilter = Boolean(filter);
  const hasProducts = products?.length > 0;

  if (!hasProducts) {
    return (
      <EmptyState
        icon={Package}
        title={hasFilter ? "No products found" : "No products yet"}
        description={
          hasFilter
            ? "Try adjusting your search terms."
            : "Get started by adding your first product."
        }
        action={
          hasFilter
            ? undefined
            : {
              label: "Add Product",
              onClick: onCreateProduct,
              disabled: isCreating,
              icon: isCreating ? Loader2 : Plus,
            }
        }
      />
    );
  }

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <Table>
          <ProductTableHeader />
          <TableBody>
            {products.map((handle) => (
              <ProductRow key={handle.documentId} {...handle} />
            ))}
          </TableBody>
        </Table>
      </div>

      {hasMore && (
        <div className="mt-4 flex justify-center">
          <Button
            variant="outline"
            onClick={() => loadMore()}
            disabled={isPending}
          >
            {isPending ? "Loading..." : "Load More"}
          </Button>
        </div>
      )}
    </>
  );
}

function ProductListSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <Table>
        <ProductTableHeader />
        <TableBody>
          {[1, 2, 3, 4, 5].map((i) => (
            <ProductRowSkeleton key={i} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function InventoryContent() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [isPending, startTransition] = useTransition();
  const { filter, isSearching } = useProductSearchFilter(searchQuery);
  const apply = useApplyDocumentActions();

  const handleCreateProduct = () => {
    startTransition(async () => {
      try {
        const newDocHandle = createDocumentHandle({
          documentId: crypto.randomUUID(),
          documentType: "product",
        });
        await apply(createDocument(newDocHandle));
        router.push(`/admin/inventory/${newDocHandle.documentId}`);
      } catch (error) {
        console.error("Failed to create product:", error);
        // Error is handled by the transition state - button will re-enable
        // In a production app, you might want to show a toast notification here
      }
    });
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100 sm:text-3xl">
            Inventory
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400 sm:text-base">
            Manage your product stock and pricing
          </p>
        </div>
        <Button
          onClick={handleCreateProduct}
          disabled={isPending}
          className="w-full sm:w-auto"
        >
          {isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Plus className="mr-2 h-4 w-4" />
          )}
          New Product
        </Button>
      </div>

      {/* Search */}
      <AdminSearch
        placeholder="Search products..."
        value={searchQuery}
        onChange={setSearchQuery}
        className="w-full sm:max-w-sm"
      />

      {/* Product List */}
      {isSearching ? (
        <ProductListSkeleton />
      ) : (
        <Suspense fallback={<ProductListSkeleton />}>
          <ProductListContent
            filter={filter}
            onCreateProduct={handleCreateProduct}
            isCreating={isPending}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function InventoryPage() {
  return <InventoryContent />;
}
