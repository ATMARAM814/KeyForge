package com.credx.keyforge.service;

import com.credx.keyforge.entity.ApiKey;
import com.credx.keyforge.entity.ApiKeyStatus;
import com.credx.keyforge.entity.AuditLog;
import com.credx.keyforge.repository.ApiKeyRepository;
import com.credx.keyforge.repository.AuditLogRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/**
 * Commits API key status transitions, window counters, risk scores, and security
 * audit logs in an independent transaction so they persist permanently even when
 * the triggering API request is rejected by the gateway.
 */
@Service
@RequiredArgsConstructor
public class ApiKeyStatePersistenceService {

    private final ApiKeyRepository apiKeyRepository;
    private final AuditLogRepository auditLogRepository;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void persistKeyState(
            String keyId,
            ApiKeyStatus status,
            Integer currentWindowCount,
            Instant currentWindowStart,
            Instant lastUsedAt,
            Integer behavioralRiskScore
    ) {
        persistKeyState(keyId, status, currentWindowCount, currentWindowStart, lastUsedAt, behavioralRiskScore, null);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void persistKeyState(
            String keyId,
            ApiKeyStatus status,
            Integer currentWindowCount,
            Instant currentWindowStart,
            Instant lastUsedAt,
            Integer behavioralRiskScore,
            String riskAction
    ) {
        persistKeyState(keyId, status, currentWindowCount, currentWindowStart, lastUsedAt,
                behavioralRiskScore, riskAction, null, null, null);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void persistKeyState(
            String keyId,
            ApiKeyStatus status,
            Integer currentWindowCount,
            Instant currentWindowStart,
            Instant lastUsedAt,
            Integer behavioralRiskScore,
            String riskAction,
            String lastObservedRegion,
            String lastRiskAnomalies,
            Instant lastEvaluatedAt
    ) {
        persistKeyState(keyId, status, currentWindowCount, currentWindowStart, lastUsedAt,
                behavioralRiskScore, riskAction, lastObservedRegion, lastRiskAnomalies, lastEvaluatedAt, null, null);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void persistKeyState(
            String keyId,
            ApiKeyStatus status,
            Integer currentWindowCount,
            Instant currentWindowStart,
            Instant lastUsedAt,
            Integer behavioralRiskScore,
            String riskAction,
            String lastObservedRegion,
            String lastRiskAnomalies,
            Instant lastEvaluatedAt,
            Integer lastEvaluatedRpm,
            Long lastEvaluatedDailyCount
    ) {
        apiKeyRepository.findById(keyId).ifPresent(managed -> {
            if (status != null) {
                managed.setStatus(status);
            }
            if (currentWindowCount != null) {
                managed.setCurrentWindowCount(currentWindowCount);
            }
            if (currentWindowStart != null) {
                managed.setCurrentWindowStart(currentWindowStart);
            }
            if (lastUsedAt != null) {
                managed.setLastUsedAt(lastUsedAt);
            }
            if (behavioralRiskScore != null) {
                managed.setBehavioralRiskScore(behavioralRiskScore);
            }
            if (riskAction != null && !riskAction.isBlank()) {
                managed.setRiskAction(riskAction);
            }
            if (lastObservedRegion != null && !lastObservedRegion.isBlank()) {
                managed.setLastObservedRegion(lastObservedRegion);
            }
            if (lastRiskAnomalies != null) {
                managed.setLastRiskAnomalies(lastRiskAnomalies);
            }
            if (lastEvaluatedAt != null) {
                managed.setLastEvaluatedAt(lastEvaluatedAt);
            }
            if (lastEvaluatedRpm != null) {
                managed.setLastEvaluatedRpm(lastEvaluatedRpm);
            }
            if (lastEvaluatedDailyCount != null) {
                managed.setLastEvaluatedDailyCount(lastEvaluatedDailyCount);
            }
            apiKeyRepository.save(managed);
        });
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordSecurityAudit(ApiKey apiKey, String action, String details) {
        recordSecurityAudit(apiKey, action, details, apiKey != null ? apiKey.getBehavioralRiskScore() : null);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordSecurityAudit(ApiKey apiKey, String action, String details, Integer riskScore) {
        String orgId = (apiKey.getProject() != null && apiKey.getProject().getOrganization() != null)
                ? apiKey.getProject().getOrganization().getId()
                : "gateway";
        String actorEmail = apiKey.getOwnerEmail() != null && !apiKey.getOwnerEmail().isBlank()
                ? apiKey.getOwnerEmail()
                : "gateway@keyforge";

        auditLogRepository.save(AuditLog.builder()
                .organizationId(orgId)
                .actorUserId("gateway-policy-engine")
                .actorEmail(actorEmail)
                .action(action)
                .targetType("API_KEY")
                .targetId(apiKey.getId())
                .details(details)
                .riskScore(riskScore)
                .build());
    }
}
