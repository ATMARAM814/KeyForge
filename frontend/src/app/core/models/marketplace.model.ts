export type UpstreamAuthType = 'NONE' | 'API_KEY' | 'BEARER_TOKEN';
export type ServiceStatus = 'DRAFT' | 'PUBLISHED' | 'DEPRECATED';

export interface OpenApiImportResponse {
  name: string;
  description: string;
  endpointUrl: string;
  declaredEndpoints: DeclaredEndpointPermission[];
  samplePayload?: string;
  sampleResponse?: string;
}

export interface TestConnectionRequest {
  serviceId?: string;
  endpointUrl: string;
  healthCheckPath?: string;
  method?: 'GET' | 'HEAD';
  upstreamAuthType?: UpstreamAuthType;
  upstreamHeaderName?: string;
  upstreamSecret?: string;
}

export interface TestConnectionResponse {
  connected: boolean;
  statusCode?: number;
  latencyMs: number;
  testedUrl: string;
  message: string;
}
export type ServiceCategory =
  | 'AI_LLM'
  | 'COMPUTER_VISION'
  | 'NLP'
  | 'SPEECH'
  | 'REST_API'
  | 'UTILITY';

export interface DeclaredEndpointPermission {
  endpoint: string;
  methods: string[];
  name?: string;
}

export interface ServiceListing {
  id: string;
  name: string;
  slug: string;
  category: ServiceCategory;
  description: string;
  providerName: string;
  providerUserId: string;
  endpointUrl: string;
  documentation?: string;
  samplePayload?: string;
  sampleResponse?: string;
  sampleErrorResponse?: string;
  sampleErrorStatusCode?: number;
  rateLimitPerMinute: number;
  pricingTier: string;
  billingUnit?: string;
  pricePerUnitUsd?: number;
  status?: ServiceStatus;
  isActive: boolean;
  createdAt: string;
  maxExpiryDays?: number;
  allowNeverExpires?: boolean;
  requireIpAllowlistForProduction?: boolean;
  defaultRateLimit?: number;
  maxRateLimit?: number;
  allowedScopes?: string;
  allowedModels?: string;
  declaredEndpoints?: DeclaredEndpointPermission[];
  healthCheckPath?: string;
  upstreamAuthType?: UpstreamAuthType;
  upstreamHeaderName?: string;
  hasUpstreamCredentials?: boolean;
}

export interface CreateServiceListingRequest {
  name: string;
  category: ServiceCategory;
  description: string;
  endpointUrl: string;
  documentation?: string;
  samplePayload?: string;
  sampleResponse?: string;
  sampleErrorResponse?: string;
  sampleErrorStatusCode?: number;
  rateLimitPerMinute?: number;
  pricingTier?: string;
  billingUnit?: string;
  pricePerUnitUsd?: number;
  maxExpiryDays?: number;
  allowNeverExpires?: boolean;
  requireIpAllowlistForProduction?: boolean;
  defaultRateLimit?: number;
  maxRateLimit?: number;
  allowedScopes?: string;
  allowedModels?: string;
  declaredEndpoints?: DeclaredEndpointPermission[];
  healthCheckPath?: string;
  upstreamAuthType?: UpstreamAuthType;
  upstreamHeaderName?: string;
  upstreamSecret?: string;
  status?: ServiceStatus;
}

export interface ServiceInvocationResponse {
  statusCode: number;
  latencyMs: number;
  serviceName: string;
  category: string;
  timestamp: string;
  responseData: any;
  metrics: {
    tokensUsed?: number;
    rateLimitRemaining?: number;
    rateLimitLimit?: number;
    serviceTier?: string;
    [key: string]: any;
  };
}

export interface DeclaredBaselineProfile {
  ownerEmail?: string;
  clientType?: 'server' | 'browser' | 'mobile' | 'ci_batch';
  expectedRequestsPerDay?: number;
  expectedPeakPerMinute?: number;
  typicalRegions?: string[];
  requestedRateLimit?: number;
  requestedRateLimitReason?: string;
  rateLimitApprovalStatus?: 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED';
  rotationGracePeriodSeconds?: number;
  restrictions?: string;
  allowedEndpoints?: DeclaredEndpointPermission[];
  spendCapUsd?: number;
  alertChannel?: 'EMAIL' | 'WEBHOOK';
  alertWebhookUrl?: string;
  tags?: string;
}

export interface SubscribeServiceRequest {
  applicationName: string;
  environment: 'PRODUCTION' | 'STAGING' | 'DEVELOPMENT';
  ownerEmail?: string;
  clientType?: 'server' | 'browser' | 'mobile' | 'ci_batch';
  expectedRequestsPerDay?: number;
  expectedPeakPerMinute?: number;
  typicalRegions?: string[];
  requestedRateLimit?: number;
  requestedRateLimitReason?: string;
  expiresAt?: string | null;
  rotationGracePeriodSeconds?: number;
  restrictions?: string;
  allowedEndpoints?: DeclaredEndpointPermission[];
  scopes?: string[];
  spendCapUsd?: number;
  alertChannel?: 'EMAIL' | 'WEBHOOK';
  alertWebhookUrl?: string;
  tags?: string;
  description?: string;
  rateLimitPerMinute?: number;
  allowedIps?: string;
}

export interface ProviderIssuedKey {
  apiKeyId: string;
  keyName: string;
  keyPrefix: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED' | 'SUSPENDED';
  clientType: string;
  environment: 'PRODUCTION' | 'STAGING' | 'DEVELOPMENT';
  createdAt: string;
  expiresAt?: string | null;
  lastUsedAt?: string | null;
  serviceId: string;
  serviceName: string;
  serviceCategory: ServiceCategory;
  serviceStatus: ServiceStatus;
  issuerUserId?: string | null;
  issuerName: string;
  issuerEmail?: string | null;
  ownerContactEmail?: string | null;
  organizationId?: string | null;
  organizationName?: string | null;
  projectId?: string | null;
  projectName?: string | null;
  rateLimitPerMinute: number;
  requestedRateLimit?: number | null;
  requestedRateLimitReason?: string | null;
  rateLimitApprovalStatus: string;
  expectedRequestsPerDay?: number | null;
  expectedPeakPerMinute?: number | null;
  typicalRegions?: string | null;
  riskAction: string;
  behavioralRiskScore: number;
  scopes: string[];
  allowedEndpoints?: string | null;
}

export interface RiskAnomalyDetail {
  code: string;
  title: string;
  reason: string;
  impact: string;
  expectedValue?: number | null;
  observedValue?: number | null;
  unit?: string | null;
  multiplier?: number | null;
  points: number;
}

export interface SecurityEventItem {
  id: string;
  eventCode: string;
  title: string;
  severity: 'Normal' | 'Moderate' | 'High' | 'Critical' | string;
  riskScore?: number | null;
  details: string;
  occurredAt: string;
}

export interface ProviderIssuedKeyInspect {
  apiKeyId: string;
  keyName: string;
  keyPrefix: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED' | 'SUSPENDED';
  clientType: string;
  environment: 'PRODUCTION' | 'STAGING' | 'DEVELOPMENT';
  createdAt: string;
  expiresAt?: string | null;
  lastUsedAt?: string | null;
  serviceId: string;
  serviceName: string;
  serviceCategory: ServiceCategory;
  serviceStatus: ServiceStatus;
  issuerName: string;
  issuerEmail?: string | null;
  ownerContactEmail?: string | null;
  organizationName?: string | null;
  projectName?: string | null;
  behavioralRiskScore: number;
  riskSeverity: 'Normal' | 'Moderate' | 'High' | 'Critical' | string;
  mitigationAction: 'ALLOW' | 'ALERT_ONLY' | 'THROTTLE' | 'AUTO_SUSPEND' | string;
  lastEvaluatedAt?: string | null;
  expectedRequestsPerDay?: number | null;
  actualDailyRequests: number;
  expectedPeakPerMinute?: number | null;
  currentLiveRpm: number;
  latestEvaluatedRpm?: number | null;
  latestEvaluatedDailyCount?: number | null;
  declaredRegions?: string | null;
  detectedRegion?: string | null;
  originalRateLimitPerMinute: number;
  effectiveRateLimitPerMinute: number;
  detectedAnomalies: RiskAnomalyDetail[];
  decisionExplanation: string;
  accessImpactSummary: string;
  latestSecurityEventAt?: string | null;
  securityEvents: SecurityEventItem[];
  scopes: string[];
  allowedEndpoints?: string | null;
  restrictions?: string | null;
}
