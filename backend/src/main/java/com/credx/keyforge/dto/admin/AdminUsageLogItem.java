package com.credx.keyforge.dto.admin;

import java.time.Instant;

public record AdminUsageLogItem(
        String id,
        String apiKeyId,
        String keyName,
        String keyPrefix,
        String serviceName,
        String developerName,
        String developerEmail,
        String organizationName,
        String endpoint,
        String httpMethod,
        int statusCode,
        long responseTimeMs,
        Instant occurredAt
) {}
