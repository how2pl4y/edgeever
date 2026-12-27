import { isPassportPermission, type PassportPermission } from "@edgeever/shared";

export const resolvePassportPermission = (role: string, permissions: string[]): PassportPermission | null =>
  isPassportPermission(role) && permissions.includes(role) ? role : null;

// Public share and form routes run before interactive authentication. Guests
// have no workspace and may only use those same public entry points.
export const canAccessPassportPath = (permission: PassportPermission, pathname: string) => {
  if (permission === "guest") return false;
  if (permission === "admin") return true;
  const within = (prefix: string) => pathname === prefix || pathname.startsWith(prefix + "/");
  return !["/api/v1/instance", "/api/v1/users", "/api/v1/demo"].some(within);
};
