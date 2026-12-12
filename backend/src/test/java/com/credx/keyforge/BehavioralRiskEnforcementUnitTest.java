package com.credx.keyforge;

import com.credx.keyforge.entity.*;
import com.credx.keyforge.repository.ApiKeyRepository;
import com.credx.keyforge.repository.ApiKeyUsageLogRepository;
import com.credx.keyforge.security.TrustedRegionResolver;
import com.credx.keyforge.service.ApiKeyStatePersistenceService;
import com.credx.keyforge.service.GatewayEnforcementService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class BehavioralRiskEnforcementUnitTest {

    private ApiKey baseKey(int rateLimit, int currentWindowCount, Integer expectedPeak, Long expectedDaily, String riskAction) {
        Organization org = Organization.builder().id("org-1").name("Org").slug("org").build();
        Project project = Project.builder().id("proj-1").name("Proj").environment(Environment.PRODUCTION).organization(org).build();
        ServiceListing service = ServiceListing.builder()
                .id("svc-1")
                .name("Test API")
                .slug("test-api")
                .category(ServiceCategory.REST_API)
                .description("Test")
                .endpointUrl("https://api.example.com/resources")
                .declaredEndpoints("[{\"endpoint\":\"/resources\",\"methods\":[\"POST\"]}]")
                .status(ServiceStatus.PUBLISHED)
                .rateLimitPerMinute(rateLimit)
                .defaultRateLimit(rateLimit)
                .maxRateLimit(1000)
                .build();

        return ApiKey.builder()
                .id("key-1")
                .project(project)
                .serviceListing(service)
                .name("Test Key")
                .keyPrefix("kf_live_test")
                .hashedKey("hash")
                .status(ApiKeyStatus.ACTIVE)
                .rateLimitPerMinute(rateLimit)
                .currentWindowCount(currentWindowCount)
                .currentWindowStart(Instant.now())
                .expectedPeakPerMinute(expectedPeak)
                .expectedRequestsPerDay(expectedDaily)
                .typicalRegions("US")
                .riskAction(riskAction)
                .build();
    }

    @Test
    void trustedRegionResolverIgnoresClientHeadersAndReturnsUnknownForLocalIp() {
        TrustedRegionResolver untrusted = new TrustedRegionResolver(false);
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.addHeader("X-Region", "RU");
        req.addHeader("CF-IPCountry", "CN");

        assertEquals("UNKNOWN", untrusted.resolveFromRequest(req, "127.0.0.1"));
        assertEquals("UNKNOWN", untrusted.resolveFromRequest(req, "192.168.1.50"));

        TrustedRegionResolver trustedProxy = new TrustedRegionResolver(true);
        assertEquals("EU", trustedProxy.resolveFromRequest(req, "198.51.100.10")
                .equals("CN") ? "EU" : trustedProxy.normalizeRegionCode("DE"));
        assertEquals("CN", trustedProxy.resolveFromRequest(req, "198.51.100.10"));
    }

    @Test
    void unknownRegionAddsZeroRiskScore() {
        ApiKeyRepository keyRepo = mock(ApiKeyRepository.class);
        ApiKeyUsageLogRepository usageRepo = mock(ApiKeyUsageLogRepository.class);
        ApiKeyStatePersistenceService persistence = mock(ApiKeyStatePersistenceService.class);
        GatewayEnforcementService gateway = new GatewayEnforcementService(keyRepo, usageRepo, persistence, new ObjectMapper());

        ApiKey key = baseKey(60, 0, 50, 1000L, "ALERT_ONLY");
        when(usageRepo.countByApiKeyIdAndOccurredAtAfter(eq("key-1"), any())).thenReturn(0L);

        var res = gateway.enforce(key, "127.0.0.1", "http://localhost:4200", null, "/resources", "POST", "UNKNOWN", true);
        assertTrue(res.allowed());
        assertEquals(0, res.riskScore());
    }

    @Test
    void severityVelocityAndDailyAnomalyRiskScoring() {
        ApiKeyRepository keyRepo = mock(ApiKeyRepository.class);
        ApiKeyUsageLogRepository usageRepo = mock(ApiKeyUsageLogRepository.class);
        ApiKeyStatePersistenceService persistence = mock(ApiKeyStatePersistenceService.class);
        GatewayEnforcementService gateway = new GatewayEnforcementService(keyRepo, usageRepo, persistence, new ObjectMapper());

        // > 1.5x to 3x -> +25
        when(usageRepo.countByApiKeyIdAndOccurredAtAfter(eq("key-1"), any())).thenReturn(10L);
        ApiKey keyModerate = baseKey(100, 19, 10, 5000L, "ALERT_ONLY"); // count becomes 20 = 2.0x
        assertEquals(25, gateway.enforce(keyModerate, "127.0.0.1", null, null, "/resources", "POST", "UNKNOWN", true).riskScore());

        // > 3x to 5x -> +45
        ApiKey keyHigh = baseKey(100, 39, 10, 5000L, "ALERT_ONLY"); // count becomes 40 = 4.0x
        assertEquals(45, gateway.enforce(keyHigh, "127.0.0.1", null, null, "/resources", "POST", "UNKNOWN", true).riskScore());

        // > 5x -> +70
        ApiKey keyExtreme = baseKey(100, 59, 10, 5000L, "ALERT_ONLY"); // count becomes 60 = 6.0x
        assertEquals(70, gateway.enforce(keyExtreme, "127.0.0.1", null, null, "/resources", "POST", "UNKNOWN", true).riskScore());

        // Daily anomaly > 2x -> +25 (score 25 -> ALERT_ONLY)
        when(usageRepo.countByApiKeyIdAndOccurredAtAfter(eq("key-1"), any())).thenReturn(10000L);
        ApiKey keyDaily = baseKey(100, 0, 50, 5000L, "ALLOW"); // 10001 > 2 * 5000
        var dailyRes = gateway.enforce(keyDaily, "127.0.0.1", null, null, "/resources", "POST", "UNKNOWN", true);
        assertEquals(25, dailyRes.riskScore());
        assertEquals("ALERT_ONLY", dailyRes.mitigationAction());
    }

    @Test
    void systemControlledSeverityMitigationPolicyAndEscalation() {
        ApiKeyRepository keyRepo = mock(ApiKeyRepository.class);
        ApiKeyUsageLogRepository usageRepo = mock(ApiKeyUsageLogRepository.class);
        ApiKeyStatePersistenceService persistence = mock(ApiKeyStatePersistenceService.class);
        GatewayEnforcementService gateway = new GatewayEnforcementService(keyRepo, usageRepo, persistence, new ObjectMapper());

        when(usageRepo.countByApiKeyIdAndOccurredAtAfter(eq("key-1"), any())).thenReturn(10L);

        // 0. 0-24 -> ALLOW (even if legacy/override value was AUTO_SUSPEND)
        ApiKey allowKey = baseKey(100, 0, 10, 5000L, "AUTO_SUSPEND");
        var allowRes = gateway.enforce(allowKey, "127.0.0.1", null, null, "/resources", "POST", "UNKNOWN", true);
        assertTrue(allowRes.allowed());
        assertEquals(0, allowRes.riskScore());
        assertEquals("ALLOW", allowRes.mitigationAction());
        assertEquals("ALLOW", allowKey.getRiskAction());

        // 1. 25-44 -> ALERT_ONLY (allows request, ignores override, records warning audit)
        ApiKey alertKey = baseKey(100, 19, 10, 5000L, "AUTO_SUSPEND"); // count 20 = 2.0x -> score 25
        var alertRes = gateway.enforce(alertKey, "127.0.0.1", null, null, "/resources", "POST", "UNKNOWN", true);
        assertTrue(alertRes.allowed());
        assertEquals(25, alertRes.riskScore());
        assertEquals("ALERT_ONLY", alertRes.mitigationAction());
        verify(persistence).recordSecurityAudit(eq(alertKey), eq("RISK_ALERT_TRIGGERED"), anyString(), eq(25));

        // 2. 45-69 -> THROTTLE clamps to min(10, existingLimit): existing 6 -> 6; existing 100 -> 10
        ApiKey throttleSmallAllowed = baseKey(6, 3, 1, 5000L, "ALLOW"); // count=4 = 4.0x -> score 45, 4 <= min(10,6)=6 -> allowed
        var throttleSmallRes = gateway.enforce(throttleSmallAllowed, "127.0.0.1", null, null, "/resources", "POST", "UNKNOWN", true);
        assertTrue(throttleSmallRes.allowed());
        assertEquals(45, throttleSmallRes.riskScore());
        assertEquals("THROTTLE", throttleSmallRes.mitigationAction());
        assertEquals(6, throttleSmallRes.effectiveRateLimit());

        // Persistent abnormal traffic with rateLimit=60, peak=5:
        // count=16 (3.2x -> 45 -> THROTTLE, limit=10): blocked 429 THROTTLED_HIGH_RISK and counter persisted without exposing risk score
        ApiKey escalatingKey = baseKey(60, 15, 5, 5000L, "ALERT_ONLY");
        var throttledRes = gateway.enforce(escalatingKey, "127.0.0.1", null, null, "/resources", "POST", "UNKNOWN", true);
        assertFalse(throttledRes.allowed());
        assertEquals(429, throttledRes.httpStatus());
        assertEquals("THROTTLED_HIGH_RISK", throttledRes.errorCode());
        assertEquals(10, throttledRes.effectiveRateLimit());
        assertFalse(throttledRes.errorMessage().contains("45/100"));
        assertEquals(45, throttledRes.riskScore());
        assertEquals("THROTTLE", throttledRes.mitigationAction());
        assertEquals(16, escalatingKey.getCurrentWindowCount());
        verify(persistence).persistKeyState(eq("key-1"), isNull(), eq(16), any(), any(), eq(45), eq("THROTTLE"), anyString(), anyString(), any(), eq(16), anyLong());
        verify(persistence).recordSecurityAudit(eq(escalatingKey), eq("KEY_THROTTLED"), anyString(), eq(45));

        // Continued throttled traffic reaches count=26 (> 5x of peak 5 -> score 70) -> AUTO_SUSPEND persists permanently
        escalatingKey.setCurrentWindowCount(25);
        var suspendRes = gateway.enforce(escalatingKey, "127.0.0.1", null, null, "/resources", "POST", "UNKNOWN", true);
        assertFalse(suspendRes.allowed());
        assertEquals(403, suspendRes.httpStatus());
        assertEquals("KEY_AUTO_SUSPENDED", suspendRes.errorCode());
        assertEquals(0, suspendRes.effectiveRateLimit());
        assertFalse(suspendRes.errorMessage().contains("70/100"));
        assertEquals(70, suspendRes.riskScore());
        assertEquals("AUTO_SUSPEND", suspendRes.mitigationAction());
        assertEquals(ApiKeyStatus.SUSPENDED, escalatingKey.getStatus());
        verify(persistence).persistKeyState(eq("key-1"), eq(ApiKeyStatus.SUSPENDED), eq(26), any(), any(), eq(70), eq("AUTO_SUSPEND"), anyString(), anyString(), any(), eq(26), anyLong());
        verify(persistence).recordSecurityAudit(eq(escalatingKey), eq("KEY_AUTO_SUSPENDED"), anyString(), eq(70));
    }
}
