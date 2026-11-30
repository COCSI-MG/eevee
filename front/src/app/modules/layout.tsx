"use client";

import type { ReactNode } from "react";
import { useAuthContext } from "@/hooks/use-auth-context";
import { UserRole } from "@/app/interface/platform-api/user";
import UserLayout from "@/layouts/user/layout";
import AdminDashboardLayout from "@/layouts/admin/admin-dashboard-layout";

export default function ModulesLayout({ children }: { children: ReactNode }) {
  const { user } = useAuthContext();
  if (!user) return null;
  return user.role === UserRole.STUDENT ? (
    <UserLayout>{children}</UserLayout>
  ) : (
    <AdminDashboardLayout>{children}</AdminDashboardLayout>
  );
}
