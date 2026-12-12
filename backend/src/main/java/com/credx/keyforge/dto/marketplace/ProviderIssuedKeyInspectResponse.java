package com.credx.keyforge.dto.marketplace;

import com.credx.keyforge.entity.ApiKeyStatus;
import com.credx.keyforge.entity.Environment;
import com.credx.keyforge.entity.Scope;
import com.credx.keyforge.entity.ServiceCategory;
import com.credx.keyforge.entity.ServiceStatus;

import java.time.Instant;
import java.util.List;

public record ProviderIssuedKeyInspectResponse(
        // Identity
        String apiKeyId,
        String keyName,
        String keyPrefix,
        ApiKeyStatus status,
        String clientType,
        Environment environment,
        Instant createdAt,
        Instant expiresAt,
        Instant lastUsedAt,
        String serviceId,
        String serviceName,
        ServiceCategory serviceCategory,
        ServiceStatus serviceStatus,
        String issuerName,
        String issuerEmail,
        String ownerContactEmail,
        String organizationName,
        String projectName,

        // 1. Behavioral Risk Assessment (latest evaluated risk)
        int behavioralRiskScore,
        String riskSeverity,
        String mitigationAction,
        Instant lastEvaluatedAt,

        // 2. Application Traffic Analysis
        Long expectedRequestsPerDay,
        long actualDailyRequests,
        Integer expectedPeakPerMinute,
        int currentLiveRpm,
        Integer latestEvaluatedRpm,
        Long latestEvaluatedDailyCount,
        String declaredRegions,
        String detectedRegion,
        int originalRateLimitPerMinute,
        int effectiveRateLimitPerMinute,

        // 3. Detected Behavioral Anomalies & 4. Security Activity Timeline
        List<RiskAnomalyDetail> detectedAnomalies,
        String decisionExplanation,
        String accessImpactSummary,
        Instant latestSecurityEventAt,
        List<SecurityEventItem> securityEvents,

        // 5. Access & Key Configuration
        List<Scope> scopes,
        String allowedEndpoints,
        String restrictions
) {
    public record SecurityEventItem(
            String id,
            String eventCode,
            String title,
            String severity,
            Integer riskScore,
            String details,
            Instant occurredAt
    ) {
    }
}
