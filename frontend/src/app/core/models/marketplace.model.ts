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

export interface TestEndpointRequest {
  serviceId?: string;
  endpointUrl: string;
  endpointPath: string;
  method: string;
  samplePayload?: string;
  upstreamAuthType?: UpstreamAuthType;
  upstreamHeaderName?: string;
  upstreamSecret?: string;
  isSandbox?: boolean;
  confirmMutation?: boolean;
}

export interface TestEndpointResponse {
  success: boolean;
  statusCode?: number;
  latencyMs: number;
  method: string;
  testedUrl: string;
  responseBody: string;
  truncated: boolean;
  message: string;
}
export type ServiceCategory =
  | 'AI_LLM'
  | 'COMPUTER_VISION'
  | 'NLP'
  | 'SPEECH'
  | 'REST_API'
  | 'UTILITY';

export interface EndpointOperationConfig {
  samplePayload?: string;
  sampleResponse?: string;
  successStatusCode?: number;
  sampleErrorResponse?: string;
  errorStatusCode?: number;
}

export interface DeclaredEndpointPermission {
  endpoint: string;
  methods: string[];
  name?: string;
  operationConfigs?: Record<string, EndpointOperationConfig>;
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
  isSandbox?: boolean;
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
  isSandbox?: boolean;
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
  riskAction?: 'ALERT_ONLY' | 'THROTTLE' | 'AUTO_SUSPEND';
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
  riskAction?: 'ALERT_ONLY' | 'THROTTLE' | 'AUTO_SUSPEND';
  tags?: string;
  description?: string;
  rateLimitPerMinute?: number;
  allowedIps?: string;
}
