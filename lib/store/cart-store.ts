import { persist } from "zustand/middleware";
import { createStore } from "zustand/vanilla";

// Types
export interface CartItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  image?: string;
}

export interface CartState {
  items: CartItem[];
  isOpen: boolean;
}

export interface CartActions {
  addItem: (item: Omit<CartItem, "quantity">, quantity?: number) => void;
  removeItem: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  toggleCart: () => void;
  openCart: () => void;
  closeCart: () => void;
}

export type CartStore = CartState & CartActions;

// Default state
export const defaultInitState: CartState = {
  items: [],
  isOpen: false,
};

// Helper functions to reduce nesting in store actions
const findItemByProductId = (items: CartItem[], productId: string) =>
  items.find((i) => i.productId === productId);

const incrementItemQuantity = (
  items: CartItem[],
  productId: string,
  addQuantity: number,
) =>
  items.map((i) =>
    i.productId === productId
      ? { ...i, quantity: i.quantity + addQuantity }
      : i,
  );

const filterOutItem = (items: CartItem[], productId: string) =>
  items.filter((i) => i.productId !== productId);

const setItemQuantity = (
  items: CartItem[],
  productId: string,
  quantity: number,
) => items.map((i) => (i.productId === productId ? { ...i, quantity } : i));

/**
 * Cart store factory - creates new store instance per provider
 * Uses persist middleware with skipHydration for Next.js SSR compatibility
 * @see https://zustand.docs.pmnd.rs/guides/nextjs#hydration-and-asynchronous-storages
 */
export const createCartStore = (initState: CartState = defaultInitState) => {
  return createStore<CartStore>()(
    persist(
      (set) => ({
        ...initState,

        addItem: (item, quantity = 1) =>
          set((state) => {
            const existing = findItemByProductId(state.items, item.productId);
            if (existing) {
              return {
                items: incrementItemQuantity(
                  state.items,
                  item.productId,
                  quantity,
                ),
              };
            }
            return { items: [...state.items, { ...item, quantity }] };
          }),

        removeItem: (productId) =>
          set((state) => ({
            items: filterOutItem(state.items, productId),
          })),

        updateQuantity: (productId, quantity) =>
          set((state) => {
            if (quantity <= 0) {
              return { items: filterOutItem(state.items, productId) };
            }
            return { items: setItemQuantity(state.items, productId, quantity) };
          }),

        clearCart: () => set({ items: [] }),
        toggleCart: () => set((state) => ({ isOpen: !state.isOpen })),
        openCart: () => set({ isOpen: true }),
        closeCart: () => set({ isOpen: false }),
      }),
      {
        name: "cart-storage",
        // Skip automatic hydration - we'll trigger it manually on the client
        skipHydration: true,
        // Only persist items, not UI state like isOpen
        partialize: (state) => ({ items: state.items }),
      },
    ),
  );
};
