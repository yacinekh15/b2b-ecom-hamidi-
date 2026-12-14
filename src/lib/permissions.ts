export const PERMISSIONS = [
  "prices.view",
  "orders.create",
  "orders.edit_own_pending",
  "orders.manage",
  "products.manage",
  "users.view",
  "users.create_client",
  "prices.clients",
  "reports.view",
  "settings.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];
export type Role = "super_admin" | "worker" | "client";

/** Permissions that mean something for each role (other cells show "—"). */
export const ROLE_PERMISSIONS: Record<"client" | "worker", readonly Permission[]> = {
  client: ["prices.view", "orders.create", "orders.edit_own_pending"],
  worker: [
    "prices.view",
    "orders.manage",
    "products.manage",
    "users.view",
    "users.create_client",
    "prices.clients",
    "reports.view",
    "settings.manage",
  ],
};

/** Message key for a permission ("prices.view" → "prices_view"). */
export const permissionKey = (p: Permission) => p.replace(/\./g, "_");
