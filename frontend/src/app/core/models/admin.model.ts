import { UserRole } from './user.model';

export interface PlatformUsageSummary {
  totalApiCalls: number;
  activeKeyCount: number;
  errorRatePercent: number;
  totalOrganizations: number;
  totalProjects: number;
}

export interface AdminOverview {
  totalApiCalls: number;
  callsToday: number;
  errorRatePercent: number;
  errorRateTodayPercent: number;
  activeKeyCount: number;
  suspendedKeyCount: number;
  revokedKeyCount: number;
  totalOrganizations: number;
  totalProjects: number;
  totalUsers: number;
  developerCount: number;
  providerCount: number;
  adminCount: number;
  totalServices: number;
  publishedServices: number;
  draftServices: number;
  deprecatedServices: number;
  pendingRateLimitRequests: number;
}

export interface UserMembershipSummary {
  organizationId: string;
  organizationName: string;
  role: string;
}

export interface UserSummary {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  createdAt: string;
  memberships: UserMembershipSummary[];
  organizationName?: string | null;
  providerType?: string | null;
  primaryStack?: string | null;
  hostingRegion?: string | null;
  slaTier?: string | null;
}

export interface AdminUsageLogItem {
  id: string;
  apiKeyId: string;
  keyName: string;
  keyPrefix: string;
  serviceName: string;
  developerName: string;
  developerEmail?: string | null;
  organizationName: string;
  endpoint: string;
  httpMethod: string;
  statusCode: number;
  responseTimeMs: number;
  occurredAt: string;
}
