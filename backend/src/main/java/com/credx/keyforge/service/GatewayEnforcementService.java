package com.credx.keyforge.service;

import com.credx.keyforge.dto.marketplace.DeclaredEndpointPermission;
import com.credx.keyforge.dto.marketplace.RiskAnomalyDetail;
import com.credx.keyforge.dto.marketplace.ServiceListingResponse;
import com.credx.keyforge.entity.ApiKey;
import com.credx.keyforge.entity.ApiKeyStatus;
import com.credx.keyforge.entity.ServiceStatus;
import com.credx.keyforge.repository.ApiKeyRepository;
import com.credx.keyforge.repository.ApiKeyUsageLogRepository;
import com.credx.keyforge.security.TrustedRegionResolver;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.InetAddress;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class GatewayEnforcementService {

    private final ApiKeyRepository apiKeyRepository;
    private final ApiKeyUsageLogRepository usageLogRepository;
    private final ApiKeyStatePersistenceService keyStatePersistenceService;
    private final ObjectMapper objectMapper;

    public record EnforcementResult(
            boolean allowed,
            int httpStatus,
            String errorCode,
            String errorMessage,
            int riskScore,
            String mitigationAction,
            Integer effectiveRateLimit,
            List<String> anomalies
    ) {
        public static EnforcementResult ok(int riskScore, List<String> anomalies) {
            return ok(riskScore, "ALLOW", null, anomalies);
        }

        public static EnforcementResult ok(int riskScore, String mitigationAction, List<String> anomalies) {
            return ok(riskScore, mitigationAction, null, anomalies);
        }

        public static EnforcementResult ok(int riskScore, String mitigationAction, Integer effectiveRateLimit, List<String> anomalies) {
            return new EnforcementResult(true, 200, null, null, riskScore, mitigationAction, effectiveRateLimit, anomalies);
        }

        public static EnforcementResult denied(int status, String code, String message, int riskScore, List<String> anomalies) {
            return denied(status, code, message, riskScore, "DENY", null, anomalies);
        }

        public static EnforcementResult denied(int status, String code, String message, int riskScore, String mitigationAction, List<String> anomalies) {
            return denied(status, code, message, riskScore, mitigationAction, null, anomalies);
        }

        public static EnforcementResult denied(int status, String code, String message, int riskScore, String mitigationAction, Integer effectiveRateLimit, List<String> anomalies) {
            return new EnforcementResult(false, status, code, message, riskScore, mitigationAction, effectiveRateLimit, anomalies);
        }
    }

    /**
     * Maps computed behavioral risk score (0-100) to automatic system mitigation policy:
     * 0-24: ALLOW | 25-44: ALERT_ONLY | 45-69: THROTTLE | 70-100: AUTO_SUSPEND
     */
    public static String resolveSystemMitigationAction(int riskScore) {
        if (riskScore >= 70) {
            return "AUTO_SUSPEND";
        }
        if (riskScore >= 45) {
            return "THROTTLE";
        }
        if (riskScore >= 25) {
            return "ALERT_ONLY";
        }
        return "ALLOW";
    }

    /**
     * Executes end-to-end gateway policy enforcement:
     * 1. Status & Expiration
     * 2. IP / Origin / App ID restrictions
     * 3. Endpoints & Scopes (Two-tier: Provider capability check + Developer key check)
     * 4. Behavioral risk scoring (region, peak volume, daily usage)
     * 5. System-controlled severity-based mitigation policy (ALLOW, ALERT_ONLY, THROTTLE, AUTO_SUSPEND)
     * 6. Rate-limit enforcement
     */
    @Transactional
    public EnforcementResult enforce(
            ApiKey apiKey,
            String clientIp,
            String origin,
            String appId,
            String targetPath,
            String httpMethod,
            String observedRegion
    ) {
        return enforce(apiKey, clientIp, origin, appId, targetPath, httpMethod, observedRegion, false);
    }

    @Transactional
    public EnforcementResult enforce(
            ApiKey apiKey,
            String clientIp,
            String origin,
            String appId,
            String targetPath,
            String httpMethod,
            String observedRegion,
            boolean isConsoleTest
    ) {
        Instant now = Instant.now();
        List<String> anomalies = new ArrayList<>();

        // 1. Status & Expiration
        if (apiKey.getStatus() == ApiKeyStatus.REVOKED) {
            return EnforcementResult.denied(401, "KEY_REVOKED", "The presented API key has been revoked", 100, List.of("Key is revoked"));
        }
        if (apiKey.getStatus() == ApiKeyStatus.SUSPENDED) {
            return EnforcementResult.denied(403, "KEY_SUSPENDED",
                    "Access blocked: this API key is currently suspended due to security or policy enforcement.",
                    100, "AUTO_SUSPEND", 0, List.of("Key is suspended"));
        }
        if (apiKey.getExpiresAt() != null && now.isAfter(apiKey.getExpiresAt())) {
            apiKey.setStatus(ApiKeyStatus.EXPIRED);
            keyStatePersistenceService.persistKeyState(apiKey.getId(), ApiKeyStatus.EXPIRED, null, null, null, null);
            return EnforcementResult.denied(401, "KEY_EXPIRED", "The API key has expired", 100, List.of("Key is expired"));
        }

        // 1b. Service Listing Lifecycle Check
        if (apiKey.getServiceListing() != null && apiKey.getServiceListing().getStatus() == ServiceStatus.DRAFT) {
            return EnforcementResult.denied(403, "SERVICE_NOT_PUBLISHED",
                    "This service is currently in DRAFT status and cannot serve API requests",
                    50, List.of("Attempted invocation on DRAFT service listing"));
        }

        // 2. Client Restrictions (IP / Origin / App ID)
        String clientType = apiKey.getClientType() != null ? apiKey.getClientType().toUpperCase() : "SERVER";
        String restrictions = apiKey.getRestrictions();

        if (restrictions != null && !restrictions.isBlank()) {
            List<String> restrictionList = parseRestrictions(restrictions);
            if (!restrictionList.isEmpty()) {
                if (clientType.equals("SERVER") || clientType.equals("CI_BATCH")) {
                    if (!restrictionList.contains("0.0.0.0/0")) {
                        boolean ipMatches = isIpPermitted(clientIp, restrictionList);
                        if (!ipMatches) {
                            if (!isConsoleTest) {
                                return EnforcementResult.denied(403, "IP_RESTRICTION_VIOLATION",
                                        "Client IP address (" + (clientIp != null ? clientIp : "unknown") + ") is not authorized by the key's IP allowlist",
                                        80, List.of("Unauthorized IP address: " + clientIp));
                            } else {
                                anomalies.add("Console testing: Server IP restriction (" + String.join(", ", restrictionList) + ") simulated for interactive test");
                            }
                        }
                    }
                } else if (clientType.equals("BROWSER")) {
                    boolean originMatches = isOriginPermitted(origin, restrictionList);
                    if (!originMatches) {
                        if (!isConsoleTest) {
                            return EnforcementResult.denied(403, "ORIGIN_RESTRICTION_VIOLATION",
                                    "Request origin (" + (origin != null ? origin : "empty") + ") is not authorized by the key's allowed origins",
                                    80, List.of("Unauthorized browser origin: " + origin));
                        } else {
                            anomalies.add("Console testing: Browser Origin restriction (" + String.join(", ", restrictionList) + ") simulated for interactive test");
                        }
                    }
                } else if (clientType.equals("MOBILE")) {
                    if (appId != null && !appId.isBlank()) {
                        boolean appMatches = isAppIdPermitted(appId, restrictionList);
                        if (!appMatches) {
                            return EnforcementResult.denied(403, "APP_ID_RESTRICTION_VIOLATION",
                                    "Application identifier (" + appId + ") is not authorized by the key's mobile restrictions",
                                    80, List.of("Unauthorized mobile App ID: " + appId));
                        }
                    } else if (!isConsoleTest) {
                        return EnforcementResult.denied(403, "APP_ID_RESTRICTION_VIOLATION",
                                "Application identifier (empty) is not authorized by the key's mobile restrictions",
                                80, List.of("Unauthorized mobile App ID: " + appId));
                    } else {
                        anomalies.add("Console testing: Mobile App ID restriction (" + String.join(", ", restrictionList) + ") simulated for interactive test");
                    }
                }
            }
        }

        // 3. Two-Tier Endpoints & Capabilities Enforcement
        // Tier 1: Check if the Model Provider actually offers this endpoint route & method
        if (apiKey.getServiceListing() != null && targetPath != null) {
            List<DeclaredEndpointPermission> providerEndpoints = ServiceListingResponse.resolveEffectiveEndpoints(apiKey.getServiceListing());
            if (!providerEndpoints.isEmpty()) {
                boolean offeredByProvider = isEndpointPermittedInList(targetPath, httpMethod, providerEndpoints);
                if (!offeredByProvider) {
                    boolean routePathOffered = isRoutePathDeclaredInList(targetPath, providerEndpoints);
                    if (!routePathOffered) {
                        return EnforcementResult.denied(404, "ENDPOINT_NOT_OFFERED",
                                "The target endpoint route [" + targetPath + "] is not offered by the model provider",
                                70, List.of("Endpoint route not offered by provider: " + targetPath));
                    }
                    return EnforcementResult.denied(405, "METHOD_NOT_OFFERED",
                            "The target endpoint [" + (httpMethod != null ? httpMethod : "ANY") + " " + targetPath + "] is not offered by the model provider",
                            70, List.of("Method not offered by provider: " + httpMethod + " " + targetPath));
                }
            }
        }

        // Tier 2: Check if this Developer's Key was granted permission for this specific endpoint & method
        if (apiKey.getAllowedEndpoints() != null && !apiKey.getAllowedEndpoints().isBlank() && targetPath != null) {
            boolean endpointAllowed = isEndpointPermitted(targetPath, httpMethod, apiKey.getAllowedEndpoints());
            if (!endpointAllowed) {
                return EnforcementResult.denied(403, "ENDPOINT_NOT_ALLOWED",
                        "The API key is not permitted to access endpoint [" + (httpMethod != null ? httpMethod : "ANY") + " " + targetPath + "]. Only permissions selected during key creation are allowed.",
                        60, List.of("Forbidden endpoint accessed: " + httpMethod + " " + targetPath));
            }
        }

        // 4. Update Window Counter for Rate Limiting & Behavioral Scoring
        if (apiKey.getCurrentWindowStart() == null || now.isAfter(apiKey.getCurrentWindowStart().plusSeconds(60))) {
            apiKey.setCurrentWindowStart(now);
            apiKey.setCurrentWindowCount(0);
        }
        int currentCount = (apiKey.getCurrentWindowCount() != null ? apiKey.getCurrentWindowCount() : 0) + 1;
        apiKey.setCurrentWindowCount(currentCount);
        apiKey.setLastUsedAt(now);

        // 5. Behavioral Risk Scoring Engine
        int riskScore = 0;
        List<RiskAnomalyDetail> draftAnomalies = new ArrayList<>();

        // A. Unexpected Region (only scored when trusted source IP/proxy geolocation resolves a known region)
        String declaredRegions = apiKey.getTypicalRegions();
        String regionToCheck = (observedRegion != null && !observedRegion.isBlank())
                ? observedRegion.trim().toUpperCase(Locale.ROOT)
                : TrustedRegionResolver.UNKNOWN_REGION;
        if (!TrustedRegionResolver.UNKNOWN_REGION.equals(regionToCheck)
                && declaredRegions != null && !declaredRegions.isBlank()) {
            List<String> allowedRegions = Arrays.stream(declaredRegions.split(","))
                    .map(String::trim)
                    .map(String::toUpperCase)
                    .toList();
            if (!allowedRegions.contains("GLOBAL") && !allowedRegions.contains(regionToCheck)) {
                riskScore += 35;
                String msg = "Traffic detected from an unexpected region (" + regionToCheck + "), outside declared regions (" + declaredRegions + ").";
                anomalies.add(msg);
                draftAnomalies.add(new RiskAnomalyDetail(
                        "UNEXPECTED_REGION",
                        "Unexpected Geographical Region",
                        msg,
                        "",
                        null,
                        null,
                        "region",
                        null,
                        35
                ));
            }
        }

        // B. Severity-Based Velocity Spike Scoring vs Declared Expected Peak
        Integer declaredPeak = apiKey.getExpectedPeakPerMinute();
        if (declaredPeak != null && declaredPeak > 0) {
            double ratio = (double) currentCount / declaredPeak;
            double roundedRatio = Math.round(ratio * 10.0) / 10.0;
            int velocityPoints = 0;
            if (ratio > 5.0) {
                velocityPoints = 70;
            } else if (ratio > 3.0) {
                velocityPoints = 45;
            } else if (ratio > 1.5) {
                velocityPoints = 25;
            }
            if (velocityPoints > 0) {
                riskScore += velocityPoints;
                String msg = String.format(Locale.ROOT,
                        "Observed request rate (%d req/min) exceeded expected peak (%d req/min) by %.1fx.",
                        currentCount, declaredPeak, roundedRatio);
                anomalies.add(msg);
                draftAnomalies.add(new RiskAnomalyDetail(
                        "VELOCITY_SPIKE",
                        "Traffic Velocity Spike",
                        msg,
                        "",
                        (long) declaredPeak,
                        (long) currentCount,
                        "req/min",
                        roundedRatio,
                        velocityPoints
                ));
            }
        }

        // C. Daily Usage Anomaly vs Declared Expected Requests/Day
        Instant startOfToday = now.truncatedTo(ChronoUnit.DAYS);
        long actualDailyCalls = usageLogRepository.countByApiKeyIdAndOccurredAtAfter(apiKey.getId(), startOfToday) + 1;
        Long declaredDaily = apiKey.getExpectedRequestsPerDay();
        if (declaredDaily != null && declaredDaily > 0 && actualDailyCalls > declaredDaily * 2) {
            riskScore += 25;
            double dailyRatio = Math.round(((double) actualDailyCalls / declaredDaily) * 10.0) / 10.0;
            String msg = String.format(Locale.ROOT,
                    "Daily volume (%d requests today) exceeded expected daily baseline (%d/day) by %.1fx.",
                    actualDailyCalls, declaredDaily, dailyRatio);
            anomalies.add(msg);
            draftAnomalies.add(new RiskAnomalyDetail(
                    "DAILY_USAGE_ANOMALY",
                    "Daily Volume Baseline Exceeded",
                    msg,
                    "",
                    declaredDaily,
                    actualDailyCalls,
                    "req/day",
                    dailyRatio,
                    25
            ));
        }

        riskScore = Math.min(100, Math.max(0, riskScore));

        int configuredRateLimit = (apiKey.getRateLimitPerMinute() != null && apiKey.getRateLimitPerMinute() > 0)
                ? apiKey.getRateLimitPerMinute()
                : 60;

        // 6. System-Controlled Severity-Based Mitigation Policy (no developer override)
        String mitigationAction = resolveSystemMitigationAction(riskScore);
        int throttledLimit = Math.min(10, configuredRateLimit);
        String impactText = switch (mitigationAction) {
            case "AUTO_SUSPEND" -> "API key has been automatically suspended; all subsequent API access is blocked until authorized reactivation.";
            case "THROTTLE" -> "Effective API rate limit has been temporarily restricted to " + throttledLimit + " req/min.";
            case "ALERT_ONLY" -> "API requests remain permitted while suspicious activity is recorded in the security timeline.";
            default -> "Normal API access continues under standard rate limits.";
        };

        List<RiskAnomalyDetail> anomalyDetails = draftAnomalies.stream()
                .map(d -> new RiskAnomalyDetail(
                        d.code(), d.title(), d.reason(), impactText,
                        d.expectedValue(), d.observedValue(), d.unit(), d.multiplier(), d.points()
                ))
                .toList();
        String anomaliesJson = serializeAnomalies(anomalyDetails);

        apiKey.setBehavioralRiskScore(riskScore);
        apiKey.setLastObservedRegion(regionToCheck);
        apiKey.setLastRiskAnomalies(anomaliesJson);
        apiKey.setLastEvaluatedAt(now);
        apiKey.setLastEvaluatedRpm(currentCount);
        apiKey.setLastEvaluatedDailyCount(actualDailyCalls);
        apiKey.setRiskAction(mitigationAction);

        if ("AUTO_SUSPEND".equals(mitigationAction)) {
            apiKey.setStatus(ApiKeyStatus.SUSPENDED);
            keyStatePersistenceService.persistKeyState(
                    apiKey.getId(),
                    ApiKeyStatus.SUSPENDED,
                    currentCount,
                    apiKey.getCurrentWindowStart(),
                    now,
                    riskScore,
                    mitigationAction,
                    regionToCheck,
                    anomaliesJson,
                    now,
                    currentCount,
                    actualDailyCalls
            );
            keyStatePersistenceService.recordSecurityAudit(
                    apiKey,
                    "KEY_AUTO_SUSPENDED",
                    "Automated suspension triggered due to critical traffic anomalies: " + String.join(" ", anomalies),
                    riskScore
            );
            log.warn("API key {} automatically SUSPENDED due to critical risk score {}. Anomalies: {}", apiKey.getId(), riskScore, anomalies);
            return EnforcementResult.denied(403, "KEY_AUTO_SUSPENDED",
                    "Access blocked: this API key was automatically suspended due to abnormal traffic or security policy violations.",
                    riskScore, mitigationAction, 0, anomalies);
        }

        if ("THROTTLE".equals(mitigationAction)) {
            if (currentCount > throttledLimit) {
                keyStatePersistenceService.persistKeyState(
                        apiKey.getId(),
                        null,
                        currentCount,
                        apiKey.getCurrentWindowStart(),
                        now,
                        riskScore,
                        mitigationAction,
                        regionToCheck,
                        anomaliesJson,
                        now,
                        currentCount,
                        actualDailyCalls
                );
                keyStatePersistenceService.recordSecurityAudit(
                        apiKey,
                        "KEY_THROTTLED",
                        "Traffic throttled to " + throttledLimit + " req/min (" + currentCount + " req/min observed): " + String.join(" ", anomalies),
                        riskScore
                );
                log.warn("API key {} THROTTLED due to elevated risk score {} (count: {}, throttled limit: {} rpm)",
                        apiKey.getId(), riskScore, currentCount, throttledLimit);
                return EnforcementResult.denied(429, "THROTTLED_HIGH_RISK",
                        "Request throttled to an effective limit of " + throttledLimit + " req/min due to unusual traffic volume.",
                        riskScore, mitigationAction, throttledLimit, anomalies);
            }
            keyStatePersistenceService.recordSecurityAudit(
                    apiKey,
                    "KEY_THROTTLED",
                    "Effective limit restricted to " + throttledLimit + " req/min due to elevated traffic: " + String.join(" ", anomalies),
                    riskScore
            );
            log.warn("API key {} under THROTTLE policy (score: {}, count: {}/{} rpm). Anomalies: {}",
                    apiKey.getId(), riskScore, currentCount, throttledLimit, anomalies);
        } else if ("ALERT_ONLY".equals(mitigationAction)) {
            keyStatePersistenceService.recordSecurityAudit(
                    apiKey,
                    "RISK_ALERT_TRIGGERED",
                    "Moderate anomaly alert recorded while permitting traffic: " + String.join(" ", anomalies),
                    riskScore
            );
            log.warn("ALERT: Suspicious activity detected for API key {} (score: {}, action ALERT_ONLY). Anomalies: {}", apiKey.getId(), riskScore, anomalies);
        }

        int effectiveLimit = "THROTTLE".equals(mitigationAction) ? throttledLimit : configuredRateLimit;

        // 7. Standard Rate Limit Check
        if (currentCount > configuredRateLimit) {
            keyStatePersistenceService.persistKeyState(
                    apiKey.getId(),
                    null,
                    currentCount,
                    apiKey.getCurrentWindowStart(),
                    now,
                    riskScore,
                    mitigationAction,
                    regionToCheck,
                    anomaliesJson,
                    now,
                    currentCount,
                    actualDailyCalls
            );
            return EnforcementResult.denied(429, "TOO_MANY_REQUESTS",
                    "Rate limit exceeded (" + configuredRateLimit + " requests/min).",
                    riskScore, mitigationAction, configuredRateLimit, anomalies);
        }

        keyStatePersistenceService.persistKeyState(
                apiKey.getId(),
                null,
                currentCount,
                apiKey.getCurrentWindowStart(),
                now,
                riskScore,
                mitigationAction,
                regionToCheck,
                anomaliesJson,
                now,
                currentCount,
                actualDailyCalls
        );
        return EnforcementResult.ok(riskScore, mitigationAction, effectiveLimit, anomalies);
    }

    private String serializeAnomalies(List<RiskAnomalyDetail> details) {
        if (details == null || details.isEmpty()) {
            return "[]";
        }
        try {
            return objectMapper.writeValueAsString(details);
        } catch (Exception e) {
            return "[]";
        }
    }

    private List<String> parseRestrictions(String restrictionsStr) {
        if (restrictionsStr == null || restrictionsStr.isBlank()) {
            return Collections.emptyList();
        }
        if (restrictionsStr.trim().startsWith("[")) {
            try {
                return objectMapper.readValue(restrictionsStr, new TypeReference<List<String>>() {});
            } catch (Exception ignored) {}
        }
        return Arrays.stream(restrictionsStr.split(","))
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .toList();
    }

    private boolean isIpPermitted(String clientIp, List<String> allowlist) {
        if (clientIp == null || clientIp.isBlank()) {
            return false;
        }
        String cleanIp = clientIp.trim();
        if (cleanIp.equals("0:0:0:0:0:0:0:1") || cleanIp.equals("::1")) {
            cleanIp = "127.0.0.1";
        }

        for (String allowed : allowlist) {
            String entry = allowed.trim();
            if (entry.equals("0.0.0.0/0") || entry.equals("*")) {
                return true;
            }
            if (entry.equalsIgnoreCase(cleanIp) || (cleanIp.equals("127.0.0.1") && (entry.equals("localhost") || entry.equals("127.0.0.1")))) {
                return true;
            }
            if (entry.contains("/") && matchCidr(cleanIp, entry)) {
                return true;
            }
        }
        return false;
    }

    private boolean matchCidr(String ip, String cidr) {
        try {
            String[] parts = cidr.split("/");
            if (parts.length != 2) return false;
            InetAddress ipAddr = InetAddress.getByName(ip);
            InetAddress subnetAddr = InetAddress.getByName(parts[0]);
            int prefix = Integer.parseInt(parts[1]);

            byte[] ipBytes = ipAddr.getAddress();
            byte[] subnetBytes = subnetAddr.getAddress();
            if (ipBytes.length != subnetBytes.length) return false;

            int bytesToCheck = prefix / 8;
            int remainingBits = prefix % 8;

            for (int i = 0; i < bytesToCheck; i++) {
                if (ipBytes[i] != subnetBytes[i]) return false;
            }
            if (remainingBits > 0 && bytesToCheck < ipBytes.length) {
                int mask = 0xFF << (8 - remainingBits);
                if ((ipBytes[bytesToCheck] & mask) != (subnetBytes[bytesToCheck] & mask)) {
                    return false;
                }
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean isOriginPermitted(String origin, List<String> allowedOrigins) {
        if (origin == null || origin.isBlank()) {
            return false;
        }
        String lowerOrigin = origin.toLowerCase().trim();
        for (String allowed : allowedOrigins) {
            String lowerAllowed = allowed.toLowerCase().trim();
            if (lowerAllowed.equals("*") || lowerOrigin.equals(lowerAllowed) || lowerOrigin.endsWith("." + lowerAllowed) || lowerOrigin.contains(lowerAllowed)) {
                return true;
            }
        }
        return false;
    }

    private boolean isAppIdPermitted(String appId, List<String> allowedAppIds) {
        if (appId == null || appId.isBlank()) {
            return false;
        }
        String cleanAppId = appId.trim();
        for (String allowed : allowedAppIds) {
            String entry = allowed.trim();
            if (entry.equals("*") || entry.equalsIgnoreCase(cleanAppId)) {
                return true;
            }
        }
        return false;
    }

    private boolean isEndpointPermitted(String targetPath, String method, String allowedEndpointsJson) {
        if (allowedEndpointsJson == null || allowedEndpointsJson.isBlank() || allowedEndpointsJson.equals("*")) {
            return true;
        }
        try {
            List<DeclaredEndpointPermission> permissions = objectMapper.readValue(
                    allowedEndpointsJson,
                    new TypeReference<List<DeclaredEndpointPermission>>() {}
            );
            if (permissions.isEmpty()) {
                return true;
            }
            return isEndpointPermittedInList(targetPath, method, permissions);
        } catch (Exception e) {
            return true;
        }
    }

    private boolean isEndpointPermittedInList(String targetPath, String method, List<DeclaredEndpointPermission> permissions) {
        for (DeclaredEndpointPermission perm : permissions) {
            if (matchesPath(targetPath, perm.endpoint())) {
                if (perm.methods() == null || perm.methods().isEmpty()) {
                    return true;
                }
                if (method == null || perm.methods().stream().anyMatch(m -> m.equalsIgnoreCase(method) || m.equalsIgnoreCase("*") || m.equalsIgnoreCase("ALL"))) {
                    return true;
                }
            }
        }
        return false;
    }

    private boolean isRoutePathDeclaredInList(String targetPath, List<DeclaredEndpointPermission> permissions) {
        for (DeclaredEndpointPermission perm : permissions) {
            if (matchesPath(targetPath, perm.endpoint())) {
                return true;
            }
        }
        return false;
    }

    private boolean isRoutePathDeclared(String targetPath, String declaredEndpointsJson) {
        if (declaredEndpointsJson == null || declaredEndpointsJson.isBlank() || declaredEndpointsJson.equals("*")) {
            return true;
        }
        try {
            List<DeclaredEndpointPermission> permissions = objectMapper.readValue(
                    declaredEndpointsJson,
                    new TypeReference<List<DeclaredEndpointPermission>>() {}
            );
            if (permissions.isEmpty()) {
                return true;
            }
            for (DeclaredEndpointPermission perm : permissions) {
                if (matchesPath(targetPath, perm.endpoint())) {
                    return true;
                }
            }
            return false;
        } catch (Exception e) {
            return true;
        }
    }

    private boolean matchesPath(String requestPath, String pattern) {
        if (pattern == null || pattern.equals("*") || pattern.equals("/*")) {
            return true;
        }
        if (requestPath == null || requestPath.isBlank()) {
            return false;
        }
        String cleanReq = requestPath.trim();
        String cleanPat = pattern.trim();
        if (cleanReq.equalsIgnoreCase(cleanPat)) {
            return true;
        }
        if (cleanPat.endsWith("/*")) {
            String prefix = cleanPat.substring(0, cleanPat.length() - 2);
            return cleanReq.startsWith(prefix);
        }

        // Smart route matching: accommodate path prefixes (e.g. /v1/chat/embeddings matching /v1/embeddings or /embeddings)
        String reqLast = extractEndpointKey(cleanReq);
        String patLast = extractEndpointKey(cleanPat);
        if (!reqLast.isEmpty() && reqLast.equalsIgnoreCase(patLast)) {
            return true;
        }

        return cleanReq.startsWith(cleanPat);
    }

    private String extractEndpointKey(String path) {
        if (path == null) return "";
        String[] parts = path.split("/");
        for (int i = parts.length - 1; i >= 0; i--) {
            String p = parts[i].trim().toLowerCase();
            if (!p.isEmpty() && !p.equals("v1") && !p.equals("v2") && !p.equals("api")) {
                return p;
            }
        }
        return "";
    }
}
