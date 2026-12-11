package com.credx.keyforge.dto.marketplace;

import com.credx.keyforge.entity.ServiceCategory;
import com.credx.keyforge.entity.ServiceListing;
import com.credx.keyforge.entity.ServiceStatus;
import com.credx.keyforge.entity.UpstreamAuthType;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

public record ServiceListingResponse(
        String id,
        String name,
        String slug,
        ServiceCategory category,
        String description,
        String providerName,
        String providerUserId,
        String endpointUrl,
        String documentation,
        String samplePayload,
        String sampleResponse,
        String sampleErrorResponse,
        Integer sampleErrorStatusCode,
        int rateLimitPerMinute,
        String pricingTier,
        String billingUnit,
        Double pricePerUnitUsd,
        ServiceStatus status,
        boolean isActive,
        Instant createdAt,
        Integer maxExpiryDays,
        boolean allowNeverExpires,
        boolean requireIpAllowlistForProduction,
        int defaultRateLimit,
        int maxRateLimit,
        String allowedScopes,
        String allowedModels,
        List<DeclaredEndpointPermission> declaredEndpoints,
        String healthCheckPath,
        UpstreamAuthType upstreamAuthType,
        String upstreamHeaderName,
        boolean hasUpstreamCredentials,
        boolean isSandbox
) {
    private static final ObjectMapper MAPPER = new ObjectMapper();

    public static ServiceListingResponse from(ServiceListing entity) {
        List<DeclaredEndpointPermission> endpoints = resolveEffectiveEndpoints(entity);

        return new ServiceListingResponse(
                entity.getId(),
                entity.getName(),
                entity.getSlug(),
                entity.getCategory(),
                entity.getDescription(),
                entity.getProviderName(),
                entity.getProviderUserId(),
                entity.getEndpointUrl(),
                entity.getDocumentation(),
                entity.getSamplePayload(),
                entity.getSampleResponse(),
                entity.getSampleErrorResponse(),
                entity.getSampleErrorStatusCode(),
                entity.getRateLimitPerMinute(),
                entity.getPricingTier(),
                entity.getBillingUnit(),
                entity.getPricePerUnitUsd(),
                entity.getStatus(),
                entity.isActive(),
                entity.getCreatedAt(),
                entity.getMaxExpiryDays() != null ? entity.getMaxExpiryDays() : 365,
                entity.isAllowNeverExpires(),
                entity.isRequireIpAllowlistForProduction(),
                entity.getDefaultRateLimit() > 0 ? entity.getDefaultRateLimit() : entity.getRateLimitPerMinute(),
                entity.getMaxRateLimit() > 0 ? entity.getMaxRateLimit() : 1000,
                entity.getAllowedScopes(),
                entity.getAllowedModels(),
                endpoints,
                entity.getHealthCheckPath(),
                entity.getUpstreamAuthType() != null ? entity.getUpstreamAuthType() : UpstreamAuthType.NONE,
                entity.getUpstreamHeaderName(),
                entity.getUpstreamSecretEncrypted() != null && !entity.getUpstreamSecretEncrypted().isBlank(),
                entity.isSandbox()
        );
    }

    public static List<DeclaredEndpointPermission> resolveEffectiveEndpoints(ServiceListing entity) {
        if (entity == null) {
            return List.of();
        }
        return parseEndpoints(entity.getDeclaredEndpoints(), entity.getEndpointUrl(), entity.getCategory());
    }

    private static List<DeclaredEndpointPermission> parseEndpoints(String json, String endpointUrl, ServiceCategory category) {
        if (json != null && !json.isBlank()) {
            try {
                List<DeclaredEndpointPermission> parsed = MAPPER.readValue(json, new TypeReference<List<DeclaredEndpointPermission>>() {});
                if (parsed != null && !parsed.isEmpty()) {
                    return parsed;
                }
            } catch (Exception ignored) {}
        }

        // Fall back to the route path specified by the service owner's base endpoint URL
        String ownerRoute = extractRouteFromUrl(endpointUrl);
        if (ownerRoute != null && !ownerRoute.isBlank()) {
            List<String> defaultMethods = (category == ServiceCategory.REST_API || category == ServiceCategory.UTILITY)
                    ? List.of("GET", "POST")
                    : List.of("POST");
            return List.of(new DeclaredEndpointPermission(ownerRoute, defaultMethods));
        }

        return List.of(new DeclaredEndpointPermission("/invoke", List.of("POST")));
    }

    private static String extractRouteFromUrl(String endpointUrl) {
        if (endpointUrl == null || endpointUrl.isBlank()) {
            return null;
        }
        try {
            java.net.URI uri = java.net.URI.create(endpointUrl.trim());
            String path = uri.getPath();
            if (path != null && !path.isBlank() && !path.equals("/")) {
                return path;
            }
        } catch (Exception ignored) {}
        return null;
    }
}
