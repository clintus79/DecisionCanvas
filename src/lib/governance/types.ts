import type { OrganisationMembershipStatus, OrganisationRole } from "./roles";

export type Organisation = {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
};

export type OrganisationMembership = {
  id: string;
  organisationId: string;
  userId: string;
  role: OrganisationRole;
  status: OrganisationMembershipStatus;
  createdAt: string;
  updatedAt: string;
};

export type AuditEvent = {
  id: string;
  organisationId: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  correlationId: string;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  createdAt: string;
};
