package com.credx.keyforge.service;

import com.credx.keyforge.dto.marketplace.TestConnectionRequest;
import com.credx.keyforge.dto.marketplace.TestConnectionResponse;
import com.credx.keyforge.entity.Role;
import com.credx.keyforge.entity.ServiceListing;
import com.credx.keyforge.entity.UpstreamAuthType;
import com.credx.keyforge.exception.BadRequestException;
import com.credx.keyforge.exception.ForbiddenOperationException;
import com.credx.keyforge.exception.ResourceNotFoundException;
import com.credx.keyforge.repository.ServiceListingRepository;
import com.credx.keyforge.security.AuthenticatedUser;
import com.credx.keyforge.security.CurrentUserProvider;
import com.credx.keyforge.security.SsrfGuard;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.time.Duration;

@Service
@RequiredArgsConstructor
public class ConnectionTestService {

    private static final Duration TIMEOUT = Duration.ofSeconds(5);

    private final SsrfGuard ssrfGuard;
    private final ServiceListingRepository serviceRepository;
    private final CredentialEncryptionService encryptionService;
    private final CurrentUserProvider currentUserProvider;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(TIMEOUT)
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    @Transactional(readOnly = true)
    public TestConnectionResponse testConnection(TestConnectionRequest request) {
        AuthenticatedUser current = currentUserProvider.get();
        if (current.getRole() != Role.PROVIDER && current.getRole() != Role.ADMIN) {
            throw new ForbiddenOperationException("Only Provider accounts can test upstream connections");
        }

        String fullUrl = buildTargetUrl(request.endpointUrl(), request.healthCheckPath());
        URI targetUri = ssrfGuard.validateExternalUrl(fullUrl);

        String method = (request.method() != null && request.method().equalsIgnoreCase("HEAD")) ? "HEAD" : "GET";

        UpstreamAuthType authType = request.upstreamAuthType() != null ? request.upstreamAuthType() : UpstreamAuthType.NONE;
        String headerName = request.upstreamHeaderName();
        String secret = request.upstreamSecret();

        // When editing an existing service without re-typing its stored secret, load encrypted secret securely
        if (authType != UpstreamAuthType.NONE && (secret == null || secret.isBlank())
                && request.serviceId() != null && !request.serviceId().isBlank()) {
            ServiceListing existing = serviceRepository.findById(request.serviceId())
                    .orElseThrow(() -> new ResourceNotFoundException("Service listing not found: " + request.serviceId()));
            if (!current.getUserId().equals(existing.getProviderUserId()) && current.getRole() != Role.ADMIN) {
                throw new ForbiddenOperationException("Not authorized to access this service's credentials");
            }
            if (existing.getUpstreamSecretEncrypted() != null) {
                secret = encryptionService.decrypt(existing.getUpstreamSecretEncrypted());
            }
            if ((headerName == null || headerName.isBlank()) && existing.getUpstreamHeaderName() != null) {
                headerName = existing.getUpstreamHeaderName();
            }
        }

        HttpRequest.Builder builder = HttpRequest.newBuilder(targetUri)
                .timeout(TIMEOUT)
                .header("User-Agent", "KeyForge-Connectivity-Check/1.0");

        if ("HEAD".equals(method)) {
            builder.method("HEAD", HttpRequest.BodyPublishers.noBody());
        } else {
            builder.GET();
        }

        if (authType == UpstreamAuthType.API_KEY) {
            if (secret == null || secret.isBlank()) {
                throw new BadRequestException("Upstream API Key secret is required for API Key authentication test.");
            }
            String cleanHeader = (headerName != null && !headerName.isBlank()) ? headerName.trim() : "X-API-Key";
            builder.header(cleanHeader, secret.trim());
        } else if (authType == UpstreamAuthType.BEARER_TOKEN) {
            if (secret == null || secret.isBlank()) {
                throw new BadRequestException("Upstream Bearer Token is required for Bearer Token authentication test.");
            }
            builder.header("Authorization", "Bearer " + secret.trim());
        }

        long start = System.currentTimeMillis();
        try {
            HttpResponse<Void> response = httpClient.send(builder.build(), HttpResponse.BodyHandlers.discarding());
            long latencyMs = System.currentTimeMillis() - start;
            int status = response.statusCode();

            if (status >= 300 && status < 400) {
                return new TestConnectionResponse(
                        false,
                        status,
                        latencyMs,
                        targetUri.toString(),
                        "Upstream returned a redirect (" + status + "), which is blocked by SSRF safety policy."
                );
            }

            boolean ok = status >= 200 && status < 400;
            String msg = ok
                    ? "Connection succeeded (" + method + " -> HTTP " + status + ")"
                    : "Upstream responded with HTTP " + status + ". Check authentication credentials or route path.";
            return new TestConnectionResponse(ok, status, latencyMs, targetUri.toString(), msg);
        } catch (HttpTimeoutException e) {
            long latencyMs = System.currentTimeMillis() - start;
            return new TestConnectionResponse(false, null, latencyMs, targetUri.toString(),
                    "Connection timed out after 5 seconds.");
        } catch (Exception e) {
            long latencyMs = System.currentTimeMillis() - start;
            return new TestConnectionResponse(false, null, latencyMs, targetUri.toString(),
                    "Connection failed: " + (e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName()));
        }
    }

    private String buildTargetUrl(String baseUrl, String healthCheckPath) {
        if (baseUrl == null || baseUrl.isBlank()) {
            throw new BadRequestException("Base Endpoint URL is required");
        }
        String cleanBase = baseUrl.trim();
        if (healthCheckPath == null || healthCheckPath.isBlank()) {
            return cleanBase;
        }
        String path = healthCheckPath.trim();
        if (path.startsWith("http://") || path.startsWith("https://")) {
            throw new BadRequestException("Health check path must be a relative path (e.g. /health), not a full URL.");
        }
        try {
            URI baseUri = URI.create(cleanBase);
            String origin = baseUri.getScheme() + "://" + baseUri.getAuthority();
            if (!path.startsWith("/")) {
                path = "/" + path;
            }
            return origin + path;
        } catch (Exception e) {
            throw new BadRequestException("Invalid Base Endpoint URL");
        }
    }
}
