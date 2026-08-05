import { describe, expect, it } from "vitest";
import {
  canRenameClient,
  hasCapability,
  isActiveMember,
  memberHasCapability,
  type OrganisationRole,
} from "@/lib/governance/roles";

const ALL_ROLES: OrganisationRole[] = [
  "admin",
  "method_owner",
  "consultant",
  "contributor",
  "approver",
  "viewer",
];

describe("hasCapability", () => {
  it("every role has audit.view", () => {
    for (const role of ALL_ROLES) {
      expect(hasCapability(role, "audit.view")).toBe(true);
    }
  });

  it("only admin and method_owner have membership.manage", () => {
    const granted = ALL_ROLES.filter((role) => hasCapability(role, "membership.manage"));
    expect(granted.sort()).toEqual(["admin", "method_owner"]);
  });

  it("approver and viewer have no client-mutation capabilities", () => {
    expect(hasCapability("approver", "client.rename")).toBe(false);
    expect(hasCapability("approver", "client.archive")).toBe(false);
    expect(hasCapability("viewer", "client.rename")).toBe(false);
    expect(hasCapability("viewer", "client.archive")).toBe(false);
  });
});

describe("isActiveMember", () => {
  it("only 'active' counts as an active member", () => {
    expect(isActiveMember("active")).toBe(true);
    expect(isActiveMember("invited")).toBe(false);
    expect(isActiveMember("suspended")).toBe(false);
  });
});

describe("memberHasCapability", () => {
  it("a suspended admin has zero capabilities despite the role otherwise granting them", () => {
    expect(memberHasCapability("admin", "suspended", "client.rename")).toBe(false);
    expect(memberHasCapability("admin", "suspended", "audit.view")).toBe(false);
  });

  it("an invited (not yet active) member has zero capabilities", () => {
    expect(memberHasCapability("admin", "invited", "membership.manage")).toBe(false);
  });

  it("an active member's capabilities match their role exactly", () => {
    expect(memberHasCapability("consultant", "active", "client.rename")).toBe(true);
    expect(memberHasCapability("consultant", "active", "membership.manage")).toBe(false);
  });
});

describe("canRenameClient", () => {
  it("matches memberHasCapability('client.rename') for every role/status combination", () => {
    const statuses = ["active", "invited", "suspended"] as const;
    for (const role of ALL_ROLES) {
      for (const status of statuses) {
        expect(canRenameClient(role, status)).toBe(
          memberHasCapability(role, status, "client.rename")
        );
      }
    }
  });

  it("an active contributor can rename a client; an active approver cannot", () => {
    expect(canRenameClient("contributor", "active")).toBe(true);
    expect(canRenameClient("approver", "active")).toBe(false);
  });
});
