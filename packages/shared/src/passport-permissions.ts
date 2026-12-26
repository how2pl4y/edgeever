export const PASSPORT_MEMBER_PERMISSIONS = [
  "workspace.read",
  "workspace.write",
  "workspace.share",
  "workspace.ai",
  "workspace.plugins",
  "workspace.backup",
  "workspace.tokens",
] as const;

export const PASSPORT_ADMIN_PERMISSIONS = [...PASSPORT_MEMBER_PERMISSIONS, "instance.manage"] as const;

export type PassportPermission = (typeof PASSPORT_ADMIN_PERMISSIONS)[number];

export const isPassportPermission = (permission: string): permission is PassportPermission =>
  (PASSPORT_ADMIN_PERMISSIONS as readonly string[]).includes(permission);
