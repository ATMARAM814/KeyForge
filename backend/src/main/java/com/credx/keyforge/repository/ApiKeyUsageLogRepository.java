package com.credx.keyforge.repository;

import com.credx.keyforge.entity.ApiKeyUsageLog;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface ApiKeyUsageLogRepository extends JpaRepository<ApiKeyUsageLog, String> {

    Page<ApiKeyUsageLog> findAllByApiKeyIdOrderByOccurredAtDesc(String apiKeyId, Pageable pageable);

    List<ApiKeyUsageLog> findAllByApiKeyIdAndOccurredAtAfter(String apiKeyId, Instant after);

    long countByApiKeyIdAndOccurredAtAfter(String apiKeyId, Instant after);

    long countByApiKeyIdAndOccurredAtAfterAndStatusCodeGreaterThanEqual(
            String apiKeyId, Instant after, Integer statusCode);

    long countByStatusCodeGreaterThanEqual(Integer statusCode);

    @Query("select count(u) from ApiKeyUsageLog u where u.apiKey.project.id = :projectId and u.occurredAt >= :since")
    long countByProjectIdSince(@Param("projectId") String projectId, @Param("since") Instant since);

    @Query("select u from ApiKeyUsageLog u join fetch u.apiKey k where k.project.organization.id = :orgId order by u.occurredAt desc")
    Page<ApiKeyUsageLog> findAllByOrganizationIdOrderByOccurredAtDesc(@Param("orgId") String orgId, Pageable pageable);

    @Query("select u from ApiKeyUsageLog u join fetch u.apiKey k where k.project.organization.id = :orgId and u.occurredAt >= :since order by u.occurredAt desc")
    Page<ApiKeyUsageLog> findAllByOrganizationIdSinceOrderByOccurredAtDesc(
            @Param("orgId") String orgId,
            @Param("since") Instant since,
            Pageable pageable);

    @Query("select count(u) from ApiKeyUsageLog u where u.apiKey.project.organization.id = :orgId and u.occurredAt >= :since")
    long countByOrganizationIdSince(@Param("orgId") String orgId, @Param("since") Instant since);

    @Query("select count(u) from ApiKeyUsageLog u where u.apiKey.project.organization.id = :orgId and u.occurredAt >= :since and u.statusCode >= :statusCode")
    long countByOrganizationIdSinceAndStatusCodeGreaterThanEqual(
            @Param("orgId") String orgId,
            @Param("since") Instant since,
            @Param("statusCode") Integer statusCode);

    @Query("select avg(u.responseTimeMs) from ApiKeyUsageLog u where u.apiKey.project.organization.id = :orgId and u.occurredAt >= :since")
    Double avgLatencyByOrganizationIdSince(@Param("orgId") String orgId, @Param("since") Instant since);

    @Query("select u from ApiKeyUsageLog u join fetch u.apiKey k join k.serviceListing s where s.providerUserId = :providerUserId and u.occurredAt >= :since order by u.occurredAt desc")
    Page<ApiKeyUsageLog> findAllByProviderUserIdSinceOrderByOccurredAtDesc(
            @Param("providerUserId") String providerUserId,
            @Param("since") Instant since,
            Pageable pageable);

    @Query("select count(u) from ApiKeyUsageLog u where u.apiKey.serviceListing.providerUserId = :providerUserId and u.occurredAt >= :since")
    long countByProviderUserIdSince(@Param("providerUserId") String providerUserId, @Param("since") Instant since);

    @Query("select count(u) from ApiKeyUsageLog u where u.apiKey.serviceListing.providerUserId = :providerUserId and u.occurredAt >= :since and u.statusCode >= :statusCode")
    long countByProviderUserIdSinceAndStatusCodeGreaterThanEqual(
            @Param("providerUserId") String providerUserId,
            @Param("since") Instant since,
            @Param("statusCode") Integer statusCode);

    @Query("select avg(u.responseTimeMs) from ApiKeyUsageLog u where u.apiKey.serviceListing.providerUserId = :providerUserId and u.occurredAt >= :since")
    Double avgLatencyByProviderUserIdSince(@Param("providerUserId") String providerUserId, @Param("since") Instant since);

    long countByOccurredAtAfter(Instant since);

    long countByOccurredAtAfterAndStatusCodeGreaterThanEqual(Instant since, Integer statusCode);

    @Query("select u from ApiKeyUsageLog u join fetch u.apiKey k left join fetch k.serviceListing s join fetch k.project p join fetch p.organization o join fetch o.owner order by u.occurredAt desc")
    Page<ApiKeyUsageLog> findAllPlatformRecentOrderByOccurredAtDesc(Pageable pageable);
}
