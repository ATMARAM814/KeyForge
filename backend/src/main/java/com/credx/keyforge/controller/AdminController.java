package com.credx.keyforge.controller;

import com.credx.keyforge.dto.admin.AdminOverviewResponse;
import com.credx.keyforge.dto.admin.AdminUsageLogItem;
import com.credx.keyforge.dto.admin.UserMembershipSummary;
import com.credx.keyforge.dto.admin.UserSummaryResponse;
import com.credx.keyforge.dto.marketplace.ProviderIssuedKeyResponse;
import com.credx.keyforge.dto.marketplace.ServiceListingResponse;
import com.credx.keyforge.dto.usage.PlatformUsageSummaryResponse;
import com.credx.keyforge.entity.*;
import com.credx.keyforge.exception.ResourceNotFoundException;
import com.credx.keyforge.repository.*;
import com.credx.keyforge.security.AuthenticatedUser;
import com.credx.keyforge.security.CurrentUserProvider;
import com.credx.keyforge.service.UsageAnalyticsService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminController {

    private final UsageAnalyticsService usageAnalyticsService;
    private final UserRepository userRepository;
    private final OrganizationRepository organizationRepository;
    private final OrganizationMembershipRepository membershipRepository;
    private final ProjectRepository projectRepository;
    private final ServiceListingRepository serviceListingRepository;
    private final ApiKeyRepository apiKeyRepository;
    private final ApiKeyUsageLogRepository usageLogRepository;
    private final AuditLogRepository auditLogRepository;
    private final CurrentUserProvider currentUserProvider;

    @GetMapping("/platform-usage-summary")
    public ResponseEntity<PlatformUsageSummaryResponse> platformUsageSummary() {
        return ResponseEntity.ok(usageAnalyticsService.getPlatformUsageSummary());
    }

    @GetMapping("/overview")
    @Transactional(readOnly = true)
    public ResponseEntity<AdminOverviewResponse> overview() {
        Instant startOfToday = Instant.now().truncatedTo(ChronoUnit.DAYS);
        long totalCalls = usageLogRepository.count();
        long totalErrors = usageLogRepository.countByStatusCodeGreaterThanEqual(400);
        long callsToday = usageLogRepository.countByOccurredAtAfter(startOfToday);
        long errorsToday = usageLogRepository.countByOccurredAtAfterAndStatusCodeGreaterThanEqual(startOfToday, 400);

        double errorRate = totalCalls == 0 ? 0.0 : Math.round(((totalErrors * 100.0) / totalCalls) * 100.0) / 100.0;
        double errorRateToday = callsToday == 0 ? 0.0 : Math.round(((errorsToday * 100.0) / callsToday) * 100.0) / 100.0;

        long activeKeys = apiKeyRepository.countByStatus(ApiKeyStatus.ACTIVE);
        long suspendedKeys = apiKeyRepository.countByStatus(ApiKeyStatus.SUSPENDED);
        long revokedKeys = apiKeyRepository.countByStatus(ApiKeyStatus.REVOKED);

        List<User> allUsers = userRepository.findAll();
        long developerCount = allUsers.stream().filter(u -> u.getRole() == Role.DEVELOPER).count();
        long providerCount = allUsers.stream().filter(u -> u.getRole() == Role.PROVIDER).count();
        long adminCount = allUsers.stream().filter(u -> u.getRole() == Role.ADMIN).count();

        List<ServiceListing> allServices = serviceListingRepository.findAll();
        long publishedServices = allServices.stream().filter(s -> s.getStatus() == ServiceStatus.PUBLISHED).count();
        long draftServices = allServices.stream().filter(s -> s.getStatus() == ServiceStatus.DRAFT).count();
        long deprecatedServices = allServices.stream().filter(s -> s.getStatus() == ServiceStatus.DEPRECATED).count();

        long pendingRateLimits = apiKeyRepository.findAllRateLimitRequestsPlatformWide().stream()
                .filter(k -> "PENDING_APPROVAL".equalsIgnoreCase(k.getRateLimitApprovalStatus()))
                .count();

        return ResponseEntity.ok(new AdminOverviewResponse(
                totalCalls,
                callsToday,
                errorRate,
                errorRateToday,
                activeKeys,
                suspendedKeys,
                revokedKeys,
                organizationRepository.count(),
                projectRepository.count(),
                allUsers.size(),
                developerCount,
                providerCount,
                adminCount,
                allServices.size(),
                publishedServices,
                draftServices,
                deprecatedServices,
                pendingRateLimits
        ));
    }

    @GetMapping("/users")
    @Transactional(readOnly = true)
    public ResponseEntity<List<UserSummaryResponse>> listUsers() {
        List<User> users = userRepository.findAll();
        List<OrganizationMembership> memberships = membershipRepository.findAll();

        Map<String, List<OrganizationMembership>> membershipsByUser = memberships.stream()
                .collect(Collectors.groupingBy(m -> m.getUser().getId()));

        List<UserSummaryResponse> response = users.stream().map(user -> {
            List<OrganizationMembership> userOrgs = membershipsByUser.getOrDefault(user.getId(), List.of());
            List<UserMembershipSummary> orgSummaries = userOrgs.stream().map(m -> new UserMembershipSummary(
                    m.getOrganization().getId(),
                    m.getOrganization().getName(),
                    m.getRole()
            )).toList();

            return new UserSummaryResponse(
                    user.getId(),
                    user.getEmail(),
                    user.getFullName(),
                    user.getRole(),
                    user.getCreatedAt(),
                    orgSummaries,
                    user.getOrganizationName(),
                    user.getProviderType(),
                    user.getPrimaryStack(),
                    user.getHostingRegion(),
                    user.getSlaTier()
            );
        }).toList();

        return ResponseEntity.ok(response);
    }

    @GetMapping("/services")
    @Transactional(readOnly = true)
    public ResponseEntity<List<ServiceListingResponse>> listAllServices() {
        return ResponseEntity.ok(
                serviceListingRepository.findAllByOrderByCreatedAtDesc().stream()
                        .map(ServiceListingResponse::from)
                        .toList()
        );
    }

    @GetMapping("/keys")
    @Transactional(readOnly = true)
    public ResponseEntity<List<ProviderIssuedKeyResponse>> listAllKeys() {
        return ResponseEntity.ok(
                apiKeyRepository.findAllKeysPlatformWide().stream()
                        .map(ProviderIssuedKeyResponse::from)
                        .toList()
        );
    }

    @PostMapping("/keys/{apiKeyId}/revoke")
    @Transactional
    public ResponseEntity<ProviderIssuedKeyResponse> revokeKeyAsAdmin(@PathVariable String apiKeyId) {
        ApiKey apiKey = apiKeyRepository.findWithOrgDetailsById(apiKeyId)
                .orElseThrow(() -> new ResourceNotFoundException("API Key not found: " + apiKeyId));

        apiKey.setStatus(ApiKeyStatus.REVOKED);
        apiKey.setRevokedAt(Instant.now());
        apiKey = apiKeyRepository.save(apiKey);

        AuthenticatedUser actor = currentUserProvider.get();
        String orgId = (apiKey.getProject() != null && apiKey.getProject().getOrganization() != null)
                ? apiKey.getProject().getOrganization().getId()
                : "platform";
        auditLogRepository.save(AuditLog.builder()
                .organizationId(orgId)
                .actorUserId(actor.getUserId())
                .actorEmail(actor.getEmail())
                .action("API_KEY_REVOKED")
                .targetType("API_KEY")
                .targetId(apiKey.getId())
                .details("Platform Admin revoked API key: " + apiKey.getName() + " (" + apiKey.getKeyPrefix() + ")")
                .build());

        return ResponseEntity.ok(ProviderIssuedKeyResponse.from(apiKey));
    }

    @GetMapping("/usage-logs")
    @Transactional(readOnly = true)
    public ResponseEntity<List<AdminUsageLogItem>> listPlatformUsageLogs(
            @RequestParam(defaultValue = "100") int limit) {
        int clamped = Math.min(Math.max(limit, 1), 500);
        List<AdminUsageLogItem> items = usageLogRepository
                .findAllPlatformRecentOrderByOccurredAtDesc(PageRequest.of(0, clamped))
                .stream()
                .map(u -> {
                    ApiKey k = u.getApiKey();
                    ServiceListing s = k.getServiceListing();
                    Organization o = k.getProject() != null ? k.getProject().getOrganization() : null;
                    User dev = o != null ? o.getOwner() : null;
                    return new AdminUsageLogItem(
                            u.getId(),
                            k.getId(),
                            k.getName(),
                            k.getKeyPrefix(),
                            s != null ? s.getName() : (k.getProject() != null ? k.getProject().getName() : "Project Key"),
                            dev != null ? dev.getFullName() : "Unknown",
                            dev != null ? dev.getEmail() : k.getOwnerEmail(),
                            o != null ? o.getName() : "—",
                            u.getEndpoint(),
                            u.getHttpMethod(),
                            u.getStatusCode() != null ? u.getStatusCode() : 200,
                            u.getResponseTimeMs() != null ? u.getResponseTimeMs() : 0L,
                            u.getOccurredAt()
                    );
                })
                .toList();
        return ResponseEntity.ok(items);
    }
}
