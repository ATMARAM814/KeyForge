package com.credx.keyforge.service;

import com.credx.keyforge.dto.apikey.ApiKeyCreatedResponse;
import com.credx.keyforge.dto.apikey.ApiKeyResponse;
import com.credx.keyforge.dto.marketplace.CreateServiceListingRequest;
import com.credx.keyforge.dto.marketplace.DeclaredEndpointPermission;
import com.credx.keyforge.dto.marketplace.ProviderIssuedKeyInspectResponse;
import com.credx.keyforge.dto.marketplace.ProviderIssuedKeyResponse;
import com.credx.keyforge.dto.marketplace.RiskAnomalyDetail;
import com.credx.keyforge.dto.marketplace.ServiceInvocationRequest;
import com.credx.keyforge.dto.marketplace.ServiceInvocationResponse;
import com.credx.keyforge.dto.marketplace.ServiceListingResponse;
import com.credx.keyforge.entity.*;
import com.credx.keyforge.exception.ForbiddenOperationException;
import com.credx.keyforge.exception.ResourceNotFoundException;
import com.credx.keyforge.repository.*;
import com.credx.keyforge.security.AuthenticatedUser;
import com.credx.keyforge.security.CurrentUserProvider;
import com.credx.keyforge.security.TrustedRegionResolver;
import com.credx.keyforge.util.ApiKeyGenerator;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import com.credx.keyforge.exception.BadRequestException;
import com.credx.keyforge.exception.GatewayPolicyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class ServiceListingService {

    private final ServiceListingRepository serviceRepository;
    private final CurrentUserProvider currentUserProvider;
    private final UserRepository userRepository;
    private final OrganizationRepository organizationRepository;
    private final OrganizationMembershipRepository membershipRepository;
    private final ProjectRepository projectRepository;
    private final ApiKeyRepository apiKeyRepository;
    private final ApiKeyGenerator apiKeyGenerator;
    private final ApiKeyValidationService validationService;
    private final GatewayEnforcementService gatewayEnforcementService;
    private final UsageLoggingService usageLoggingService;
    private final ApiKeyUsageLogRepository usageLogRepository;
    private final AuditLogRepository auditLogRepository;
    private final CredentialEncryptionService credentialEncryptionService;
    private final ObjectMapper objectMapper;

    @Transactional(readOnly = true)
    public List<ServiceListingResponse> listServices(ServiceCategory category, String search) {
        boolean hasCategory = (category != null);
        boolean hasSearch = (search != null && !search.trim().isBlank());

        if (hasCategory && hasSearch) {
            return serviceRepository.findByCategoryAndStatusAndSearch(category, ServiceStatus.PUBLISHED, search.trim()).stream()
                    .map(ServiceListingResponse::from)
                    .toList();
        } else if (hasCategory) {
            return serviceRepository.findByCategoryAndStatusOrderByCreatedAtDesc(category, ServiceStatus.PUBLISHED).stream()
                    .map(ServiceListingResponse::from)
                    .toList();
        } else if (hasSearch) {
            return serviceRepository.searchByStatus(ServiceStatus.PUBLISHED, search.trim()).stream()
                    .map(ServiceListingResponse::from)
                    .toList();
        } else {
            return serviceRepository.findByStatusOrderByCreatedAtDesc(ServiceStatus.PUBLISHED).stream()
                    .map(ServiceListingResponse::from)
                    .toList();
        }
    }

    @Transactional(readOnly = true)
    public List<ServiceListingResponse> getPlayableServices() {
        Map<String, ServiceListing> playable = new LinkedHashMap<>();
        for (ServiceListing pub : serviceRepository.findByStatusOrderByCreatedAtDesc(ServiceStatus.PUBLISHED)) {
            playable.put(pub.getId(), pub);
        }
        Optional<AuthenticatedUser> optUser = currentUserProvider.getOptional();
        if (optUser.isPresent()) {
            AuthenticatedUser current = optUser.get();
            for (ApiKey key : apiKeyRepository.findAllByUserId(current.getUserId())) {
                ServiceListing svc = key.getServiceListing();
                if (svc != null && svc.getStatus() != ServiceStatus.DRAFT) {
                    playable.putIfAbsent(svc.getId(), svc);
                }
            }
            if (current.getRole() == Role.PROVIDER || current.getRole() == Role.ADMIN) {
                for (ServiceListing owned : serviceRepository.findByProviderUserIdOrderByCreatedAtDesc(current.getUserId())) {
                    if (owned.getStatus() != ServiceStatus.DRAFT) {
                        playable.putIfAbsent(owned.getId(), owned);
                    }
                }
            }
        }
        return playable.values().stream()
                .map(ServiceListingResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public ServiceListingResponse getServiceById(String id) {
        ServiceListing service = serviceRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Service listing not found: " + id));

        ServiceStatus status = service.getStatus();
        if (status == ServiceStatus.DRAFT) {
            AuthenticatedUser current = currentUserProvider.getOptional()
                    .orElseThrow(() -> new ForbiddenOperationException("Draft service listings are only visible to the owning provider"));
            if (!current.getUserId().equals(service.getProviderUserId()) && current.getRole() != Role.ADMIN) {
                throw new ForbiddenOperationException("Draft service listings are only visible to the owning provider");
            }
        } else if (status == ServiceStatus.DEPRECATED) {
            AuthenticatedUser current = currentUserProvider.getOptional()
                    .orElseThrow(() -> new ForbiddenOperationException("This service is deprecated and hidden from new consumers"));
            boolean isOwnerOrAdmin = current.getUserId().equals(service.getProviderUserId()) || current.getRole() == Role.ADMIN;
            boolean hasExistingKey = apiKeyRepository.findAllByUserId(current.getUserId()).stream()
                    .anyMatch(k -> k.getServiceListing() != null && k.getServiceListing().getId().equals(service.getId()));
            if (!isOwnerOrAdmin && !hasExistingKey) {
                throw new ForbiddenOperationException("This service is deprecated and unavailable to new consumers");
            }
        }
        return ServiceListingResponse.from(service);
    }

    @Transactional(readOnly = true)
    public List<ServiceListingResponse> getMyServices() {
        AuthenticatedUser current = currentUserProvider.get();
        if (current.getRole() != Role.PROVIDER && current.getRole() != Role.ADMIN) {
            throw new ForbiddenOperationException("Only Provider accounts can view provider service listings");
        }
        if (current.getRole() == Role.ADMIN) {
            return serviceRepository.findAllByOrderByCreatedAtDesc().stream()
                    .map(ServiceListingResponse::from)
                    .toList();
        }
        return serviceRepository.findByProviderUserIdOrderByCreatedAtDesc(current.getUserId()).stream()
                .map(ServiceListingResponse::from)
                .toList();
    }

    @Transactional
    public ServiceListingResponse createService(CreateServiceListingRequest request) {
        AuthenticatedUser current = currentUserProvider.get();
        if (current.getRole() != Role.PROVIDER && current.getRole() != Role.ADMIN) {
            throw new ForbiddenOperationException("Only Provider accounts are authorized to publish services and AI models");
        }
        User user = userRepository.findById(current.getUserId())
                .orElseThrow(() -> new ForbiddenOperationException("User not found"));

        String trimmedEndpointUrl = request.endpointUrl().trim();
        validateEndpointUrl(trimmedEndpointUrl);
        String cleanHealthPath = normalizeHealthCheckPath(request.healthCheckPath());

        validateOptionalJson(request.samplePayload(), "Sample Request Payload");
        validateOptionalJson(request.sampleResponse(), "Sample Success Response");
        validateOptionalJson(request.sampleErrorResponse(), "Sample Error Response");
        Integer errorCode = normalizeSampleErrorStatusCode(request.sampleErrorStatusCode(), request.sampleErrorResponse());

        String pricingTier = request.pricingTier() != null && !request.pricingTier().isBlank()
                ? request.pricingTier().trim()
                : "Free / Community";
        String billingUnit = null;
        Double pricePerUnitUsd = null;
        if (!pricingTier.equalsIgnoreCase("Free / Community")) {
            if (request.pricePerUnitUsd() == null || request.pricePerUnitUsd() <= 0) {
                throw new BadRequestException("A positive USD price is required for paid pricing tiers.");
            }
            billingUnit = (request.billingUnit() != null && !request.billingUnit().isBlank())
                    ? request.billingUnit().trim()
                    : "PER_REQUEST";
            pricePerUnitUsd = request.pricePerUnitUsd();
        }

        UpstreamAuthType authType = request.upstreamAuthType() != null ? request.upstreamAuthType() : UpstreamAuthType.NONE;
        String headerName = resolveHeaderName(authType, request.upstreamHeaderName());
        String encryptedSecret = encryptNewSecret(authType, request.upstreamSecret(), null);

        ServiceStatus targetStatus = (request.status() == ServiceStatus.DRAFT)
                ? ServiceStatus.DRAFT
                : ServiceStatus.PUBLISHED;

        String baseSlug = request.name().toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
        String slug = baseSlug + "-" + UUID.randomUUID().toString().substring(0, 6);

        int defRateLimit = request.defaultRateLimit() != null && request.defaultRateLimit() > 0
                ? request.defaultRateLimit()
                : (request.rateLimitPerMinute() != null ? request.rateLimitPerMinute() : 60);
        int maxRateLimit = request.maxRateLimit() != null && request.maxRateLimit() > 0
                ? request.maxRateLimit()
                : Math.max(defRateLimit * 5, 1000);

        String declaredEndpointsJson = normalizeEndpoints(request.declaredEndpoints(), request.category(), trimmedEndpointUrl);

        ServiceListing listing = ServiceListing.builder()
                .name(request.name().trim())
                .slug(slug)
                .category(request.category())
                .description(request.description().trim())
                .providerName(user.getFullName() != null && !user.getFullName().isBlank() ? user.getFullName() : user.getEmail())
                .providerUserId(user.getId())
                .endpointUrl(trimmedEndpointUrl)
                .healthCheckPath(cleanHealthPath)
                .documentation(request.documentation())
                .samplePayload(trimToNull(request.samplePayload()))
                .sampleResponse(trimToNull(request.sampleResponse()))
                .sampleErrorResponse(trimToNull(request.sampleErrorResponse()))
                .sampleErrorStatusCode(errorCode)
                .rateLimitPerMinute(defRateLimit)
                .pricingTier(pricingTier)
                .billingUnit(billingUnit)
                .pricePerUnitUsd(pricePerUnitUsd)
                .upstreamAuthType(authType)
                .upstreamHeaderName(headerName)
                .upstreamSecretEncrypted(encryptedSecret)
                .status(targetStatus)
                .isActive(targetStatus == ServiceStatus.PUBLISHED)
                .maxExpiryDays(request.maxExpiryDays() != null ? request.maxExpiryDays() : 365)
                .allowNeverExpires(Boolean.TRUE.equals(request.allowNeverExpires()))
                .requireIpAllowlistForProduction(Boolean.TRUE.equals(request.requireIpAllowlistForProduction()))
                .defaultRateLimit(defRateLimit)
                .maxRateLimit(maxRateLimit)
                .allowedScopes(request.allowedScopes())
                .allowedModels(request.allowedModels())
                .declaredEndpoints(declaredEndpointsJson)
                .build();

        listing = serviceRepository.save(listing);

        auditLogRepository.save(AuditLog.builder()
                .organizationId(resolveProviderOrgId(current.getUserId()))
                .actorUserId(current.getUserId())
                .actorEmail(current.getEmail())
                .action(targetStatus == ServiceStatus.DRAFT ? "SERVICE_DRAFT_SAVED" : "SERVICE_PUBLISHED")
                .targetType("SERVICE")
                .targetId(listing.getId())
                .details((targetStatus == ServiceStatus.DRAFT ? "Saved draft service: " : "Published service: ")
                        + listing.getName() + " (" + listing.getCategory() + ")")
                .build());

        return ServiceListingResponse.from(listing);
    }

    @Transactional
    public ServiceListingResponse updateService(String id, CreateServiceListingRequest request) {
        AuthenticatedUser current = currentUserProvider.get();
        ServiceListing listing = serviceRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Service listing not found: " + id));

        if (!current.getUserId().equals(listing.getProviderUserId()) && current.getRole() != Role.ADMIN) {
            throw new ForbiddenOperationException("You are not authorized to edit this service listing");
        }

        String trimmedEndpointUrl = request.endpointUrl().trim();
        validateEndpointUrl(trimmedEndpointUrl);
        String cleanHealthPath = normalizeHealthCheckPath(request.healthCheckPath());

        validateOptionalJson(request.samplePayload(), "Sample Request Payload");
        validateOptionalJson(request.sampleResponse(), "Sample Success Response");
        validateOptionalJson(request.sampleErrorResponse(), "Sample Error Response");
        Integer errorCode = normalizeSampleErrorStatusCode(request.sampleErrorStatusCode(), request.sampleErrorResponse());

        String pricingTier = request.pricingTier() != null && !request.pricingTier().isBlank()
                ? request.pricingTier().trim()
                : "Free / Community";
        String billingUnit = null;
        Double pricePerUnitUsd = null;
        if (!pricingTier.equalsIgnoreCase("Free / Community")) {
            if (request.pricePerUnitUsd() == null || request.pricePerUnitUsd() <= 0) {
                throw new BadRequestException("A positive USD price is required for paid pricing tiers.");
            }
            billingUnit = (request.billingUnit() != null && !request.billingUnit().isBlank())
                    ? request.billingUnit().trim()
                    : "PER_REQUEST";
            pricePerUnitUsd = request.pricePerUnitUsd();
        }

        UpstreamAuthType authType = request.upstreamAuthType() != null ? request.upstreamAuthType() : UpstreamAuthType.NONE;
        String headerName = resolveHeaderName(authType, request.upstreamHeaderName());
        String encryptedSecret = encryptNewSecret(authType, request.upstreamSecret(), listing.getUpstreamSecretEncrypted());

        int defRateLimit = request.defaultRateLimit() != null && request.defaultRateLimit() > 0
                ? request.defaultRateLimit()
                : (request.rateLimitPerMinute() != null ? request.rateLimitPerMinute() : listing.getRateLimitPerMinute());
        int maxRateLimit = request.maxRateLimit() != null && request.maxRateLimit() > 0
                ? request.maxRateLimit()
                : Math.max(defRateLimit * 5, listing.getMaxRateLimit());

        String declaredEndpointsJson = normalizeEndpoints(request.declaredEndpoints(), request.category(), trimmedEndpointUrl);

        List<String> editedFields = detectEditedFields(
                listing,
                request.name().trim(),
                request.category(),
                request.description().trim(),
                trimmedEndpointUrl,
                cleanHealthPath,
                pricingTier,
                billingUnit,
                pricePerUnitUsd,
                defRateLimit,
                maxRateLimit,
                declaredEndpointsJson,
                authType,
                headerName,
                request.upstreamSecret(),
                request.status(),
                request.documentation(),
                request.samplePayload(),
                request.sampleResponse(),
                request.sampleErrorResponse(),
                errorCode,
                request.maxExpiryDays(),
                request.allowNeverExpires(),
                request.requireIpAllowlistForProduction()
        );

        listing.setName(request.name().trim());
        listing.setCategory(request.category());
        listing.setDescription(request.description().trim());
        listing.setEndpointUrl(trimmedEndpointUrl);
        listing.setHealthCheckPath(cleanHealthPath);
        listing.setDocumentation(request.documentation());
        listing.setSamplePayload(trimToNull(request.samplePayload()));
        listing.setSampleResponse(trimToNull(request.sampleResponse()));
        listing.setSampleErrorResponse(trimToNull(request.sampleErrorResponse()));
        listing.setSampleErrorStatusCode(errorCode);
        listing.setRateLimitPerMinute(defRateLimit);
        listing.setDefaultRateLimit(defRateLimit);
        listing.setMaxRateLimit(maxRateLimit);
        listing.setPricingTier(pricingTier);
        listing.setBillingUnit(billingUnit);
        listing.setPricePerUnitUsd(pricePerUnitUsd);
        listing.setMaxExpiryDays(request.maxExpiryDays() != null ? request.maxExpiryDays() : listing.getMaxExpiryDays());
        listing.setAllowNeverExpires(Boolean.TRUE.equals(request.allowNeverExpires()));
        listing.setRequireIpAllowlistForProduction(Boolean.TRUE.equals(request.requireIpAllowlistForProduction()));
        listing.setAllowedScopes(request.allowedScopes());
        listing.setAllowedModels(request.allowedModels());
        listing.setDeclaredEndpoints(declaredEndpointsJson);
        listing.setUpstreamAuthType(authType);
        listing.setUpstreamHeaderName(headerName);
        listing.setUpstreamSecretEncrypted(encryptedSecret);

        if (request.status() != null) {
            listing.setStatus(request.status());
            listing.setIsActive(request.status() == ServiceStatus.PUBLISHED);
        }

        listing = serviceRepository.save(listing);

        String editSummary = editedFields.isEmpty()
                ? "Updated service configuration for: " + listing.getName() + " (status: " + listing.getStatus() + ")"
                : "Updated service '" + listing.getName() + "' — modified: " + String.join(", ", editedFields) + " (status: " + listing.getStatus() + ")";

        auditLogRepository.save(AuditLog.builder()
                .organizationId(resolveProviderOrgId(current.getUserId()))
                .actorUserId(current.getUserId())
                .actorEmail(current.getEmail())
                .action("SERVICE_UPDATED")
                .targetType("SERVICE")
                .targetId(listing.getId())
                .details(editSummary)
                .build());

        return ServiceListingResponse.from(listing);
    }

    @Transactional
    public ServiceListingResponse updateServiceStatus(String id, ServiceStatus newStatus) {
        AuthenticatedUser current = currentUserProvider.get();
        ServiceListing listing = serviceRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Service listing not found: " + id));

        if (!current.getUserId().equals(listing.getProviderUserId()) && current.getRole() != Role.ADMIN) {
            throw new ForbiddenOperationException("You are not authorized to change this service listing's status");
        }

        ServiceStatus previousStatus = listing.getStatus();
        listing.setStatus(newStatus);
        listing.setIsActive(newStatus == ServiceStatus.PUBLISHED);
        listing = serviceRepository.save(listing);

        String action = switch (newStatus) {
            case PUBLISHED -> "SERVICE_PUBLISHED";
            case DEPRECATED -> "SERVICE_DEPRECATED";
            case DRAFT -> "SERVICE_MOVED_TO_DRAFT";
        };

        auditLogRepository.save(AuditLog.builder()
                .organizationId(resolveProviderOrgId(current.getUserId()))
                .actorUserId(current.getUserId())
                .actorEmail(current.getEmail())
                .action(action)
                .targetType("SERVICE")
                .targetId(listing.getId())
                .details("Service '" + listing.getName() + "' status changed from " + previousStatus + " to " + newStatus)
                .build());

        return ServiceListingResponse.from(listing);
    }

    @Transactional
    public void deleteService(String id) {
        AuthenticatedUser current = currentUserProvider.get();
        ServiceListing listing = serviceRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Service listing not found: " + id));

        if (!current.getUserId().equals(listing.getProviderUserId()) && current.getRole() != Role.ADMIN) {
            throw new ForbiddenOperationException("You are not the provider of this service");
        }

        auditLogRepository.save(AuditLog.builder()
                .organizationId(resolveProviderOrgId(current.getUserId()))
                .actorUserId(current.getUserId())
                .actorEmail(current.getEmail())
                .action("SERVICE_DELETED")
                .targetType("SERVICE")
                .targetId(listing.getId())
                .details("Deleted service: " + listing.getName())
                .build());

        serviceRepository.delete(listing);
    }

    @Transactional
    public void clearAllServices() {
        AuthenticatedUser current = currentUserProvider.get();
        if (current.getRole() != Role.ADMIN) {
            throw new ForbiddenOperationException("Only Admin accounts can clear all service listings");
        }
        serviceRepository.deleteAll();
    }

    /**
     * Subscribes a developer to a service and generates an API key immediately.
     */
    @Transactional
    public ApiKeyCreatedResponse subscribeAndGenerateKey(String serviceId) {
        return subscribeAndGenerateKey(serviceId, null);
    }

    @Transactional
    public ApiKeyCreatedResponse subscribeAndGenerateKey(String serviceId, com.credx.keyforge.dto.marketplace.SubscribeServiceRequest request) {
        AuthenticatedUser current = currentUserProvider.get();
        ServiceListing service = serviceRepository.findById(serviceId)
                .orElseThrow(() -> new ResourceNotFoundException("Service listing not found: " + serviceId));

        if (service.getStatus() != ServiceStatus.PUBLISHED) {
            throw new ForbiddenOperationException(
                    "New API keys cannot be generated because this service is currently " + service.getStatus() + "."
            );
        }

        User user = userRepository.findById(current.getUserId()).orElseThrow();
        List<OrganizationMembership> memberships = membershipRepository.findAllByUserIdWithOrganization(current.getUserId());
        Organization organization;
        if (!memberships.isEmpty()) {
            organization = memberships.get(0).getOrganization();
        } else {
            organization = organizationRepository.save(Organization.builder()
                    .name(user.getFullName() != null ? user.getFullName() + "'s Workspace" : "Developer Workspace")
                    .slug("dev-" + UUID.randomUUID().toString().substring(0, 8))
                    .planTier(PlanTier.FREE)
                    .owner(user)
                    .build());
            membershipRepository.save(OrganizationMembership.builder()
                    .user(user)
                    .organization(organization)
                    .role(MembershipRole.OWNER)
                    .build());
        }

        Environment targetEnv = (request != null && request.environment() != null)
                ? request.environment()
                : Environment.PRODUCTION;

        Project project = projectRepository.findAllByOrganizationId(organization.getId())
                .stream()
                .filter(p -> p.getEnvironment() == targetEnv)
                .findFirst()
                .orElseGet(() -> projectRepository.save(Project.builder()
                        .organization(organization)
                        .name("Marketplace Subscriptions (" + targetEnv.name() + ")")
                        .description("Automated project for " + targetEnv.name() + " marketplace subscriptions")
                        .environment(targetEnv)
                        .build()));

        ApiKeyGenerator.GeneratedKey generated = apiKeyGenerator.generate(targetEnv);

        String keyName;
        if (request != null && request.applicationName() != null && !request.applicationName().isBlank()) {
            keyName = request.applicationName().trim();
        } else {
            keyName = "Sub: " + service.getName();
        }

        // ==========================================
        // PROVIDER POLICY & RESTRICTIONS ENFORCEMENT
        // ==========================================
        // 1. Expiration Policy
        Instant expiresAt = (request != null) ? request.expiresAt() : null;
        if (expiresAt == null) {
            if (!service.isAllowNeverExpires()) {
                int days = service.getMaxExpiryDays() != null && service.getMaxExpiryDays() > 0 ? service.getMaxExpiryDays() : 90;
                expiresAt = Instant.now().plusSeconds((long) days * 86400L);
            }
        } else if (service.getMaxExpiryDays() != null && service.getMaxExpiryDays() > 0) {
            Instant maxAllowed = Instant.now().plusSeconds((long) service.getMaxExpiryDays() * 86400L);
            if (expiresAt.isAfter(maxAllowed)) {
                throw new BadRequestException("Requested key expiry exceeds provider maximum allowed policy of " + service.getMaxExpiryDays() + " days.");
            }
        }

        // 2. IP Allowlist for Production Policy
        String restrictionsStr = null;
        if (request != null && request.restrictions() != null && !request.restrictions().isEmpty()) {
            restrictionsStr = String.join(",", request.restrictions()).trim();
        }
        if (service.isRequireIpAllowlistForProduction() && targetEnv == Environment.PRODUCTION) {
            if (restrictionsStr == null || restrictionsStr.isBlank() || restrictionsStr.equals("0.0.0.0/0")) {
                throw new BadRequestException("Provider policy requires an explicit IP allowlist for Production keys. '0.0.0.0/0' is not permitted.");
            }
        }

        // 3. Rate Limit, Baseline Validation & Approval Flow
        int defaultLimit = service.getDefaultRateLimit() > 0 ? service.getDefaultRateLimit() : service.getRateLimitPerMinute();
        int maxProviderCeiling = service.getMaxRateLimit() > 0 ? service.getMaxRateLimit() : Math.max(defaultLimit * 5, 1000);
        int activeLimit = defaultLimit;
        String approvalStatus = "APPROVED";
        Integer requestedRate = (request != null) ? request.requestedRateLimit() : null;
        String requestedReason = (request != null) ? request.requestedRateLimitReason() : null;

        if (requestedRate != null) {
            if (requestedRate <= 0) {
                throw new BadRequestException("Requested rate limit must be a positive number.");
            }
            if (requestedRate > maxProviderCeiling) {
                throw new BadRequestException(
                        "Requested rate limit (" + requestedRate + " req/min) exceeds provider maximum allowed ceiling (" + maxProviderCeiling + " req/min)."
                );
            }
            if (requestedRate > defaultLimit) {
                activeLimit = defaultLimit; // Enforced limit stays at provider default until approved
                approvalStatus = "PENDING_APPROVAL";
            }
        }

        int approvedBaselineCeiling = (requestedRate != null && requestedRate > defaultLimit) ? requestedRate : defaultLimit;
        if (request != null && request.expectedPeakPerMinute() != null) {
            if (request.expectedPeakPerMinute() <= 0) {
                throw new BadRequestException("Expected peak requests per minute must be greater than zero.");
            }
            if (request.expectedPeakPerMinute() > approvedBaselineCeiling) {
                throw new BadRequestException(
                        "Declared expected peak (" + request.expectedPeakPerMinute() + " req/min) exceeds the approved/requested provider limit (" + approvedBaselineCeiling + " req/min)."
                );
            }
        }
        if (request != null && request.expectedRequestsPerDay() != null) {
            if (request.expectedRequestsPerDay() <= 0) {
                throw new BadRequestException("Expected daily requests must be greater than zero.");
            }
            long maxDailyCapacity = (long) approvedBaselineCeiling * 1440L;
            if (request.expectedRequestsPerDay() > maxDailyCapacity) {
                throw new BadRequestException(
                        "Declared expected daily requests (" + request.expectedRequestsPerDay() + ") exceeds maximum possible capacity (" + maxDailyCapacity + " requests/day at " + approvedBaselineCeiling + " req/min)."
                );
            }
        }

        // 4. Allowed Endpoints (validated against provider's resolved declared endpoints)
        String allowedEndpointsJson = null;
        if (request != null && request.allowedEndpoints() != null && !request.allowedEndpoints().isEmpty()) {
            List<DeclaredEndpointPermission> providerEffective = ServiceListingResponse.resolveEffectiveEndpoints(service);
            String providerEffectiveJson = service.getDeclaredEndpoints();
            try {
                if ((providerEffectiveJson == null || providerEffectiveJson.isBlank()) && !providerEffective.isEmpty()) {
                    providerEffectiveJson = objectMapper.writeValueAsString(providerEffective);
                }
            } catch (Exception ignored) {}
            List<DeclaredEndpointPermission> validated = filterAllowedEndpointsAgainstProvider(
                    request.allowedEndpoints(),
                    providerEffectiveJson
            );
            try {
                allowedEndpointsJson = objectMapper.writeValueAsString(validated);
            } catch (Exception ignored) {}
        }

        // 5. Scopes (filtered by provider allowed scopes if configured)
        List<Scope> scopes;
        if (request != null && request.scopes() != null && !request.scopes().isEmpty()) {
            scopes = new ArrayList<>(request.scopes());
        } else {
            scopes = new ArrayList<>(List.of(Scope.READ_ANALYTICS, Scope.READ_PROJECTS));
        }

        if (service.getAllowedScopes() != null && !service.getAllowedScopes().isBlank()) {
            Set<String> permittedScopeNames = new HashSet<>(Arrays.stream(service.getAllowedScopes().split(","))
                    .map(String::trim)
                    .map(String::toUpperCase)
                    .toList());
            scopes.removeIf(s -> !permittedScopeNames.contains(s.name()));
            if (scopes.isEmpty()) {
                permittedScopeNames.stream()
                        .findFirst()
                        .ifPresent(name -> {
                            try {
                                scopes.add(Scope.valueOf(name));
                            } catch (Exception ignored) {}
                        });
            }
        }

        ApiKey apiKey = ApiKey.builder()
                .project(project)
                .serviceListing(service)
                .name(keyName)
                .keyPrefix(generated.keyPrefix())
                .hashedKey(generated.hashedKey())
                .scopes(scopes)
                .status(ApiKeyStatus.ACTIVE)
                .expiresAt(expiresAt)
                .rateLimitPerMinute(activeLimit)
                .currentWindowCount(0)
                .currentWindowStart(Instant.now())
                .ownerEmail(request != null && request.ownerEmail() != null ? request.ownerEmail().trim() : user.getEmail())
                .clientType(request != null && request.clientType() != null ? request.clientType() : "SERVER")
                .expectedRequestsPerDay(request != null ? request.expectedRequestsPerDay() : null)
                .expectedPeakPerMinute(request != null ? request.expectedPeakPerMinute() : null)
                .typicalRegions(request != null && request.typicalRegions() != null ? String.join(",", request.typicalRegions()) : null)
                .requestedRateLimit(requestedRate)
                .requestedRateLimitReason(requestedReason)
                .rateLimitApprovalStatus(approvalStatus)
                .rotationGracePeriodSeconds(request != null && request.rotationGracePeriodSeconds() != null ? request.rotationGracePeriodSeconds().longValue() : 86400L)
                .restrictions(restrictionsStr)
                .allowedEndpoints(allowedEndpointsJson)
                .spendCapUsd(request != null ? request.spendCapUsd() : null)
                .alertChannel(request != null && request.alertChannel() != null ? request.alertChannel() : "EMAIL")
                .alertWebhookUrl(request != null ? request.alertWebhookUrl() : null)
                // System-controlled severity policy; developers cannot override mitigation action
                .riskAction("ALLOW")
                .behavioralRiskScore(0)
                .tags(request != null && request.tags() != null ? String.join(",", request.tags()) : null)
                .build();
        apiKey = apiKeyRepository.save(apiKey);

        auditLogRepository.save(AuditLog.builder()
                .organizationId(organization.getId())
                .actorUserId(current.getUserId())
                .actorEmail(current.getEmail())
                .action("API_KEY_CREATED")
                .targetType("API_KEY")
                .targetId(apiKey.getId())
                .details("Issued key '" + apiKey.getName() + "' (" + apiKey.getKeyPrefix() + ") for " + service.getName()
                        + " [" + targetEnv + "] by " + user.getFullName() + " (" + user.getEmail() + ")")
                .build());

        ApiKeyResponse response = current.getRole() == Role.DEVELOPER
                ? ApiKeyResponse.forDeveloper(apiKey)
                : ApiKeyResponse.from(apiKey);
        return new ApiKeyCreatedResponse(response, generated.fullKey());
    }

    @Transactional(readOnly = true)
    public List<ApiKeyResponse> getMySubscribedKeys() {
        AuthenticatedUser current = currentUserProvider.get();
        return apiKeyRepository.findAllByUserId(current.getUserId()).stream()
                .map(current.getRole() == Role.DEVELOPER
                        ? ApiKeyResponse::forDeveloper
                        : ApiKeyResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<ApiKeyResponse> getProviderRateLimitRequests() {
        AuthenticatedUser current = currentUserProvider.get();
        if (current.getRole() != Role.PROVIDER && current.getRole() != Role.ADMIN) {
            throw new ForbiddenOperationException("Only Provider accounts can view rate-limit elevation requests");
        }
        List<ApiKey> keys = current.getRole() == Role.ADMIN
                ? apiKeyRepository.findAllRateLimitRequestsPlatformWide()
                : apiKeyRepository.findAllRateLimitRequestsForProvider(current.getUserId());
        return keys.stream()
                .map(ApiKeyResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<ProviderIssuedKeyResponse> getProviderIssuedKeys() {
        AuthenticatedUser current = currentUserProvider.get();
        if (current.getRole() != Role.PROVIDER && current.getRole() != Role.ADMIN) {
            throw new ForbiddenOperationException("Only Provider accounts can view issued keys for listed services");
        }
        List<ApiKey> keys = current.getRole() == Role.ADMIN
                ? apiKeyRepository.findAllKeysPlatformWide()
                : apiKeyRepository.findAllIssuedKeysForProvider(current.getUserId());
        return keys.stream()
                .map(ProviderIssuedKeyResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public ProviderIssuedKeyInspectResponse inspectProviderIssuedKey(String apiKeyId) {
        AuthenticatedUser current = currentUserProvider.get();
        if (current.getRole() != Role.PROVIDER && current.getRole() != Role.ADMIN) {
            throw new ForbiddenOperationException("Only authorized Provider or Admin accounts can inspect behavioral risk details");
        }

        ApiKey apiKey = apiKeyRepository.findWithOrgDetailsById(apiKeyId)
                .orElseThrow(() -> new ResourceNotFoundException("API Key not found: " + apiKeyId));

        ServiceListing service = apiKey.getServiceListing();
        if (service == null) {
            throw new ForbiddenOperationException("Detailed behavioral risk inspection is only available for service marketplace keys");
        }
        if (current.getRole() != Role.ADMIN && !service.getProviderUserId().equals(current.getUserId())) {
            throw new ForbiddenOperationException("You are not authorized to inspect behavioral risk telemetry for this API key");
        }

        Instant now = Instant.now();
        Instant startOfToday = now.truncatedTo(java.time.temporal.ChronoUnit.DAYS);
        long actualDailyRequests = usageLogRepository.countByApiKeyIdAndOccurredAtAfter(apiKey.getId(), startOfToday);

        int currentLiveRpm = 0;
        if (apiKey.getCurrentWindowStart() != null && !now.isAfter(apiKey.getCurrentWindowStart().plusSeconds(60))) {
            currentLiveRpm = apiKey.getCurrentWindowCount() != null ? apiKey.getCurrentWindowCount() : 0;
        }
        Integer latestEvaluatedRpm = apiKey.getLastEvaluatedRpm() != null
                ? apiKey.getLastEvaluatedRpm()
                : (apiKey.getLastEvaluatedAt() != null ? currentLiveRpm : null);
        Long latestEvaluatedDailyCount = apiKey.getLastEvaluatedDailyCount();

        int score = apiKey.getBehavioralRiskScore() != null ? apiKey.getBehavioralRiskScore() : 0;
        String severity = resolveRiskSeverity(score);
        String mitigationAction = GatewayEnforcementService.resolveSystemMitigationAction(score);

        int originalRateLimit = (apiKey.getRateLimitPerMinute() != null && apiKey.getRateLimitPerMinute() > 0)
                ? apiKey.getRateLimitPerMinute()
                : 60;
        int effectiveRateLimit;
        if (apiKey.getStatus() == ApiKeyStatus.SUSPENDED || apiKey.getStatus() == ApiKeyStatus.REVOKED || apiKey.getStatus() == ApiKeyStatus.EXPIRED) {
            effectiveRateLimit = 0;
        } else if ("THROTTLE".equals(mitigationAction)) {
            effectiveRateLimit = Math.min(10, originalRateLimit);
        } else {
            effectiveRateLimit = originalRateLimit;
        }

        List<RiskAnomalyDetail> detectedAnomalies = parseRiskAnomalies(apiKey.getLastRiskAnomalies());
        String explanation = buildDecisionExplanation(score, severity, mitigationAction, detectedAnomalies, apiKey.getLastEvaluatedAt(), effectiveRateLimit);
        String accessImpactSummary = buildAccessImpactSummary(apiKey.getStatus(), mitigationAction, effectiveRateLimit, originalRateLimit);

        List<AuditLog> securityAudits = auditLogRepository.findTop25ByTargetTypeAndTargetIdAndActionInOrderByCreatedAtDesc(
                "API_KEY",
                apiKey.getId(),
                List.of("RISK_ALERT_TRIGGERED", "KEY_THROTTLED", "KEY_AUTO_SUSPENDED", "API_KEY_REACTIVATED")
        );
        Instant latestSecurityEventAt = securityAudits.isEmpty() ? null : securityAudits.get(0).getCreatedAt();
        List<ProviderIssuedKeyInspectResponse.SecurityEventItem> securityEvents = securityAudits.stream()
                .map(a -> new ProviderIssuedKeyInspectResponse.SecurityEventItem(
                        a.getId(),
                        a.getAction(),
                        resolveSecurityEventTitle(a.getAction()),
                        resolveSecurityEventSeverity(a.getAction(), a.getRiskScore()),
                        a.getRiskScore(),
                        sanitizeAuditDetailForTimeline(a.getDetails()),
                        a.getCreatedAt()
                ))
                .toList();

        Project project = apiKey.getProject();
        Organization org = project != null ? project.getOrganization() : null;
        User owner = org != null ? org.getOwner() : null;

        return new ProviderIssuedKeyInspectResponse(
                apiKey.getId(),
                apiKey.getName(),
                apiKey.getKeyPrefix(),
                apiKey.getStatus(),
                apiKey.getClientType() != null ? apiKey.getClientType() : "SERVER",
                project != null ? project.getEnvironment() : Environment.DEVELOPMENT,
                apiKey.getCreatedAt(),
                apiKey.getExpiresAt(),
                apiKey.getLastUsedAt(),
                service.getId(),
                service.getName(),
                service.getCategory(),
                service.getStatus(),
                owner != null ? owner.getFullName() : (apiKey.getOwnerEmail() != null ? apiKey.getOwnerEmail() : "Unknown Developer"),
                owner != null ? owner.getEmail() : apiKey.getOwnerEmail(),
                apiKey.getOwnerEmail(),
                org != null ? org.getName() : null,
                project != null ? project.getName() : null,
                score,
                severity,
                mitigationAction,
                apiKey.getLastEvaluatedAt(),
                apiKey.getExpectedRequestsPerDay(),
                actualDailyRequests,
                apiKey.getExpectedPeakPerMinute(),
                currentLiveRpm,
                latestEvaluatedRpm,
                latestEvaluatedDailyCount,
                apiKey.getTypicalRegions(),
                apiKey.getLastObservedRegion(),
                originalRateLimit,
                effectiveRateLimit,
                detectedAnomalies,
                explanation,
                accessImpactSummary,
                latestSecurityEventAt,
                securityEvents,
                apiKey.getScopes(),
                apiKey.getAllowedEndpoints(),
                apiKey.getRestrictions()
        );
    }

    @Transactional
    public ApiKeyResponse approveRateLimitRequest(String keyId) {
        AuthenticatedUser current = currentUserProvider.get();
        ApiKey apiKey = apiKeyRepository.findById(keyId)
                .orElseThrow(() -> new ResourceNotFoundException("API Key not found: " + keyId));

        if (apiKey.getServiceListing() == null ||
                (!apiKey.getServiceListing().getProviderUserId().equals(current.getUserId()) && current.getRole() != Role.ADMIN)) {
            throw new ForbiddenOperationException("You are not authorized to approve rate limit requests for this service");
        }

        if (apiKey.getRequestedRateLimit() != null && apiKey.getRequestedRateLimit() > 0) {
            apiKey.setRateLimitPerMinute(apiKey.getRequestedRateLimit());
            apiKey.setRateLimitApprovalStatus("APPROVED");
            apiKeyRepository.save(apiKey);

            auditLogRepository.save(AuditLog.builder()
                    .organizationId(apiKey.getProject().getOrganization().getId())
                    .actorUserId(current.getUserId())
                    .actorEmail(current.getEmail())
                    .action("RATE_LIMIT_APPROVED")
                    .targetType("API_KEY")
                    .targetId(apiKey.getId())
                    .details("Approved rate limit increase to " + apiKey.getRateLimitPerMinute() + " req/min for key: " + apiKey.getName())
                    .build());
        }
        return ApiKeyResponse.from(apiKey);
    }

    @Transactional
    public ApiKeyResponse rejectRateLimitRequest(String keyId) {
        AuthenticatedUser current = currentUserProvider.get();
        ApiKey apiKey = apiKeyRepository.findById(keyId)
                .orElseThrow(() -> new ResourceNotFoundException("API Key not found: " + keyId));

        if (apiKey.getServiceListing() == null ||
                (!apiKey.getServiceListing().getProviderUserId().equals(current.getUserId()) && current.getRole() != Role.ADMIN)) {
            throw new ForbiddenOperationException("You are not authorized to reject rate limit requests for this service");
        }

        apiKey.setRateLimitApprovalStatus("REJECTED");
        apiKeyRepository.save(apiKey);

        auditLogRepository.save(AuditLog.builder()
                .organizationId(apiKey.getProject().getOrganization().getId())
                .actorUserId(current.getUserId())
                .actorEmail(current.getEmail())
                .action("RATE_LIMIT_REJECTED")
                .targetType("API_KEY")
                .targetId(apiKey.getId())
                .details("Rejected rate limit increase for key: " + apiKey.getName())
                .build());

        return ApiKeyResponse.from(apiKey);
    }

    /**
     * Executes / tests a service in the Testing Console with an API key, enforcing full gateway policy.
     */
    @Transactional
    public ServiceInvocationResponse invokeService(
            String serviceId,
            String apiKeyHeader,
            ServiceInvocationRequest request,
            String clientIp,
            String origin,
            String region,
            String appId
    ) {
        ServiceListing service = serviceRepository.findById(serviceId)
                .orElseThrow(() -> new ResourceNotFoundException("Service listing not found: " + serviceId));

        if (service.getStatus() == ServiceStatus.DRAFT) {
            throw new GatewayPolicyException(403, "SERVICE_NOT_PUBLISHED",
                    "This service is currently in DRAFT status and cannot serve API requests.");
        }

        Optional<ApiKey> resolved = validationService.resolveKey(apiKeyHeader);
        if (resolved.isEmpty()) {
            throw new GatewayPolicyException(401, "UNAUTHORIZED", "Invalid or missing X-API-Key. Please subscribe to get a valid key.");
        }

        ApiKey apiKey = resolved.get();

        String targetPath = (request != null && request.endpoint() != null && !request.endpoint().isBlank())
                ? request.endpoint()
                : service.getEndpointUrl();
        String httpMethod = (request != null && request.method() != null && !request.method().isBlank())
                ? request.method().toUpperCase()
                : "POST";

        // Gateway enforcement: rate limit, client restriction, endpoint (provider & key), risk scoring, high-risk action
        GatewayEnforcementService.EnforcementResult enforcement = gatewayEnforcementService.enforce(
                apiKey,
                clientIp != null ? clientIp : "127.0.0.1",
                origin != null ? origin : "http://localhost:4200",
                appId,
                targetPath,
                httpMethod,
                region != null ? region : TrustedRegionResolver.UNKNOWN_REGION,
                true // isConsoleTest: enables interactive console testing without transport mismatch failure
        );

        long latency = Math.max(15, (long) (Math.random() * 85) + 30);

        if (!enforcement.allowed()) {
            usageLoggingService.recordUsage(
                    apiKey,
                    targetPath,
                    httpMethod,
                    enforcement.httpStatus(),
                    latency
            );
            throw new GatewayPolicyException(
                    enforcement.httpStatus(),
                    enforcement.errorCode(),
                    enforcement.errorMessage(),
                    enforcement.effectiveRateLimit()
            );
        }

        usageLoggingService.recordUsage(
                apiKey,
                targetPath,
                httpMethod,
                200,
                latency
        );

        Object responseData = buildSimulatedResponse(service, request != null ? request.payload() : null, httpMethod, targetPath);

        int effectiveLimit = enforcement.effectiveRateLimit() != null
                ? enforcement.effectiveRateLimit()
                : (apiKey.getRateLimitPerMinute() != null && apiKey.getRateLimitPerMinute() > 0 ? apiKey.getRateLimitPerMinute() : 60);

        Map<String, Object> metrics = new LinkedHashMap<>();
        metrics.put("tokensUsed", (int) (Math.random() * 120) + 40);
        metrics.put("rateLimitRemaining", Math.max(0, effectiveLimit - apiKey.getCurrentWindowCount()));
        metrics.put("rateLimitLimit", effectiveLimit);
        metrics.put("serviceTier", service.getPricingTier());
        if ("THROTTLE".equals(enforcement.mitigationAction())) {
            metrics.put("accessStatus", "THROTTLED");
            metrics.put("securityMessage", "Traffic is temporarily restricted to an effective limit of " + effectiveLimit + " req/min due to unusual request activity.");
        } else if ("ALERT_ONLY".equals(enforcement.mitigationAction())) {
            metrics.put("accessStatus", "WARNING");
            metrics.put("securityMessage", "Unusual request activity was detected and logged. Your request succeeded under active policy limits.");
        } else {
            metrics.put("accessStatus", "NORMAL");
        }

        return new ServiceInvocationResponse(
                200,
                latency,
                service.getName(),
                service.getCategory().name(),
                Instant.now(),
                responseData,
                metrics
        );
    }

    private Object buildSimulatedResponse(ServiceListing service, String inputPayload, String httpMethod, String targetPath) {
        if (service.getSampleResponse() != null && !service.getSampleResponse().isBlank()
                && !(httpMethod != null && "GET".equalsIgnoreCase(httpMethod) && targetPath != null && targetPath.contains("models"))) {
            try {
                return objectMapper.readValue(service.getSampleResponse(), Object.class);
            } catch (Exception ignored) {
                return Map.of("rawOutput", service.getSampleResponse());
            }
        }

        if ("GET".equalsIgnoreCase(httpMethod)) {
            if (targetPath != null && targetPath.contains("models")) {
                return Map.of(
                        "object", "list",
                        "data", List.of(
                                Map.of(
                                        "id", service.getSlug(),
                                        "object", "model",
                                        "created", service.getCreatedAt() != null ? service.getCreatedAt().getEpochSecond() : Instant.now().getEpochSecond(),
                                        "owned_by", service.getProviderName()
                                )
                        )
                );
            }
            return Map.of(
                    "status", "ONLINE",
                    "endpoint", targetPath != null ? targetPath : service.getEndpointUrl(),
                    "model", service.getName(),
                    "category", service.getCategory().name(),
                    "description", service.getDescription() != null ? service.getDescription() : "Endpoint operational",
                    "timestamp", Instant.now().toString()
            );
        }

        return switch (service.getCategory()) {
            case AI_LLM -> {
                if (targetPath != null && targetPath.contains("embeddings")) {
                    yield Map.of(
                            "object", "list",
                            "data", List.of(
                                    Map.of(
                                            "object", "embedding",
                                            "index", 0,
                                            "embedding", List.of(0.0023, -0.0124, 0.0451, 0.0098, -0.0312, 0.0815, -0.0042, 0.0195)
                                    )
                            ),
                            "model", service.getName(),
                            "usage", Map.of("prompt_tokens", 8, "total_tokens", 8)
                    );
                }
                yield Map.of(
                        "id", "chatcmpl-" + UUID.randomUUID().toString().substring(0, 10),
                        "model", service.getName(),
                        "choices", List.of(Map.of(
                                "message", Map.of(
                                        "role", "assistant",
                                        "content", "Inference successful from " + service.getName() + ". Processed payload: " + (inputPayload != null ? inputPayload : "default prompt")
                                ),
                                "finish_reason", "stop"
                        ))
                );
            }
            case COMPUTER_VISION -> Map.of(
                    "model", service.getName(),
                    "detections", List.of(
                            Map.of("label", "object_primary", "confidence", 0.984, "box", List.of(120, 45, 340, 290)),
                            Map.of("label", "context_background", "confidence", 0.892, "box", List.of(0, 0, 800, 600))
                    )
            );
            case NLP -> Map.of(
                    "sentiment", "POSITIVE",
                    "score", 0.961,
                    "entities", List.of(Map.of("entity", "KeyForge", "type", "ORGANIZATION")),
                    "language", "en"
            );
            case SPEECH -> Map.of(
                    "transcription", "Speech processed with 99.2% accuracy.",
                    "duration_seconds", 3.4,
                    "words_count", 8
            );
            default -> Map.of(
                    "status", "success",
                    "code", 200,
                    "message", "Service " + service.getName() + " executed successfully.",
                    "result", Map.of("processedAt", Instant.now().toString())
            );
        };
    }

    private void validateEndpointUrl(String endpointUrl) {
        if (endpointUrl == null || endpointUrl.isBlank() || endpointUrl.contains(" ")) {
            throw new BadRequestException("Base Endpoint URL must be a valid URL starting with http:// or https://");
        }
        try {
            java.net.URI uri = new java.net.URI(endpointUrl);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || (!scheme.equalsIgnoreCase("http") && !scheme.equalsIgnoreCase("https"))) {
                throw new BadRequestException("Base Endpoint URL must start with http:// or https://");
            }
            if (host == null || host.isBlank() || (!host.contains(".") && !host.equalsIgnoreCase("localhost"))) {
                throw new BadRequestException("Base Endpoint URL must include a valid hostname (e.g. https://api.yourdomain.com)");
            }
        } catch (java.net.URISyntaxException e) {
            throw new BadRequestException("Base Endpoint URL is not in a valid URL format");
        }
    }

    private String normalizeHealthCheckPath(String healthCheckPath) {
        if (healthCheckPath == null || healthCheckPath.isBlank()) {
            return null;
        }
        String clean = healthCheckPath.trim();
        if (clean.contains(" ") || clean.startsWith("http://") || clean.startsWith("https://")) {
            throw new BadRequestException("Health check path must be a relative route path (e.g. /health), not a full URL");
        }
        return clean.startsWith("/") ? clean : "/" + clean;
    }

    private void validateOptionalJson(String rawJson, String fieldLabel) {
        if (rawJson == null || rawJson.isBlank()) {
            return;
        }
        try {
            objectMapper.readTree(rawJson.trim());
        } catch (Exception e) {
            throw new BadRequestException(fieldLabel + " must contain valid JSON.");
        }
    }

    private Integer normalizeSampleErrorStatusCode(Integer statusCode, String sampleErrorResponse) {
        if (statusCode == null) {
            return (sampleErrorResponse != null && !sampleErrorResponse.isBlank()) ? 400 : null;
        }
        if (statusCode < 400 || statusCode > 599) {
            throw new BadRequestException("Sample error HTTP status code must be between 400 and 599.");
        }
        return statusCode;
    }

    private String resolveHeaderName(UpstreamAuthType authType, String rawHeaderName) {
        if (authType != UpstreamAuthType.API_KEY) {
            return null;
        }
        return (rawHeaderName != null && !rawHeaderName.isBlank()) ? rawHeaderName.trim() : "X-API-Key";
    }

    private String encryptNewSecret(UpstreamAuthType authType, String rawSecret, String existingEncrypted) {
        if (authType == UpstreamAuthType.NONE) {
            return null;
        }
        if (rawSecret != null && !rawSecret.isBlank()) {
            return credentialEncryptionService.encrypt(rawSecret.trim());
        }
        if (existingEncrypted != null && !existingEncrypted.isBlank()) {
            return existingEncrypted;
        }
        throw new BadRequestException("Upstream authentication credential secret is required for " + authType + ".");
    }

    private String trimToNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }

    public String normalizeEndpoints(List<DeclaredEndpointPermission> endpoints, ServiceCategory category, String baseEndpointUrl) {
        return normalizeEndpointsWithMapper(this.objectMapper, endpoints, category, baseEndpointUrl);
    }

    public static String normalizeEndpointsWithMapper(ObjectMapper objectMapper, List<DeclaredEndpointPermission> endpoints, ServiceCategory category, String baseEndpointUrl) {
        List<DeclaredEndpointPermission> normalized = new ArrayList<>();

        if (endpoints != null && !endpoints.isEmpty()) {
            for (DeclaredEndpointPermission ep : endpoints) {
                if (ep.endpoint() == null || ep.endpoint().isBlank()) continue;
                String path = ep.endpoint().trim();
                if (!path.startsWith("/")) path = "/" + path;

                List<String> methods = new ArrayList<>();
                if (ep.methods() != null && !ep.methods().isEmpty()) {
                    for (String m : ep.methods()) {
                        String clean = m.trim().toUpperCase();
                        if (!methods.contains(clean)) methods.add(clean);
                    }
                }
                if (methods.isEmpty()) {
                    methods.add(path.contains("model") || path.contains("health") ? "GET" : "POST");
                }
                normalized.add(new DeclaredEndpointPermission(path, methods));
            }
        }

        // If no endpoints were provided, dynamically generate standard endpoints based on category
        if (normalized.isEmpty()) {
            if (category == ServiceCategory.AI_LLM) {
                normalized.add(new DeclaredEndpointPermission("/chat/completions", List.of("POST")));
                normalized.add(new DeclaredEndpointPermission("/embeddings", List.of("POST")));
                normalized.add(new DeclaredEndpointPermission("/models", List.of("GET")));
            } else if (category == ServiceCategory.COMPUTER_VISION) {
                normalized.add(new DeclaredEndpointPermission("/vision/detect", List.of("POST")));
                normalized.add(new DeclaredEndpointPermission("/vision/ocr", List.of("POST")));
            } else if (category == ServiceCategory.SPEECH) {
                normalized.add(new DeclaredEndpointPermission("/audio/transcriptions", List.of("POST")));
                normalized.add(new DeclaredEndpointPermission("/audio/speech", List.of("POST")));
            } else if (category == ServiceCategory.NLP) {
                normalized.add(new DeclaredEndpointPermission("/nlp/sentiment", List.of("POST")));
                normalized.add(new DeclaredEndpointPermission("/nlp/entities", List.of("POST")));
            } else {
                normalized.add(new DeclaredEndpointPermission("/resources", List.of("GET", "POST")));
                normalized.add(new DeclaredEndpointPermission("/health", List.of("GET")));
            }
        }

        try {
            return objectMapper.writeValueAsString(normalized);
        } catch (Exception e) {
            return "[]";
        }
    }

    public List<DeclaredEndpointPermission> filterAllowedEndpointsAgainstProvider(
            List<DeclaredEndpointPermission> requested,
            String providerEndpointsJson
    ) {
        if (requested == null || requested.isEmpty()) return Collections.emptyList();
        if (providerEndpointsJson == null || providerEndpointsJson.isBlank() || providerEndpointsJson.equals("*")) {
            return requested;
        }

        List<DeclaredEndpointPermission> providerEndpoints;
        try {
            providerEndpoints = objectMapper.readValue(providerEndpointsJson, new TypeReference<List<DeclaredEndpointPermission>>() {});
        } catch (Exception e) {
            return requested;
        }

        List<DeclaredEndpointPermission> filtered = new ArrayList<>();
        for (DeclaredEndpointPermission req : requested) {
            if (req.endpoint() == null || req.endpoint().isBlank()) continue;
            List<String> allowedMethods = new ArrayList<>();
            for (DeclaredEndpointPermission prov : providerEndpoints) {
                if (prov.endpoint() != null && prov.endpoint().equalsIgnoreCase(req.endpoint())) {
                    if (prov.methods() == null || prov.methods().isEmpty() || prov.methods().contains("*") || prov.methods().contains("ALL")) {
                        if (req.methods() != null) {
                            for (String m : req.methods()) {
                                String clean = m.trim().toUpperCase();
                                if (!allowedMethods.contains(clean)) allowedMethods.add(clean);
                            }
                        }
                    } else {
                        if (req.methods() != null) {
                            for (String m : req.methods()) {
                                String clean = m.trim().toUpperCase();
                                if (prov.methods().stream().anyMatch(pm -> pm.equalsIgnoreCase(clean))) {
                                    if (!allowedMethods.contains(clean)) allowedMethods.add(clean);
                                }
                            }
                        }
                    }
                    break;
                }
            }
            if (!allowedMethods.isEmpty()) {
                filtered.add(new DeclaredEndpointPermission(req.endpoint(), allowedMethods));
            }
        }
        return filtered.isEmpty() ? requested : filtered;
    }

    private String resolveProviderOrgId(String providerUserId) {
        return membershipRepository.findAllByUserIdWithOrganization(providerUserId).stream()
                .findFirst()
                .map(m -> m.getOrganization().getId())
                .orElse("provider-org");
    }

    private List<String> detectEditedFields(
            ServiceListing existing,
            String name,
            ServiceCategory category,
            String description,
            String endpointUrl,
            String healthCheckPath,
            String pricingTier,
            String billingUnit,
            Double pricePerUnitUsd,
            int defRateLimit,
            int maxRateLimit,
            String declaredEndpointsJson,
            UpstreamAuthType authType,
            String headerName,
            String rawNewSecret,
            ServiceStatus newStatus,
            String documentation,
            String samplePayload,
            String sampleResponse,
            String sampleErrorResponse,
            Integer errorCode,
            Integer maxExpiryDays,
            Boolean allowNeverExpires,
            Boolean requireIpAllowlist
    ) {
        List<String> changes = new ArrayList<>();
        if (!Objects.equals(existing.getName(), name)) changes.add("name");
        if (!Objects.equals(existing.getCategory(), category)) changes.add("category");
        if (!Objects.equals(existing.getDescription(), description)) changes.add("description");
        if (!Objects.equals(existing.getEndpointUrl(), endpointUrl)) changes.add("endpoint URL");
        if (!Objects.equals(existing.getHealthCheckPath(), healthCheckPath)) changes.add("health check path");
        if (!Objects.equals(existing.getPricingTier(), pricingTier)
                || !Objects.equals(existing.getBillingUnit(), billingUnit)
                || !Objects.equals(existing.getPricePerUnitUsd(), pricePerUnitUsd)) {
            changes.add("pricing");
        }
        if (!Objects.equals(existing.getDefaultRateLimit(), defRateLimit)
                || !Objects.equals(existing.getMaxRateLimit(), maxRateLimit)) {
            changes.add("rate limits");
        }
        if (!Objects.equals(existing.getDeclaredEndpoints(), declaredEndpointsJson)) changes.add("endpoints");
        if (!Objects.equals(existing.getUpstreamAuthType(), authType)
                || !Objects.equals(existing.getUpstreamHeaderName(), headerName)
                || (rawNewSecret != null && !rawNewSecret.isBlank())) {
            changes.add("upstream authentication");
        }
        if (newStatus != null && !Objects.equals(existing.getStatus(), newStatus)) changes.add("status");
        if (!Objects.equals(existing.getDocumentation(), documentation)) changes.add("documentation");
        if (!Objects.equals(existing.getSamplePayload(), trimToNull(samplePayload))
                || !Objects.equals(existing.getSampleResponse(), trimToNull(sampleResponse))
                || !Objects.equals(existing.getSampleErrorResponse(), trimToNull(sampleErrorResponse))
                || !Objects.equals(existing.getSampleErrorStatusCode(), errorCode)) {
            changes.add("sample payloads/responses");
        }
        if ((maxExpiryDays != null && !Objects.equals(existing.getMaxExpiryDays(), maxExpiryDays))
                || existing.isAllowNeverExpires() != Boolean.TRUE.equals(allowNeverExpires)
                || existing.isRequireIpAllowlistForProduction() != Boolean.TRUE.equals(requireIpAllowlist)) {
            changes.add("security/expiry policy");
        }
        return changes;
    }

    private String resolveRiskSeverity(int riskScore) {
        if (riskScore >= 70) return "Critical";
        if (riskScore >= 45) return "High";
        if (riskScore >= 25) return "Moderate";
        return "Normal";
    }

    private List<RiskAnomalyDetail> parseRiskAnomalies(String rawJson) {
        if (rawJson == null || rawJson.isBlank()) {
            return List.of();
        }
        try {
            return objectMapper.readValue(rawJson, new TypeReference<List<RiskAnomalyDetail>>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private String buildDecisionExplanation(
            int score,
            String severity,
            String mitigationAction,
            List<RiskAnomalyDetail> anomalies,
            Instant lastEvaluatedAt,
            int effectiveRateLimit
    ) {
        if (lastEvaluatedAt == null) {
            return "No live API requests have been evaluated for this key yet. Normal access is permitted under the provider-approved limit.";
        }
        if (anomalies.isEmpty()) {
            return "Traffic during the latest evaluation stayed within all declared baselines, so the system maintained normal API access.";
        }
        String summaryReasons = anomalies.stream().map(RiskAnomalyDetail::reason).collect(java.util.stream.Collectors.joining(" "));
        return switch (mitigationAction) {
            case "AUTO_SUSPEND" -> summaryReasons + " Because the deviation reached Critical severity, the system automatically suspended this key.";
            case "THROTTLE" -> summaryReasons + " Because the deviation reached High severity, traffic was throttled to " + effectiveRateLimit + " req/min.";
            case "ALERT_ONLY" -> summaryReasons + " Because the deviation reached Moderate severity, the system logged a warning while allowing requests.";
            default -> summaryReasons;
        };
    }

    private String buildAccessImpactSummary(ApiKeyStatus status, String mitigationAction, int effectiveRateLimit, int originalRateLimit) {
        if (status == ApiKeyStatus.SUSPENDED) {
            return "Access Blocked — Key Suspended. All incoming API calls are rejected with HTTP 403 until an authorized owner or administrator reactivates this key.";
        }
        if (status == ApiKeyStatus.REVOKED) {
            return "Access Revoked — API key has been permanently deactivated.";
        }
        if (status == ApiKeyStatus.EXPIRED) {
            return "Access Expired — API key validity window has ended.";
        }
        return switch (mitigationAction) {
            case "THROTTLE" -> "Traffic Restricted — Effective rate limit temporarily reduced from " + originalRateLimit + " req/min to " + effectiveRateLimit + " req/min.";
            case "ALERT_ONLY" -> "Monitoring Alert Active — Requests remain permitted up to " + effectiveRateLimit + " req/min, and security events are logged.";
            default -> "Normal Access — Requests are served up to the provider-approved limit of " + originalRateLimit + " req/min.";
        };
    }

    private String resolveSecurityEventTitle(String action) {
        if (action == null) return "Security Event";
        return switch (action) {
            case "KEY_AUTO_SUSPENDED" -> "Key Automatically Suspended";
            case "KEY_THROTTLED" -> "Traffic Throttled by Policy";
            case "RISK_ALERT_TRIGGERED" -> "Suspicious Activity Alert Recorded";
            case "API_KEY_REACTIVATED" -> "Key Reactivated";
            default -> action.replace('_', ' ');
        };
    }

    private String resolveSecurityEventSeverity(String action, Integer recordedRiskScore) {
        if (recordedRiskScore != null) {
            return resolveRiskSeverity(recordedRiskScore);
        }
        if (action == null) return "Normal";
        return switch (action) {
            case "KEY_AUTO_SUSPENDED" -> "Critical";
            case "KEY_THROTTLED" -> "High";
            case "RISK_ALERT_TRIGGERED" -> "Moderate";
            default -> "Normal";
        };
    }

    private String sanitizeAuditDetailForTimeline(String details) {
        if (details == null || details.isBlank()) {
            return "Security policy evaluation recorded.";
        }
        return details.replaceAll("\\s*\\(risk score \\d+/100\\)", "").trim();
    }
}
