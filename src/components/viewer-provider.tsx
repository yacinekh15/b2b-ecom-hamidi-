"use client";

import { createContext, useContext } from "react";
import type { Permission, Role } from "@/lib/permissions";

/** What client components may know about the current user (no secrets). */
export type ClientViewer = {
  id: string;
  username: string;
  role: Role;
  displayName: string;
  permissions: Permission[];
  isStaff: boolean;
  isSuperAdmin: boolean;
} | null;

const ViewerContext = createContext<ClientViewer>(null);

export function ViewerProvider({ viewer, children }: { viewer: ClientViewer; children: React.ReactNode }) {
  return <ViewerContext value={viewer}>{children}</ViewerContext>;
}

export function useViewer() {
  return useContext(ViewerContext);
}

/** UI only: hides what the user can't do. The server checks again. */
export function useCan(permission: Permission) {
  const v = useContext(ViewerContext);
  return !!v && v.permissions.includes(permission);
}
