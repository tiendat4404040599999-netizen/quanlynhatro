import React, { createContext, useContext, useMemo, useState } from "react";

import type { UserRole } from "@/types/api";

interface AppStoreValue {
  activeRole: UserRole;
  setActiveRole: (role: UserRole) => void;
  selectedPropertyName: string;
  setSelectedPropertyName: (name: string) => void;
}

const AppStoreContext = createContext<AppStoreValue | null>(null);

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const [activeRole, setActiveRole] = useState<UserRole>("LANDLORD");
  const [selectedPropertyName, setSelectedPropertyName] = useState<string>("Toàn bộ cơ sở");

  const value = useMemo<AppStoreValue>(
    () => ({
      activeRole,
      setActiveRole,
      selectedPropertyName,
      setSelectedPropertyName,
    }),
    [activeRole, selectedPropertyName],
  );

  return React.createElement(AppStoreContext.Provider, { value }, children);
}

export function useAppStore(): AppStoreValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) {
    throw new Error("useAppStore must be used inside AppStoreProvider");
  }
  return ctx;
}
