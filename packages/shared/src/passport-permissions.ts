export const PASSPORT_PERMISSIONS = ["admin", "user", "guest"] as const;

export type PassportPermission = (typeof PASSPORT_PERMISSIONS)[number];

export const isPassportPermission = (permission: string): permission is PassportPermission =>
  (PASSPORT_PERMISSIONS as readonly string[]).includes(permission);

export const canWritePassportWorkspace = (permissions?: readonly PassportPermission[]) =>
  Boolean(permissions?.includes("admin") || permissions?.includes("user"));
