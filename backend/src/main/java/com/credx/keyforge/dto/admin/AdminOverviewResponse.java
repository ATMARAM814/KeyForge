package com.credx.keyforge.dto.admin;

public record AdminOverviewResponse(
        long totalApiCalls,
        long callsToday,
        double errorRatePercent,
        double errorRateTodayPercent,
        long activeKeyCount,
        long suspendedKeyCount,
        long revokedKeyCount,
        long totalOrganizations,
        long totalProjects,
        long totalUsers,
        long developerCount,
        long providerCount,
        long adminCount,
        long totalServices,
        long publishedServices,
        long draftServices,
        long deprecatedServices,
        long pendingRateLimitRequests
) {}
