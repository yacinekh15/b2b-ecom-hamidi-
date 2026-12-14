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
