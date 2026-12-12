package com.credx.keyforge;

import com.credx.keyforge.dto.marketplace.ProviderIssuedKeyInspectResponse;
import com.credx.keyforge.dto.marketplace.ProviderIssuedKeyResponse;
import com.credx.keyforge.entity.*;
import com.credx.keyforge.exception.ForbiddenOperationException;
import com.credx.keyforge.repository.*;
import com.credx.keyforge.security.AuthenticatedUser;
import com.credx.keyforge.security.CurrentUserProvider;
import com.credx.keyforge.service.*;
import com.credx.keyforge.util.ApiKeyGenerator;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class ProviderAuditAndIssuedKeysUnitTest {

    @Test
    void providerAuditLogsIncludeEditsDeprecationsAndIssuedKeys() {
        AuditLogRepository auditRepo = mock(AuditLogRepository.class);
        OrganizationMembershipRepository membershipRepo = mock(OrganizationMembershipRepository.class);
        ServiceListingRepository serviceRepo = mock(ServiceListingRepository.class);
        ApiKeyRepository apiKeyRepo = mock(ApiKeyRepository.class);
        OrganizationAccessService accessService = mock(OrganizationAccessService.class);

        AuditLogService auditLogService = new AuditLogService(
                auditRepo, membershipRepo, serviceRepo, apiKeyRepo, accessService
        );

        AuthenticatedUser provider = new AuthenticatedUser("prov-1", "provider@providerlabs.in", Role.PROVIDER);
        when(serviceRepo.findIdsByProviderUserId("prov-1")).thenReturn(List.of("svc-1"));
        when(apiKeyRepo.findIdsByProviderUserId("prov-1")).thenReturn(List.of("key-1"));

        AuditLog deprecatedLog = AuditLog.builder()
                .id("log-1")
                .organizationId("provider-org")
                .actorUserId("prov-1")
                .actorEmail("provider@providerlabs.in")
                .action("SERVICE_DEPRECATED")
                .targetType("SERVICE")
                .targetId("svc-1")
                .details("Service 'KeyForge Test API' status changed from PUBLISHED to DEPRECATED")
                .createdAt(Instant.now())
                .build();

        AuditLog editedLog = AuditLog.builder()
                .id("log-2")
                .organizationId("org-prov-1")
                .actorUserId("prov-1")
                .actorEmail("provider@providerlabs.in")
                .action("SERVICE_UPDATED")
                .targetType("SERVICE")
                .targetId("svc-1")
                .details("Updated service 'KeyForge Test API' — modified: endpoint URL, pricing")
                .createdAt(Instant.now())
                .build();

        when(auditRepo.findForProvider(
                eq(List.of("org-prov-1")),
                eq("prov-1"),
                eq(List.of("svc-1")),
                eq(List.of("key-1")),
                anyCollection(),
                any()
        )).thenAnswer(inv -> {
            Collection<String> actions = inv.getArgument(4);
            assertTrue(actions.contains("SERVICE_UPDATED"));
            assertTrue(actions.contains("SERVICE_DEPRECATED"));
            assertTrue(actions.contains("SERVICE_DRAFT_SAVED"));
            assertTrue(actions.contains("SERVICE_MOVED_TO_DRAFT"));
            assertTrue(actions.contains("KEY_AUTO_SUSPENDED"));
            return new PageImpl<>(List.of(deprecatedLog, editedLog));
        });

        var page = auditLogService.getAuditLogs(provider, "org-prov-1", PageRequest.of(0, 20));
        assertEquals(2, page.getTotalElements());
        assertEquals("SERVICE_DEPRECATED", page.getContent().get(0).action());
        assertEquals("SERVICE_UPDATED", page.getContent().get(1).action());
        verify(accessService).requireMembership("prov-1", "org-prov-1");
    }

    @Test
    void providerIssuedKeysIncludeIssuerCompanyAndServiceMetadata() {
        ServiceListingRepository serviceRepo = mock(ServiceListingRepository.class);
        CurrentUserProvider currentUserProvider = mock(CurrentUserProvider.class);
        UserRepository userRepo = mock(UserRepository.class);
        OrganizationRepository orgRepo = mock(OrganizationRepository.class);
        OrganizationMembershipRepository membershipRepo = mock(OrganizationMembershipRepository.class);
        ProjectRepository projectRepo = mock(ProjectRepository.class);
        ApiKeyRepository apiKeyRepo = mock(ApiKeyRepository.class);
        ApiKeyGenerator keyGenerator = mock(ApiKeyGenerator.class);
        ApiKeyValidationService validationService = mock(ApiKeyValidationService.class);
        GatewayEnforcementService gatewayEnforcementService = mock(GatewayEnforcementService.class);
        UsageLoggingService usageLoggingService = mock(UsageLoggingService.class);
        ApiKeyUsageLogRepository usageLogRepo = mock(ApiKeyUsageLogRepository.class);
        AuditLogRepository auditRepo = mock(AuditLogRepository.class);
        CredentialEncryptionService encryptionService = mock(CredentialEncryptionService.class);

        ServiceListingService serviceListingService = new ServiceListingService(
                serviceRepo, currentUserProvider, userRepo, orgRepo, membershipRepo,
                projectRepo, apiKeyRepo, keyGenerator, validationService,
                gatewayEnforcementService, usageLoggingService, usageLogRepo, auditRepo,
                encryptionService, new ObjectMapper()
        );

        AuthenticatedUser provider = new AuthenticatedUser("prov-1", "provider@providerlabs.in", Role.PROVIDER);
        when(currentUserProvider.get()).thenReturn(provider);

        User devUser = User.builder()
                .id("dev-1")
                .fullName("Sumit Ghode")
                .email("sumitghode@gmail.com")
                .role(Role.DEVELOPER)
                .build();
        Organization devOrg = Organization.builder()
                .id("org-dev-1")
                .name("Sumit Ghode's Workspace")
                .slug("sumit-workspace")
                .owner(devUser)
                .build();
        Project devProject = Project.builder()
                .id("proj-1")
                .name("Marketplace Subscriptions (STAGING)")
                .environment(Environment.STAGING)
                .organization(devOrg)
                .build();
        ServiceListing listing = ServiceListing.builder()
                .id("svc-1")
                .name("Whisper v3 Audio API")
                .category(ServiceCategory.SPEECH)
                .status(ServiceStatus.PUBLISHED)
                .providerUserId("prov-1")
                .providerName("Provider Labs")
                .endpointUrl("https://api.example.com/v1/audio")
                .description("Speech API")
                .build();
        ApiKey issuedKey = ApiKey.builder()
                .id("key-1")
                .name("Audio App Key")
                .keyPrefix("kf_test_abc1")
                .hashedKey("hash")
                .status(ApiKeyStatus.ACTIVE)
                .clientType("SERVER")
                .ownerEmail("ops@sumit.dev")
                .rateLimitPerMinute(120)
                .behavioralRiskScore(15)
                .riskAction("THROTTLE")
                .project(devProject)
                .serviceListing(listing)
                .scopes(List.of(Scope.READ_ANALYTICS))
                .createdAt(Instant.now())
                .build();

        when(apiKeyRepo.findAllIssuedKeysForProvider("prov-1")).thenReturn(List.of(issuedKey));

        List<ProviderIssuedKeyResponse> results = serviceListingService.getProviderIssuedKeys();
        assertEquals(1, results.size());
        ProviderIssuedKeyResponse item = results.get(0);
        assertEquals("Sumit Ghode", item.issuerName());
        assertEquals("sumitghode@gmail.com", item.issuerEmail());
        assertEquals("ops@sumit.dev", item.ownerContactEmail());
        assertEquals("Sumit Ghode's Workspace", item.organizationName());
        assertEquals("Whisper v3 Audio API", item.serviceName());
        assertEquals("Audio App Key", item.keyName());
        assertEquals("kf_test_abc1", item.keyPrefix());
        assertEquals(Environment.STAGING, item.environment());
        assertEquals(15, item.behavioralRiskScore());

        // Verify behavioral risk inspect details & RBAC (including preserved assessment traffic after 60s reset)
        issuedKey.setBehavioralRiskScore(55);
        issuedKey.setRiskAction("THROTTLE");
        issuedKey.setExpectedRequestsPerDay(5000L);
        issuedKey.setExpectedPeakPerMinute(10);
        issuedKey.setCurrentWindowCount(35);
        issuedKey.setCurrentWindowStart(Instant.now().minusSeconds(120)); // window reset (>60s ago)
        issuedKey.setLastEvaluatedRpm(35); // preserved assessment traffic!
        issuedKey.setLastEvaluatedDailyCount(64L);
        issuedKey.setTypicalRegions("US");
        issuedKey.setLastObservedRegion("UNKNOWN");
        issuedKey.setLastEvaluatedAt(Instant.now().minusSeconds(90));
        issuedKey.setLastRiskAnomalies("[{\"code\":\"VELOCITY_SPIKE\",\"title\":\"Traffic Velocity Spike\",\"reason\":\"Observed request rate exceeded peak baseline.\",\"impact\":\"Traffic restricted.\",\"expectedValue\":10,\"observedValue\":35,\"unit\":\"req/min\",\"multiplier\":3.5,\"points\":45}]");

        when(apiKeyRepo.findWithOrgDetailsById("key-1")).thenReturn(Optional.of(issuedKey));
        when(usageLogRepo.countByApiKeyIdAndOccurredAtAfter(eq("key-1"), any())).thenReturn(64L);
        when(auditRepo.findTop25ByTargetTypeAndTargetIdAndActionInOrderByCreatedAtDesc(eq("API_KEY"), eq("key-1"), anyCollection()))
                .thenReturn(List.of(AuditLog.builder()
                        .id("evt-1")
                        .action("KEY_THROTTLED")
                        .riskScore(55)
                        .details("Traffic throttled to 10 req/min")
                        .createdAt(Instant.now().minusSeconds(30))
                        .build()));

        ProviderIssuedKeyInspectResponse inspect = serviceListingService.inspectProviderIssuedKey("key-1");
        assertEquals(55, inspect.behavioralRiskScore());
        assertEquals("High", inspect.riskSeverity());
        assertEquals("THROTTLE", inspect.mitigationAction());
        assertEquals(64L, inspect.actualDailyRequests());
        assertEquals(0, inspect.currentLiveRpm());
        assertEquals(35, inspect.latestEvaluatedRpm());
        assertEquals(120, inspect.originalRateLimitPerMinute());
        assertEquals(10, inspect.effectiveRateLimitPerMinute());
        assertEquals(1, inspect.detectedAnomalies().size());
        assertEquals(3.5, inspect.detectedAnomalies().get(0).multiplier());
        assertEquals(1, inspect.securityEvents().size());
        assertEquals("KEY_THROTTLED", inspect.securityEvents().get(0).eventCode());
        assertEquals(55, inspect.securityEvents().get(0).riskScore());

        // Developer view strips behavioral risk score & risk action
        var devView = com.credx.keyforge.dto.apikey.ApiKeyResponse.forDeveloper(issuedKey);
        assertNull(devView.behavioralRiskScore());
        assertNull(devView.riskAction());

        // Developer and unrelated provider must be forbidden from inspecting behavioral risk
        when(currentUserProvider.get()).thenReturn(new AuthenticatedUser("dev-1", "sumitghode@gmail.com", Role.DEVELOPER));
        assertThrows(ForbiddenOperationException.class, () -> serviceListingService.inspectProviderIssuedKey("key-1"));

        when(currentUserProvider.get()).thenReturn(new AuthenticatedUser("other-prov", "other@corp.com", Role.PROVIDER));
        assertThrows(ForbiddenOperationException.class, () -> serviceListingService.inspectProviderIssuedKey("key-1"));
    }

    @Test
    void usageAnalyticsSupportsProviderMetricsAndAccurateTodaySummary() {
        ApiKeyUsageLogRepository usageRepo = mock(ApiKeyUsageLogRepository.class);
        ApiKeyRepository apiKeyRepo = mock(ApiKeyRepository.class);
        ProjectRepository projectRepo = mock(ProjectRepository.class);
        OrganizationRepository orgRepo = mock(OrganizationRepository.class);
        ServiceListingRepository serviceRepo = mock(ServiceListingRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        OrganizationAccessService accessService = mock(OrganizationAccessService.class);

        UsageAnalyticsService analytics = new UsageAnalyticsService(
                usageRepo, apiKeyRepo, projectRepo, orgRepo, serviceRepo, userRepo, accessService
        );

        when(userRepo.findById("prov-1")).thenReturn(Optional.of(User.builder().id("prov-1").role(Role.PROVIDER).build()));
        when(usageRepo.countByProviderUserIdSince(eq("prov-1"), any())).thenReturn(64L);
        when(usageRepo.countByProviderUserIdSinceAndStatusCodeGreaterThanEqual(eq("prov-1"), any(), eq(400))).thenReturn(2L);
        when(usageRepo.avgLatencyByProviderUserIdSince(eq("prov-1"), any())).thenReturn(69.4);
        when(apiKeyRepo.findAllIssuedKeysForProvider("prov-1")).thenReturn(List.of(
                ApiKey.builder().id("k1").status(ApiKeyStatus.ACTIVE).build(),
                ApiKey.builder().id("k2").status(ApiKeyStatus.SUSPENDED).build()
        ));
        when(serviceRepo.findByProviderUserIdOrderByCreatedAtDesc("prov-1")).thenReturn(List.of(
                ServiceListing.builder().id("s1").build()
        ));

        var stats = analytics.getDashboardStats("prov-1", "org-prov");
        assertEquals(64L, stats.totalApiCallsToday());
        assertEquals(1L, stats.activeKeyCount());
        assertEquals(3.13, stats.errorRatePercent());
        assertEquals(1L, stats.totalProjects());

        var summary = analytics.getUsageCallsSummary("prov-1", "org-prov", true);
        assertEquals(64L, summary.totalCalls());
        assertEquals(62L, summary.successfulCalls());
        assertEquals(2L, summary.failedCalls());
        assertEquals(69L, summary.avgLatencyMs());
    }

    @Test
    void platformAdminIsReadOnlyAndCannotApproveRateLimitsChangeServiceStatusOrReactivateKeys() {
        ServiceListingRepository serviceRepo = mock(ServiceListingRepository.class);
        CurrentUserProvider currentUserProvider = mock(CurrentUserProvider.class);
        UserRepository userRepo = mock(UserRepository.class);
        OrganizationRepository orgRepo = mock(OrganizationRepository.class);
        OrganizationMembershipRepository membershipRepo = mock(OrganizationMembershipRepository.class);
        ProjectRepository projectRepo = mock(ProjectRepository.class);
        ApiKeyRepository apiKeyRepo = mock(ApiKeyRepository.class);
        ApiKeyGenerator keyGenerator = mock(ApiKeyGenerator.class);
        ApiKeyValidationService validationService = mock(ApiKeyValidationService.class);
        GatewayEnforcementService gatewayEnforcementService = mock(GatewayEnforcementService.class);
        UsageLoggingService usageLoggingService = mock(UsageLoggingService.class);
        ApiKeyUsageLogRepository usageLogRepo = mock(ApiKeyUsageLogRepository.class);
        AuditLogRepository auditRepo = mock(AuditLogRepository.class);
        CredentialEncryptionService encryptionService = mock(CredentialEncryptionService.class);

        ServiceListingService serviceListingService = new ServiceListingService(
                serviceRepo, currentUserProvider, userRepo, orgRepo, membershipRepo,
                projectRepo, apiKeyRepo, keyGenerator, validationService,
                gatewayEnforcementService, usageLoggingService, usageLogRepo, auditRepo,
                encryptionService, new ObjectMapper()
        );

        AuthenticatedUser admin = new AuthenticatedUser("admin-1", "admin@keyforge.io", Role.ADMIN);
        when(currentUserProvider.get()).thenReturn(admin);

        ServiceListing svc = ServiceListing.builder()
                .id("svc-1")
                .providerUserId("prov-1")
                .providerName("Provider Labs")
                .name("Test Model")
                .status(ServiceStatus.PUBLISHED)
                .build();
        Organization devOrg = Organization.builder().id("org-dev-1").name("Dev Workspace").build();
        Project proj = Project.builder().id("proj-1").name("Default").organization(devOrg).environment(Environment.PRODUCTION).build();
        ApiKey key = ApiKey.builder()
                .id("key-1")
                .name("Suspended Key")
                .status(ApiKeyStatus.SUSPENDED)
                .serviceListing(svc)
                .project(proj)
                .build();

        when(serviceRepo.findById("svc-1")).thenReturn(Optional.of(svc));
        when(apiKeyRepo.findById("key-1")).thenReturn(Optional.of(key));

        assertThrows(ForbiddenOperationException.class, () -> serviceListingService.approveRateLimitRequest("key-1"));
        assertThrows(ForbiddenOperationException.class, () -> serviceListingService.rejectRateLimitRequest("key-1"));
        assertThrows(ForbiddenOperationException.class, () -> serviceListingService.updateServiceStatus("svc-1", ServiceStatus.DEPRECATED));
        assertThrows(ForbiddenOperationException.class, () -> serviceListingService.deleteService("svc-1"));

        OrganizationAccessService accessService = mock(OrganizationAccessService.class);
        ApiKeyService apiKeyService = new ApiKeyService(
                apiKeyRepo, projectRepo, keyGenerator, accessService, auditRepo, currentUserProvider
        );
        assertThrows(ForbiddenOperationException.class, () -> apiKeyService.reactivateApiKey("admin-1", "key-1"));
    }
}
