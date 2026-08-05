// Explicit roles and permissions for the organisation-governance domain.
// Single source of truth for "who can do what" - nothing outside this file
// should compare role strings directly (see MASTER_CLAUDE_CODE_PRODUCT_SPEC.md
// §"Define explicit roles and permissions in one domain layer").

export type OrganisationRole =
  | "admin"
  | "method_owner"
  | "consultant"
  | "contributor"
  | "approver"
  | "viewer";

export type OrganisationMembershipStatus = "active" | "invited" | "suspended";

export type Capability = "client.rename" | "client.archive" | "membership.manage" | "audit.view";

// The database enum's declaration order carries no meaning for permissions;
// this table is authoritative. Every role appears explicitly, including
// ones with no capabilities yet, so adding a new role can't silently fall
// through to "everything denied" without a reviewer noticing a missing row.
const ROLE_CAPABILITIES: Readonly<Record<OrganisationRole, ReadonlySet<Capability>>> = {
  admin: new Set(["client.rename", "client.archive", "membership.manage", "audit.view"]),
  method_owner: new Set(["client.rename", "client.archive", "membership.manage", "audit.view"]),
  consultant: new Set(["client.rename", "client.archive", "audit.view"]),
  contributor: new Set(["client.rename", "audit.view"]),
  approver: new Set(["audit.view"]),
  viewer: new Set(["audit.view"]),
};

export function hasCapability(role: OrganisationRole, capability: Capability): boolean {
  return ROLE_CAPABILITIES[role].has(capability);
}

export function isActiveMember(status: OrganisationMembershipStatus): boolean {
  return status === "active";
}

// A suspended/invited member has zero capabilities regardless of role -
// status gates role, not the other way around.
export function memberHasCapability(
  role: OrganisationRole,
  status: OrganisationMembershipStatus,
  capability: Capability
): boolean {
  return isActiveMember(status) && hasCapability(role, capability);
}

export function canRenameClient(role: OrganisationRole, status: OrganisationMembershipStatus): boolean {
  return memberHasCapability(role, status, "client.rename");
}
