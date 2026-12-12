package com.credx.keyforge.dto.marketplace;

import com.credx.keyforge.entity.ApiKey;
import com.credx.keyforge.entity.ApiKeyStatus;
import com.credx.keyforge.entity.Environment;
import com.credx.keyforge.entity.Organization;
import com.credx.keyforge.entity.Project;
import com.credx.keyforge.entity.Scope;
import com.credx.keyforge.entity.ServiceCategory;
import com.credx.keyforge.entity.ServiceListing;
import com.credx.keyforge.entity.ServiceStatus;
import com.credx.keyforge.entity.User;

import java.time.Instant;
import java.util.List;

public record ProviderIssuedKeyResponse(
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
        String issuerUserId,
        String issuerName,
        String issuerEmail,
        String ownerContactEmail,
        String organizationId,
        String organizationName,
        String projectId,
        String projectName,
        Integer rateLimitPerMinute,
        Integer requestedRateLimit,
        String requestedRateLimitReason,
        String rateLimitApprovalStatus,
        Long expectedRequestsPerDay,
        Integer expectedPeakPerMinute,
        String typicalRegions,
        String riskAction,
        Integer behavioralRiskScore,
        List<Scope> scopes,
        String allowedEndpoints
) {
    public static ProviderIssuedKeyResponse from(ApiKey apiKey) {
        ServiceListing service = apiKey.getServiceListing();
        Project project = apiKey.getProject();
        Organization org = project != null ? project.getOrganization() : null;
        User owner = org != null ? org.getOwner() : null;

        return new ProviderIssuedKeyResponse(
                apiKey.getId(),
                apiKey.getName(),
                apiKey.getKeyPrefix(),
                apiKey.getStatus(),
                apiKey.getClientType() != null ? apiKey.getClientType() : "SERVER",
                project != null ? project.getEnvironment() : Environment.DEVELOPMENT,
                apiKey.getCreatedAt(),
                apiKey.getExpiresAt(),
                apiKey.getLastUsedAt(),
                service != null ? service.getId() : null,
                service != null ? service.getName() : null,
                service != null ? service.getCategory() : null,
                service != null ? service.getStatus() : null,
                owner != null ? owner.getId() : null,
                owner != null ? owner.getFullName() : (apiKey.getOwnerEmail() != null ? apiKey.getOwnerEmail() : "Unknown Developer"),
                owner != null ? owner.getEmail() : apiKey.getOwnerEmail(),
                apiKey.getOwnerEmail(),
                org != null ? org.getId() : null,
                org != null ? org.getName() : null,
                project != null ? project.getId() : null,
                project != null ? project.getName() : null,
                apiKey.getRateLimitPerMinute(),
                apiKey.getRequestedRateLimit(),
                apiKey.getRequestedRateLimitReason(),
                apiKey.getRateLimitApprovalStatus() != null ? apiKey.getRateLimitApprovalStatus() : "APPROVED",
                apiKey.getExpectedRequestsPerDay(),
                apiKey.getExpectedPeakPerMinute(),
                apiKey.getTypicalRegions(),
                apiKey.getRiskAction() != null ? apiKey.getRiskAction() : "ALLOW",
                apiKey.getBehavioralRiskScore() != null ? apiKey.getBehavioralRiskScore() : 0,
                apiKey.getScopes(),
                apiKey.getAllowedEndpoints()
        );
    }
}
