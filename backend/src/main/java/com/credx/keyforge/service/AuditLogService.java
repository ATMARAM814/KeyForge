package com.credx.keyforge.service;

import com.credx.keyforge.dto.auditlog.AuditLogResponse;
import com.credx.keyforge.entity.AuditLog;
import com.credx.keyforge.entity.Role;
import com.credx.keyforge.repository.AuditLogRepository;
import com.credx.keyforge.repository.OrganizationMembershipRepository;
import com.credx.keyforge.security.AuthenticatedUser;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
@RequiredArgsConstructor
public class AuditLogService {

    private static final List<String> DEVELOPER_AUDIT_ACTIONS = List.of(
            "API_KEY_CREATED",
            "API_KEY_REVOKED",
            "API_KEY_ROTATED",
            "RATE_LIMIT_APPROVED",
            "RATE_LIMIT_REJECTED"
    );

    private static final List<String> PROVIDER_AUDIT_ACTIONS = List.of(
            "SERVICE_PUBLISHED",
            "SERVICE_DELETED",
            "RATE_LIMIT_APPROVED",
            "RATE_LIMIT_REJECTED",
            "API_KEY_CREATED",
            "API_KEY_REVOKED",
            "API_KEY_ROTATED"
    );

    private final AuditLogRepository auditLogRepository;
    private final OrganizationMembershipRepository membershipRepository;
    private final OrganizationAccessService accessService;

    public Page<AuditLogResponse> getAuditLogs(AuthenticatedUser current, String organizationId, Pageable pageable) {
        if (current.getRole() == Role.ADMIN) {
            return auditLogRepository.findAllByOrganizationIdOrderByCreatedAtDesc(organizationId, pageable)
                    .map(this::toResponse);
        }

        accessService.requireMembership(current.getUserId(), organizationId);
        List<String> allowedActions = allowedActionsForRole(current.getRole());
        return auditLogRepository.findAllByOrganizationIdAndActionInOrderByCreatedAtDesc(organizationId, allowedActions, pageable)
                .map(this::toResponse);
    }

    public Page<AuditLogResponse> getMyAuditLogs(AuthenticatedUser current, Pageable pageable) {
        if (current.getRole() == Role.ADMIN) {
            return auditLogRepository.findAllByOrderByCreatedAtDesc(pageable)
                    .map(this::toResponse);
        }

        List<String> allowedActions = allowedActionsForRole(current.getRole());
        List<String> orgIds = membershipRepository.findAllByUserId(current.getUserId()).stream()
                .map(m -> m.getOrganization().getId())
                .toList();

        Page<AuditLog> page;
        if (!orgIds.isEmpty()) {
            page = auditLogRepository.findForUserAndOrgsByActions(orgIds, current.getUserId(), allowedActions, pageable);
        } else {
            page = auditLogRepository.findAllByActorUserIdAndActionInOrderByCreatedAtDesc(current.getUserId(), allowedActions, pageable);
        }
        return page.map(this::toResponse);
    }

    private List<String> allowedActionsForRole(Role role) {
        if (role == Role.PROVIDER) {
            return PROVIDER_AUDIT_ACTIONS;
        }
        return DEVELOPER_AUDIT_ACTIONS;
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
