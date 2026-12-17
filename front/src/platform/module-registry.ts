export interface PlatformModule {
  id: string;
  label: string;
  description: string;
  route: string;
  healthPath: string;
  status: "active" | "planned";
  icon?: string;
}

/** The browser-facing view of EEVEE's server-owned module registry. */
export const MODULE_ROUTE_PREFIX = "/modules/";

export type ServiceState = "ready" | "unavailable" | "not-configured";
export interface ServiceHealth {
  id: string;
  label: string;
  state: ServiceState;
}
export interface PlatformModuleStatus extends PlatformModule {
  enabled: boolean;
  configured: boolean;
  state: ServiceState;
}
export interface PlatformStatus {
  checkedAt: string;
  services: ServiceHealth[];
  modules: PlatformModuleStatus[];
}

export function isSafePlatformModuleReturnTo(
  value: string | null,
): value is string {
  if (
    typeof value !== "string" ||
    /[\\\x00-\x20]/.test(value) ||
    /%(?:2f|5c|2e)/i.test(value)
  )
    return false;
  try {
    const url = new URL(value, "https://eevee.invalid");
    return (
      value.startsWith("/") &&
      url.origin === "https://eevee.invalid" &&
      (url.pathname.startsWith(MODULE_ROUTE_PREFIX) ||
        url.pathname === "/ninetails" ||
        url.pathname.startsWith("/ninetails/"))
    );
  } catch {
    return false;
  }
}
