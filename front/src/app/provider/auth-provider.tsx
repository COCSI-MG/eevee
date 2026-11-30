"use client";

import { UserRole } from "@/app/interface/platform-api/user";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AuthService } from "../integration/platform-api/auth-service";
import { renewSession } from "../integration/platform-api/client";
import { AuthSession } from "../interface/platform-api/auth";
import { getDefaultRouteForRole } from "../routes";
import { Route } from "../routes";
import { setPendingClassInvitation } from "@/utils/pending-class-invitation";
import { isSafePlatformModuleReturnTo } from "@/platform/module-registry";

const AUTH_ROUTES = new Set(["/login", "/register"]);
const RENEWAL_RATIO = 0.8;
const MIN_RENEWAL_DELAY_MS = 5_000;

const isAuthRoute = (pathname: string) => AUTH_ROUTES.has(pathname);
const isProtectedRoute = (pathname: string) =>
  pathname.startsWith("/classes") ||
  pathname.startsWith("/assignment") ||
  pathname.startsWith("/ninetails") ||
  pathname.startsWith("/modules");

const moduleReturnTo = () => {
  if (typeof window === "undefined") return null;
  const candidate = new URLSearchParams(window.location.search).get("returnTo");
  return isSafePlatformModuleReturnTo(candidate) ? candidate : null;
};

export const AuthContext = React.createContext<
  | {
      user: AuthSession | null;
      isAuthenticated: boolean;
      refreshSession: () => Promise<void>;
      setSession: (session: AuthSession | null) => void;
      logout: () => Promise<void>;
    }
  | undefined
>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<AuthSession | null>(null);
  const [isHydrating, setIsHydrating] = useState(true);
  const refreshRequestIdRef = useRef(0);

  const validationStudentWrongPath = pathname.startsWith("/admin") && user && user.role === UserRole.STUDENT
  const validationTeacherWrongPath = pathname === "/admin" && user?.role === UserRole.TEACHER

  const setSession = useCallback((session: AuthSession | null) => {
    refreshRequestIdRef.current += 1;
    setUser(session);
    setIsHydrating(false);
  }, []);

  const refreshSession = useCallback(async () => {
    const requestId = ++refreshRequestIdRef.current;

    try {
      const session = await AuthService.me();

      if (requestId !== refreshRequestIdRef.current) {
        return;
      }

      setSession(session);
    } catch (error) {
      if (requestId !== refreshRequestIdRef.current) {
        return;
      }

      const status = (error as { response?: { status?: number } }).response?.status;

      if (status !== 401) {
        console.error("Error loading auth session:", error);
        setSession(null);
        return;
      }

      const renewed = await renewSession();

      if (requestId !== refreshRequestIdRef.current) {
        return;
      }

      setSession(renewed);
    }
  }, [setSession]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (!user) {
      return;
    }

    // Reagenda sozinho: setSession troca o objeto user e o efeito roda de novo.
    // Renovação que falha não desloga, o interceptor cuida disso no 401.
    const timer = setTimeout(
      async () => {
        const session = await renewSession();

        if (session) {
          setSession(session);
        }
      },
      Math.max(user.expiresIn * RENEWAL_RATIO * 1000, MIN_RENEWAL_DELAY_MS),
    );

    return () => clearTimeout(timer);
  }, [user, setSession]);

  useEffect(() => {
    if (isHydrating) {
      return;
    }

    if (isAuthRoute(pathname) && user) {
      const returnTo = moduleReturnTo();
      // A module belongs to another application zone. Use a document
      // navigation rather than Next's client router so its SPA owns the route.
      if (returnTo) {
        window.location.assign(returnTo);
        return;
      }
      router.replace(getDefaultRouteForRole(user.role));
      return;
    }

    if (!user && (isProtectedRoute(pathname) || pathname.startsWith("/admin"))) {
      if (pathname === Route.ClassInvitation) {
        const token = new URLSearchParams(window.location.hash.slice(1)).get("token");

        if (token) setPendingClassInvitation(token);
      }
      router.replace("/login");
      return;
    }

    if (validationStudentWrongPath) router.replace("/classes");

    if (validationTeacherWrongPath) router.replace("/admin/classes");

  }, [
    isHydrating,
    pathname,
    router,
    user,
    validationStudentWrongPath,
    validationTeacherWrongPath,
  ]);

  const logout = useCallback(async () => {
    try {
      await AuthService.logout();
    } catch (error) {
      console.error("Error logging out:", error);
    } finally {
      setSession(null);
      router.replace("/login");
    }
  }, [router, setSession]);

  const shouldHideContent =
    (isHydrating &&
      (isAuthRoute(pathname) ||
        isProtectedRoute(pathname) ||
        pathname.startsWith("/admin"))) ||
    (isAuthRoute(pathname) && user) ||
    validationStudentWrongPath ||
    validationTeacherWrongPath ||
    (!user && (isProtectedRoute(pathname) || pathname.startsWith("/admin")));

  if (shouldHideContent) {
    return null;
  }

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated: Boolean(user),
        refreshSession,
        logout,
        setSession,
        user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
