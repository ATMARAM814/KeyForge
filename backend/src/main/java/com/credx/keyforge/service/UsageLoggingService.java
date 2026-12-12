package com.credx.keyforge.service;

import com.credx.keyforge.entity.ApiKey;
import com.credx.keyforge.entity.ApiKeyUsageLog;
import com.credx.keyforge.repository.ApiKeyUsageLogRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

import lombok.extern.slf4j.Slf4j;

import com.credx.keyforge.repository.ApiKeyRepository;
import com.credx.keyforge.repository.OrganizationMembershipRepository;

@Service
@RequiredArgsConstructor
@Slf4j
public class UsageLoggingService {

    private final ApiKeyUsageLogRepository usageLogRepository;
    private final ApiKeyRepository apiKeyRepository;
    private final OrganizationMembershipRepository membershipRepository;
    private final DashboardSseService dashboardSseService;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordUsage(ApiKey apiKey, String endpoint, String httpMethod, int statusCode, long responseTimeMs) {
        ApiKeyUsageLog usageLog = ApiKeyUsageLog.builder()
                .apiKey(apiKey)
                .endpoint(endpoint)
                .httpMethod(httpMethod)
                .statusCode(statusCode)
                .responseTimeMs(responseTimeMs)
                .occurredAt(Instant.now())
                .build();
        usageLogRepository.save(usageLog);

        try {
            apiKeyRepository.findWithOrgDetailsById(apiKey.getId()).ifPresent(key -> {
                if (key.getProject() != null && key.getProject().getOrganization() != null) {
                    String orgId = key.getProject().getOrganization().getId();
                    String ownerId = key.getProject().getOrganization().getOwner().getId();
                    dashboardSseService.notifyUsageEvent(orgId, ownerId);
                }
                if (key.getServiceListing() != null && key.getServiceListing().getProviderUserId() != null) {
                    String providerUserId = key.getServiceListing().getProviderUserId();
                    membershipRepository.findAllByUserId(providerUserId).stream()
                            .findFirst()
                            .ifPresent(m -> dashboardSseService.notifyUsageEvent(m.getOrganization().getId(), providerUserId));
                }
            });
        } catch (Exception e) {
            log.warn("Could not broadcast SSE event: {}", e.getMessage());
        }
    }
}
