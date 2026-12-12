package com.credx.keyforge.service;

import com.credx.keyforge.dto.auditlog.AuditLogResponse;
import com.credx.keyforge.entity.AuditLog;
import com.credx.keyforge.entity.Role;
import com.credx.keyforge.repository.ApiKeyRepository;
import com.credx.keyforge.repository.AuditLogRepository;
import com.credx.keyforge.repository.OrganizationMembershipRepository;
import com.credx.keyforge.repository.ServiceListingRepository;
import com.credx.keyforge.security.AuthenticatedUser;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
@RequiredArgsConstructor
public class AuditLogService {

    private static final String EMPTY_SENTINEL = "__NONE__";

    private static final List<String> DEVELOPER_AUDIT_ACTIONS = List.of(
            "API_KEY_CREATED",
            "API_KEY_REVOKED",
            "API_KEY_ROTATED",
            "API_KEY_REACTIVATED",
            "KEY_AUTO_SUSPENDED",
            "KEY_THROTTLED",
            "RISK_ALERT_TRIGGERED",
            "RATE_LIMIT_APPROVED",
            "RATE_LIMIT_REJECTED"
    );

    private static final List<String> PROVIDER_AUDIT_ACTIONS = List.of(
            "SERVICE_PUBLISHED",
            "SERVICE_DRAFT_SAVED",
            "SERVICE_UPDATED",
            "SERVICE_DEPRECATED",
            "SERVICE_MOVED_TO_DRAFT",
            "SERVICE_DELETED",
            "RATE_LIMIT_APPROVED",
            "RATE_LIMIT_REJECTED",
            "API_KEY_CREATED",
            "API_KEY_REVOKED",
            "API_KEY_ROTATED",
            "API_KEY_REACTIVATED",
            "KEY_AUTO_SUSPENDED",
            "KEY_THROTTLED",
            "RISK_ALERT_TRIGGERED"
    );

    private final AuditLogRepository auditLogRepository;
    private final OrganizationMembershipRepository membershipRepository;
    private final ServiceListingRepository serviceListingRepository;
    private final ApiKeyRepository apiKeyRepository;
    private final OrganizationAccessService accessService;

    public Page<AuditLogResponse> getAuditLogs(AuthenticatedUser current, String organizationId, Pageable pageable) {
        if (current.getRole() == Role.ADMIN) {
            return auditLogRepository.findAllByOrganizationIdOrderByCreatedAtDesc(organizationId, pageable)
                    .map(this::toResponse);
        }

        accessService.requireMembership(current.getUserId(), organizationId);
        if (current.getRole() == Role.PROVIDER) {
            return queryProviderAuditLogs(current.getUserId(), List.of(organizationId), pageable);
        }
        return auditLogRepository.findAllByOrganizationIdAndActionInOrderByCreatedAtDesc(organizationId, DEVELOPER_AUDIT_ACTIONS, pageable)
                .map(this::toResponse);
    }

    public Page<AuditLogResponse> getMyAuditLogs(AuthenticatedUser current, Pageable pageable) {
        if (current.getRole() == Role.ADMIN) {
            return auditLogRepository.findAllByOrderByCreatedAtDesc(pageable)
                    .map(this::toResponse);
        }

        List<String> orgIds = membershipRepository.findAllByUserId(current.getUserId()).stream()
                .map(m -> m.getOrganization().getId())
                .toList();

        if (current.getRole() == Role.PROVIDER) {
            return queryProviderAuditLogs(current.getUserId(), orgIds, pageable);
        }

        Page<AuditLog> page;
        if (!orgIds.isEmpty()) {
            page = auditLogRepository.findForUserAndOrgsByActions(orgIds, current.getUserId(), DEVELOPER_AUDIT_ACTIONS, pageable);
        } else {
            page = auditLogRepository.findAllByActorUserIdAndActionInOrderByCreatedAtDesc(current.getUserId(), DEVELOPER_AUDIT_ACTIONS, pageable);
        }
        return page.map(this::toResponse);
    }

    private Page<AuditLogResponse> queryProviderAuditLogs(String providerUserId, List<String> orgIds, Pageable pageable) {
        List<String> safeOrgIds = orgIds == null || orgIds.isEmpty() ? List.of(EMPTY_SENTINEL) : orgIds;
        List<String> serviceIds = serviceListingRepository.findIdsByProviderUserId(providerUserId);
        List<String> safeServiceIds = serviceIds.isEmpty() ? List.of(EMPTY_SENTINEL) : serviceIds;
        List<String> apiKeyIds = apiKeyRepository.findIdsByProviderUserId(providerUserId);
        List<String> safeApiKeyIds = apiKeyIds.isEmpty() ? List.of(EMPTY_SENTINEL) : apiKeyIds;

        return auditLogRepository.findForProvider(
                safeOrgIds,
                providerUserId,
                safeServiceIds,
                safeApiKeyIds,
                PROVIDER_AUDIT_ACTIONS,
                pageable
        ).map(this::toResponse);
    }

    private AuditLogResponse toResponse(AuditLog log) {
        return new AuditLogResponse(
                log.getId(),
                log.getOrganizationId(),
                log.getActorUserId(),
                log.getActorEmail(),
                log.getAction(),
                log.getTargetType(),
                log.getTargetId(),
                log.getDetails(),
                log.getCreatedAt()
        );
    }
}
