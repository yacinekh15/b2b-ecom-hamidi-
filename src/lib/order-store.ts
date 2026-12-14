"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useViewer } from "@/components/viewer-provider";

/*
 * Two small persistent stores, kept per user in localStorage:
 *  - draft: the quick-order list being filled in (quantity + chosen format
 *    per product). Survives a page refresh.
 *  - cart:  "Ma commande", lines by sales format, sent with place_order().
 *    While a pending order is being edited ("Modifier"), the cart holds that
 *    order's lines and `editing` names it; the client's own cart is set
 *    aside in `stash` and comes back when the edit is saved or abandoned.
 * Prices kept here are for display only: the database prices the order.
 */

export type DraftItem = { packagingId: number; qty: number; price: number | null };
export type DraftState = { items: Record<string, DraftItem>; formats: Record<string, number> };
export type CartLine = { productId: number; qty: number };
export type EditingOrder = {
  orderId: number;
  number: string;
  note: string;
  address: string;
  date: string;
};
export type CartState = {
  lines: Record<string, CartLine>;
  editing?: EditingOrder | null;
  stash?: Record<string, CartLine> | null;
};

type Listener = () => void;

function createStore<T>(key: string, initial: T) {
  let state: T = initial;
  let loaded = false;
  const listeners = new Set<Listener>();

  const load = () => {
    if (loaded || typeof window === "undefined") return;
    loaded = true;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) state = { ...initial, ...JSON.parse(raw) };
    } catch {
      /* corrupted or unavailable storage: start empty */
    }
  };

  const emit = () => listeners.forEach((l) => l());

  return {
    get(): T {
      load();
      return state;
    },
    set(next: T | ((s: T) => T)) {
      load();
      state = typeof next === "function" ? (next as (s: T) => T)(state) : next;
      try {
        window.localStorage.setItem(key, JSON.stringify(state));
      } catch {
        /* storage full or blocked: keep in memory */
      }
      emit();
    },
    subscribe(l: Listener) {
      listeners.add(l);
      const onStorage = (e: StorageEvent) => {
        if (e.key !== key) return;
        loaded = false;
        state = initial;
        load();
        emit();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(l);
        window.removeEventListener("storage", onStorage);
      };
    },
    initial,
  };
}

const stores = new Map<string, ReturnType<typeof createStore<unknown>>>();
function storeFor<T>(key: string, initial: T) {
  if (!stores.has(key)) stores.set(key, createStore<unknown>(key, initial) as ReturnType<typeof createStore<unknown>>);
  return stores.get(key)! as unknown as ReturnType<typeof createStore<T>>;
}

const EMPTY_DRAFT: DraftState = { items: {}, formats: {} };
const EMPTY_CART: CartState = { lines: {} };

function useStore<T>(key: string | null, initial: T) {
  const store = key ? storeFor<T>(key, initial) : null;
  const state = useSyncExternalStore(
    useCallback((l: Listener) => (store ? store.subscribe(l) : () => {}), [store]),
    () => (store ? store.get() : initial),
    () => initial,
  );
  return [state, store] as const;
}

/** Key prefix; `scope` separates e.g. the staff phone-order list. */
function keyOf(userId: string | undefined, kind: string, scope = "") {
  return userId ? `b2b:${kind}${scope ? ":" + scope : ""}:${userId}` : null;
}

export function useDraft(scope = "") {
  const viewer = useViewer();
  const [state, store] = useStore<DraftState>(keyOf(viewer?.id, "draft", scope), EMPTY_DRAFT);

  const setQty = useCallback(
    (productId: number, packagingId: number, qty: number, price: number | null) =>
      store?.set((s) => {
        const items = { ...s.items };
        const n = Math.max(0, Math.min(9999, Math.trunc(qty) || 0));
        if (n === 0) delete items[productId];
        else items[productId] = { packagingId, qty: n, price };
        return { ...s, items, formats: { ...s.formats, [productId]: packagingId } };
      }),
    [store],
  );

  /** Changing the format keeps the quantity, now for the new format. */
  const setFormat = useCallback(
    (productId: number, packagingId: number, price: number | null) =>
      store?.set((s) => {
        const items = { ...s.items };
        if (items[productId]) items[productId] = { ...items[productId], packagingId, price };
        return { items, formats: { ...s.formats, [productId]: packagingId } };
      }),
    [store],
  );

  const clear = useCallback(() => store?.set((s) => ({ ...s, items: {} })), [store]);
  const replace = useCallback((next: DraftState) => store?.set(next), [store]);

  return { draft: state, setQty, setFormat, clear, replace, ready: !!store };
}

export function useCart() {
  const viewer = useViewer();
  const [state, store] = useStore<CartState>(keyOf(viewer?.id, "cart"), EMPTY_CART);

  /** Adds quantities to the cart (same format = quantities add up). */
  const add = useCallback(
    (items: { packagingId: number; productId: number; qty: number }[]) =>
      store?.set((s) => {
        const lines = { ...s.lines };
        for (const it of items) {
          if (it.qty <= 0) continue;
          const prev = lines[it.packagingId]?.qty ?? 0;
          lines[it.packagingId] = { productId: it.productId, qty: Math.min(9999, prev + it.qty) };
        }
        return { ...s, lines };
      }),
    [store],
  );

  const setQty = useCallback(
    (packagingId: number, qty: number) =>
      store?.set((s) => {
        const lines = { ...s.lines };
        const n = Math.max(0, Math.min(9999, Math.trunc(qty) || 0));
        if (n === 0) delete lines[packagingId];
        else if (lines[packagingId]) lines[packagingId] = { ...lines[packagingId], qty: n };
        return { ...s, lines };
      }),
    [store],
  );

  const remove = useCallback((packagingId: number) => setQty(packagingId, 0), [setQty]);
  /** Empties the cart; at the end of an edit, brings back the set-aside cart. */
  const clear = useCallback(() => store?.set((s) => (s.editing ? { lines: s.stash ?? {} } : { lines: {} })), [store]);

  /** "Modifier": load a pending order's lines (the current cart is set aside). */
  const startEdit = useCallback(
    (order: EditingOrder, lines: { packagingId: number; productId: number; qty: number }[]) =>
      store?.set((s) => ({
        editing: order,
        stash: s.editing ? (s.stash ?? {}) : s.lines,
        lines: Object.fromEntries(lines.map((l) => [l.packagingId, { productId: l.productId, qty: l.qty }])),
      })),
    [store],
  );

  /** Leaves edit mode without saving. */
  const cancelEdit = useCallback(() => store?.set((s) => (s.editing ? { lines: s.stash ?? {} } : s)), [store]);

  return {
    cart: state,
    count: Object.keys(state.lines).length,
    add,
    setQty,
    remove,
    clear,
    startEdit,
    cancelEdit,
    editing: state.editing ?? null,
    ready: !!store,
  };
}
