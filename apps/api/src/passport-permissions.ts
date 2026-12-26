import { isPassportPermission, type PassportPermission } from "@edgeever/shared";
import type { AuthContext } from "./api-context";
import { AppError } from "./app-error";

// The central role is a cap on the permissions administrators can grant.
// Even a member accidentally granted instance.manage remains a member.
export const effectivePassportPermissions = (role: string, permissions: string[]): PassportPermission[] =>
  [...new Set(permissions.filter(isPassportPermission))].filter((permission) =>
    permission !== "instance.manage" || role === "admin");

export const isPassportRole = (role: string) => role === "admin" || role === "member" || role === "user";

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const requiredPassportPermissions = (pathname: string, method: string): PassportPermission[] => {
  const required = new Set<PassportPermission>(["workspace.read"]);
  const within = (prefix: string) => pathname === prefix || pathname.startsWith(prefix + "/");

  // MCP uses POST for both reads and writes. Its individual tools enforce the
  // existing token scopes, which are derived from the passport grant.
  if (within("/mcp")) {
    required.add("workspace.tokens");
    return [...required];
  }

  if (!READ_METHODS.has(method)) required.add("workspace.write");

  if (within("/api/v1/instance") || within("/api/v1/users") || within("/api/v1/demo")) {
    required.add("instance.manage");
  }
  if (within("/api/v1/api-tokens")) {
    // Token listing returns the stored bearer credential, so require write
    // access even when listing existing tokens.
    required.add("workspace.write");
    required.add("workspace.tokens");
  }
  if (within("/api/v1/memos") && /\/(?:share|form)(?:\/|$)/.test(pathname.slice("/api/v1/memos".length))) {
    required.add("workspace.share");
  }
  if (within("/api/v1/ai") || within("/api/v1/companion") || within("/api/v1/plugins/ai") || within("/api/v1/restores/json/ai-prompts")) {
    required.add("workspace.ai");
  }
  if (within("/api/v1/plugins") || within("/api/v1/workspace-extensions") || within("/api/v1/scheduled-tasks") || within("/api/v1/scheduled-task-runs")) {
    required.add("workspace.plugins");
  }
  if (within("/api/v1/backups") || within("/api/v1/exports") || within("/api/v1/restores") || within("/api/v1/companion/export") || within("/api/v1/companion/import-memories")) {
    required.add("workspace.backup");
  }
  return [...required];
};

export const assertPassportPermission = (auth: AuthContext, permission: PassportPermission) => {
  if (auth.passportPermissions && !auth.passportPermissions.includes(permission)) {
    throw new AppError("forbidden", `Missing 1017K permission: ${permission}`, 403);
  }
};
