import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import {
  clearAuthStorage,
  getAccessToken,
  getRefreshToken,
  getStoredSelectedPropertyId,
  getStoredUser,
  setStoredSelectedPropertyId,
  setStoredUser,
  setTokens,
} from "@/services/api";
import { authService } from "@/services/authService";
import { propertyService } from "@/services/propertyService";
import type { UserProfile, UserRole } from "@/types/api";
import type { PropertySummary } from "@/types/domain";

export function getDefaultHomeRoute(role: UserRole): string {
  return role === "TENANT" ? "/tenant/overview" : "/admin/dashboard";
}

interface AuthContextValue {
  user: UserProfile | null;
  role: UserRole | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  properties: PropertySummary[];
  selectedPropertyId: number | null;
  setSelectedPropertyId: (propertyId: number | null) => void;
  login: (email: string, password: string) => Promise<UserProfile>;
  logout: () => void;
  refreshProfile: () => Promise<void>;
  refreshProperties: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(() => getStoredUser());
  const [isLoading, setIsLoading] = useState<boolean>(() =>
    Boolean(getAccessToken() || getRefreshToken()),
  );
  const [properties, setProperties] = useState<PropertySummary[]>([]);
  const [selectedPropertyId, setSelectedPropertyIdState] = useState<number | null>(() =>
    getStoredSelectedPropertyId(),
  );

  const setSelectedPropertyId = useCallback((propertyId: number | null) => {
    setSelectedPropertyIdState(propertyId);
    setStoredSelectedPropertyId(propertyId);
  }, []);

  const loadPropertiesForUser = useCallback(
    async (profile: UserProfile) => {
      if (profile.role === "TENANT") {
        setProperties([]);
        setSelectedPropertyId(null);
        return;
      }

      try {
        const res = await propertyService.listProperties({ page: 1, page_size: 100 });
        setProperties(res.items);

        const currentStored = getStoredSelectedPropertyId();
        const validIds = new Set(res.items.map((p) => p.id));

        if (currentStored !== null && !validIds.has(currentStored)) {
          const fallback = res.items.length === 1 ? res.items[0].id : null;
          setSelectedPropertyId(fallback);
        } else if (profile.role === "STAFF" && res.items.length === 1 && currentStored === null) {
          setSelectedPropertyId(res.items[0].id);
        }
      } catch {
        setProperties([]);
      }
    },
    [setSelectedPropertyId],
  );

  const hydrateSession = useCallback(async () => {
    const hasToken = Boolean(getAccessToken() || getRefreshToken());
    if (!hasToken) {
      clearAuthStorage();
      setUser(null);
      setProperties([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const profile = await authService.getMe();
      setUser(profile);
      setStoredUser(profile);
      await loadPropertiesForUser(profile);
    } catch {
      clearAuthStorage();
      setUser(null);
      setProperties([]);
    } finally {
      setIsLoading(false);
    }
  }, [loadPropertiesForUser]);

  useEffect(() => {
    void hydrateSession();
  }, [hydrateSession]);

  useEffect(() => {
    const onAuthExpired = () => {
      setUser(null);
      setProperties([]);
      setSelectedPropertyIdState(null);
      setIsLoading(false);
    };
    window.addEventListener("smartrent:auth-expired", onAuthExpired);
    return () => window.removeEventListener("smartrent:auth-expired", onAuthExpired);
  }, []);

  const login = useCallback(
    async (email: string, password: string): Promise<UserProfile> => {
      const result = await authService.login(email, password);
      setTokens(result.access_token, result.refresh_token);
      setStoredUser(result.user);
      setUser(result.user);
      await loadPropertiesForUser(result.user);
      return result.user;
    },
    [loadPropertiesForUser],
  );

  const logout = useCallback(() => {
    const refresh = getRefreshToken();
    if (getAccessToken() || refresh) {
      void authService.logout(refresh).catch(() => {
        // Ignore network/expired token errors while clearing local session
      });
    }
    clearAuthStorage();
    setUser(null);
    setProperties([]);
    setSelectedPropertyIdState(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    const profile = await authService.getMe();
    setUser(profile);
    setStoredUser(profile);
  }, []);

  const refreshProperties = useCallback(async () => {
    if (user) {
      await loadPropertiesForUser(user);
    }
  }, [loadPropertiesForUser, user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      role: user?.role ?? null,
      isAuthenticated: Boolean(user),
      isLoading,
      properties,
      selectedPropertyId,
      setSelectedPropertyId,
      login,
      logout,
      refreshProfile,
      refreshProperties,
    }),
    [
      user,
      isLoading,
      properties,
      selectedPropertyId,
      setSelectedPropertyId,
      login,
      logout,
      refreshProfile,
      refreshProperties,
    ],
  );

  return React.createElement(AuthContext.Provider, { value }, children);
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
