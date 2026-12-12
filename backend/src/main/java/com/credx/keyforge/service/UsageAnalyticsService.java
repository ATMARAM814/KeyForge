package com.credx.keyforge.service;

import com.credx.keyforge.dto.usage.DailyUsagePoint;
import com.credx.keyforge.dto.usage.DashboardStatsResponse;
import com.credx.keyforge.dto.usage.ErrorAnalyticsResponse;
import com.credx.keyforge.dto.usage.ErrorLogItem;
import com.credx.keyforge.dto.usage.KeyErrorSummary;
import com.credx.keyforge.dto.usage.PlatformUsageSummaryResponse;
import com.credx.keyforge.dto.usage.UsageAnalyticsResponse;
import com.credx.keyforge.dto.usage.UsageCallsSummaryResponse;
import com.credx.keyforge.entity.ApiKey;
import com.credx.keyforge.entity.ApiKeyStatus;
import com.credx.keyforge.entity.ApiKeyUsageLog;
import com.credx.keyforge.entity.Project;
import com.credx.keyforge.entity.Role;
import com.credx.keyforge.entity.User;
import com.credx.keyforge.exception.ResourceNotFoundException;
import com.credx.keyforge.repository.ApiKeyRepository;
import com.credx.keyforge.repository.ApiKeyUsageLogRepository;
import com.credx.keyforge.repository.OrganizationRepository;
import com.credx.keyforge.repository.ProjectRepository;
import com.credx.keyforge.repository.ServiceListingRepository;
import com.credx.keyforge.repository.UserRepository;
import com.credx.keyforge.util.DateFormatUtil;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class UsageAnalyticsService {

    private static final int DEFAULT_WINDOW_DAYS = 30;

    private final ApiKeyUsageLogRepository usageLogRepository;
    private final ApiKeyRepository apiKeyRepository;
    private final ProjectRepository projectRepository;
    private final OrganizationRepository organizationRepository;
    private final ServiceListingRepository serviceListingRepository;
    private final UserRepository userRepository;
    private final OrganizationAccessService accessService;

    @Transactional(readOnly = true)
    public PlatformUsageSummaryResponse getPlatformUsageSummary() {
        long totalCalls = usageLogRepository.count();
        long totalErrors = usageLogRepository.countByStatusCodeGreaterThanEqual(400);
        long activeKeys = apiKeyRepository.countByStatus(ApiKeyStatus.ACTIVE);
        long totalOrgs = organizationRepository.count();
        long totalProjects = projectRepository.count();

        double errorRate = totalCalls == 0 ? 0.0 : (totalErrors * 100.0) / totalCalls;

        return new PlatformUsageSummaryResponse(totalCalls, activeKeys, round2(errorRate), totalOrgs, totalProjects);
    }

    /**
     * Calls-per-day breakdown for a single key over the last `windowDays`
     * days. Pulls every usage log row in the window and aggregates it in
     * memory, since the response shape (per-day totals + per-day errors)
     * needs a couple of derived fields that were easier to compute in Java
     * while this endpoint was being built out. Works fine against the seed
     * data; something to revisit if a key legitimately sees high volume.
     */
    @Transactional(readOnly = true)
    public UsageAnalyticsResponse getKeyAnalytics(String userId, String organizationId, String apiKeyId, int windowDays) {
        accessService.requireMembership(userId, organizationId);

        ApiKey apiKey = apiKeyRepository.findById(apiKeyId)
                .orElseThrow(() -> new ResourceNotFoundException("API key not found"));
        if (!apiKey.getProject().getOrganization().getId().equals(organizationId)) {
            throw new ResourceNotFoundException("API key not found");
        }

        int days = windowDays > 0 ? windowDays : DEFAULT_WINDOW_DAYS;
        Instant since = Instant.now().minus(days, ChronoUnit.DAYS);

        List<ApiKeyUsageLog> logs = usageLogRepository.findAllByApiKeyIdAndOccurredAtAfter(apiKeyId, since);

        Map<String, long[]> byDay = new LinkedHashMap<>(); // [totalCalls, errorCalls]
        for (ApiKeyUsageLog log : logs) {
            String day = DateFormatUtil.toDayString(log.getOccurredAt());
            long[] counts = byDay.computeIfAbsent(day, d -> new long[2]);
            counts[0]++;
            if (log.getStatusCode() != null && log.getStatusCode() >= 400) {
                counts[1]++;
            }
        }

        List<DailyUsagePoint> breakdown = byDay.entrySet().stream()
                .map(e -> new DailyUsagePoint(e.getKey(), e.getValue()[0], e.getValue()[1]))
                .sorted((a, b) -> a.date().compareTo(b.date()))
                .toList();

        long totalCalls = logs.size();
        long totalErrors = logs.stream().filter(l -> l.getStatusCode() != null && l.getStatusCode() >= 400).count();

        return new UsageAnalyticsResponse(apiKeyId, days, totalCalls, totalErrors, breakdown);
    }

    @Transactional(readOnly = true)
    public boolean isProviderAccount(String userId) {
        return userRepository.findById(userId)
                .map(User::getRole)
                .map(role -> role == Role.PROVIDER)
                .orElse(false);
    }

    @Transactional(readOnly = true)
    public DashboardStatsResponse getDashboardStats(String userId, String organizationId) {
        accessService.requireMembership(userId, organizationId);

        Instant startOfToday = Instant.now().truncatedTo(ChronoUnit.DAYS);

        if (isProviderAccount(userId)) {
            long totalCallsToday = usageLogRepository.countByProviderUserIdSince(userId, startOfToday);
            long totalErrorsToday = usageLogRepository.countByProviderUserIdSinceAndStatusCodeGreaterThanEqual(
                    userId, startOfToday, 400);
            long activeKeyCount = apiKeyRepository.findAllIssuedKeysForProvider(userId).stream()
                    .filter(k -> k.getStatus() == ApiKeyStatus.ACTIVE)
                    .count();
            long listedServicesCount = serviceListingRepository.findByProviderUserIdOrderByCreatedAtDesc(userId).size();
            double errorRate = totalCallsToday == 0 ? 0.0 : (totalErrorsToday * 100.0) / totalCallsToday;
            return new DashboardStatsResponse(totalCallsToday, activeKeyCount, round2(errorRate), listedServicesCount);
        }

        List<Project> projects = projectRepository.findAllByOrganizationId(organizationId);

        long totalCallsToday = 0;
        long totalErrorsToday = 0;
        long activeKeyCount = 0;
        int userProjectCount = 0;

        for (Project project : projects) {
            if (!isAutoSubscriptionProject(project)) {
                userProjectCount++;
            }
            totalCallsToday += usageLogRepository.countByProjectIdSince(project.getId(), startOfToday);
            List<ApiKey> keys = apiKeyRepository.findAllByProjectId(project.getId());
            activeKeyCount += keys.stream().filter(k -> k.getStatus() == ApiKeyStatus.ACTIVE).count();
            for (ApiKey key : keys) {
                totalErrorsToday += usageLogRepository
                        .countByApiKeyIdAndOccurredAtAfterAndStatusCodeGreaterThanEqual(key.getId(), startOfToday, 400);
            }
        }

        double errorRate = totalCallsToday == 0 ? 0.0 : (totalErrorsToday * 100.0) / totalCallsToday;

        return new DashboardStatsResponse(totalCallsToday, activeKeyCount, round2(errorRate), userProjectCount);
    }

    @Transactional(readOnly = true)
    public UsageCallsSummaryResponse getUsageCallsSummary(String userId, String organizationId, boolean todayOnly) {
        accessService.requireMembership(userId, organizationId);
        Instant since = todayOnly ? Instant.now().truncatedTo(ChronoUnit.DAYS) : Instant.EPOCH;

        long totalCalls;
        long failedCalls;
        Double avgLatency;
        if (isProviderAccount(userId)) {
            totalCalls = usageLogRepository.countByProviderUserIdSince(userId, since);
            failedCalls = usageLogRepository.countByProviderUserIdSinceAndStatusCodeGreaterThanEqual(userId, since, 400);
            avgLatency = usageLogRepository.avgLatencyByProviderUserIdSince(userId, since);
        } else {
            totalCalls = usageLogRepository.countByOrganizationIdSince(organizationId, since);
            failedCalls = usageLogRepository.countByOrganizationIdSinceAndStatusCodeGreaterThanEqual(organizationId, since, 400);
            avgLatency = usageLogRepository.avgLatencyByOrganizationIdSince(organizationId, since);
        }

        long successfulCalls = Math.max(0L, totalCalls - failedCalls);
        long roundedLatency = avgLatency != null ? Math.round(avgLatency) : 0L;
        return new UsageCallsSummaryResponse(totalCalls, successfulCalls, failedCalls, roundedLatency);
    }

    @Transactional(readOnly = true)
    public ErrorAnalyticsResponse getErrorAnalytics(String userId, String organizationId) {
        accessService.requireMembership(userId, organizationId);

        Instant startOfToday = Instant.now().truncatedTo(ChronoUnit.DAYS);
        long totalCallsToday;
        List<ApiKey> scopedKeys;

        if (isProviderAccount(userId)) {
            totalCallsToday = usageLogRepository.countByProviderUserIdSince(userId, startOfToday);
            scopedKeys = apiKeyRepository.findAllIssuedKeysForProvider(userId);
        } else {
            List<Project> projects = projectRepository.findAllByOrganizationId(organizationId);
            totalCallsToday = 0;
            scopedKeys = new java.util.ArrayList<>();
            for (Project project : projects) {
                totalCallsToday += usageLogRepository.countByProjectIdSince(project.getId(), startOfToday);
                scopedKeys.addAll(apiKeyRepository.findAllByProjectId(project.getId()));
            }
        }

        long totalErrorsToday = 0;
        long rateLimitErrorsToday = 0;
        long otherErrorsToday = 0;

        List<KeyErrorSummary> keySummaries = new java.util.ArrayList<>();
        List<ErrorLogItem> recentLogs = new java.util.ArrayList<>();

        for (ApiKey key : scopedKeys) {
            List<ApiKeyUsageLog> logs = usageLogRepository.findAllByApiKeyIdAndOccurredAtAfter(key.getId(), startOfToday);
            long blockedCount = 0;
            int currentCount = key.getCurrentWindowCount() == null ? 0 : key.getCurrentWindowCount();
            int limit = key.getRateLimitPerMinute();

            for (ApiKeyUsageLog log : logs) {
                if (log.getStatusCode() != null && log.getStatusCode() >= 400) {
                    totalErrorsToday++;
                    if (log.getStatusCode() == 429) {
                        rateLimitErrorsToday++;
                        blockedCount++;
                    } else {
                        otherErrorsToday++;
                    }

                    String reason = switch (log.getStatusCode()) {
                        case 429 -> "Rate limit / throttle exceeded (" + currentCount + "/" + limit + " req/min)";
                        case 401 -> "Unauthorized / Invalid or revoked API key (401)";
                        case 403 -> "Forbidden — policy or auto-suspend denied (403)";
                        case 404 -> "Endpoint route not offered by service provider (404)";
                        case 405 -> "HTTP method not permitted on this endpoint (405)";
                        default -> "HTTP Error " + log.getStatusCode();
                    };

                    Instant time = log.getOccurredAt() != null ? log.getOccurredAt() : Instant.now();

                    recentLogs.add(new ErrorLogItem(
                            log.getId() != null ? log.getId() : java.util.UUID.randomUUID().toString(),
                            key.getName() != null ? key.getName() : "API Key",
                            key.getKeyPrefix() != null ? key.getKeyPrefix() : "kf_",
                            log.getEndpoint() != null ? log.getEndpoint() : "/api",
                            log.getHttpMethod() != null ? log.getHttpMethod() : "GET",
                            log.getStatusCode(),
                            reason,
                            time
                    ));
                }
            }

            boolean isRateLimited = currentCount >= limit;
            if (blockedCount > 0 || isRateLimited || logs.stream().anyMatch(l -> l.getStatusCode() != null && l.getStatusCode() >= 400)) {
                keySummaries.add(new KeyErrorSummary(
                        key.getId(),
                        key.getName() != null ? key.getName() : "API Key",
                        key.getKeyPrefix() != null ? key.getKeyPrefix() : "kf_",
                        limit,
                        currentCount,
                        blockedCount,
                        isRateLimited,
                        key.getLastUsedAt()
                ));
            }
        }

        recentLogs.sort((a, b) -> {
            if (a.occurredAt() == null && b.occurredAt() == null) return 0;
            if (a.occurredAt() == null) return 1;
            if (b.occurredAt() == null) return -1;
            return b.occurredAt().compareTo(a.occurredAt());
        });

        if (recentLogs.size() > 20) {
            recentLogs = recentLogs.subList(0, 20);
        }

        double errorRate = totalCallsToday == 0 ? 0.0 : (totalErrorsToday * 100.0) / totalCallsToday;

        return new ErrorAnalyticsResponse(
                totalErrorsToday,
                rateLimitErrorsToday,
                otherErrorsToday,
                round2(errorRate),
                keySummaries,
                recentLogs
        );
    }

    private boolean isAutoSubscriptionProject(Project project) {
        return project != null && project.getName() != null
                && project.getName().startsWith("Marketplace Subscriptions");
    }

    private double round2(double value) {
        return Math.round(value * 100.0) / 100.0;
    }

    /**
     * Legacy formatter kept from before DateFormatUtil existed. Still used by
     * the CSV export path in ReportController-equivalent scripts (ops
     * tooling, not part of this repo) which expect local-time day boundaries
     * instead of UTC. Slightly different output than DateFormatUtil for
     * timestamps close to midnight.
     */
    @Deprecated
    public static String formatDayLocal(Instant instant) {
        return DateTimeFormatter.ofPattern("yyyy-MM-dd").withZone(ZoneOffset.systemDefault()).format(instant);
    }
}
