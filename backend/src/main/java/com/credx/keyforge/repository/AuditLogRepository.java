package com.credx.keyforge.repository;

import com.credx.keyforge.entity.AuditLog;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

public interface AuditLogRepository extends JpaRepository<AuditLog, String> {
    Page<AuditLog> findAllByOrderByCreatedAtDesc(Pageable pageable);

    Page<AuditLog> findAllByOrganizationIdOrderByCreatedAtDesc(String organizationId, Pageable pageable);

    Page<AuditLog> findAllByOrganizationIdAndActionInOrderByCreatedAtDesc(
            String organizationId, Collection<String> actions, Pageable pageable);

    Page<AuditLog> findAllByActorUserIdAndActionInOrderByCreatedAtDesc(
            String actorUserId, Collection<String> actions, Pageable pageable);

    @Query("SELECT a FROM AuditLog a WHERE (a.organizationId IN :orgIds OR a.actorUserId = :actorUserId) AND a.action IN :actions ORDER BY a.createdAt DESC")
    Page<AuditLog> findForUserAndOrgsByActions(
            @Param("orgIds") List<String> orgIds,
            @Param("actorUserId") String actorUserId,
            @Param("actions") Collection<String> actions,
            Pageable pageable);

    @Query("SELECT a FROM AuditLog a WHERE (" +
           "a.organizationId IN :orgIds " +
           "OR a.actorUserId = :providerUserId " +
           "OR (a.targetType = 'SERVICE' AND a.targetId IN :serviceIds) " +
           "OR (a.targetType = 'API_KEY' AND a.targetId IN :apiKeyIds)" +
           ") AND a.action IN :actions ORDER BY a.createdAt DESC")
    Page<AuditLog> findForProvider(
            @Param("orgIds") List<String> orgIds,
            @Param("providerUserId") String providerUserId,
            @Param("serviceIds") List<String> serviceIds,
            @Param("apiKeyIds") List<String> apiKeyIds,
            @Param("actions") Collection<String> actions,
            Pageable pageable);

    List<AuditLog> findTop25ByTargetTypeAndTargetIdAndActionInOrderByCreatedAtDesc(
            String targetType,
            String targetId,
            Collection<String> actions);
}
