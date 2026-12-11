package com.credx.keyforge.service;

import com.credx.keyforge.dto.marketplace.TestConnectionRequest;
import com.credx.keyforge.dto.marketplace.TestConnectionResponse;
import com.credx.keyforge.dto.marketplace.TestEndpointRequest;
import com.credx.keyforge.dto.marketplace.TestEndpointResponse;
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
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class ConnectionTestService {

    private static final Duration TIMEOUT = Duration.ofSeconds(5);
    private static final int MAX_RESPONSE_BYTES = 16_384; // 16 KB response cap
    private static final Set<String> ALLOWED_ENDPOINT_METHODS = Set.of("GET", "POST", "PUT", "DELETE", "HEAD");
    private static final Set<String> MUTATING_METHODS = Set.of("POST", "PUT", "DELETE");

    private final SsrfGuard ssrfGuard;
    private final ServiceListingRepository serviceRepository;
    private final CredentialEncryptionService encryptionService;
    private final CurrentUserProvider currentUserProvider;
    private final ObjectMapper objectMapper;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(TIMEOUT)
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    private record AuthCredentials(UpstreamAuthType authType, String headerName, String secret) {}

    @Transactional(readOnly = true)
    public TestConnectionResponse testConnection(TestConnectionRequest request) {
        AuthenticatedUser current = currentUserProvider.get();
        requireProviderOrAdmin(current);

        String fullUrl = buildTargetUrl(request.endpointUrl(), request.healthCheckPath());
        URI targetUri = ssrfGuard.validateExternalUrl(fullUrl);
        String method = (request.method() != null && request.method().equalsIgnoreCase("HEAD")) ? "HEAD" : "GET";

        AuthCredentials creds = resolveCredentials(
                current,
                request.serviceId(),
                request.upstreamAuthType(),
                request.upstreamHeaderName(),
                request.upstreamSecret()
        );

        HttpRequest.Builder builder = HttpRequest.newBuilder(targetUri)
                .timeout(TIMEOUT)
                .header("User-Agent", "KeyForge-Connectivity-Check/1.0");

        if ("HEAD".equals(method)) {
            builder.method("HEAD", HttpRequest.BodyPublishers.noBody());
        } else {
            builder.GET();
        }
        applyAuthHeaders(builder, creds);

        long start = System.currentTimeMillis();
        try {
            HttpResponse<Void> response = httpClient.send(builder.build(), HttpResponse.BodyHandlers.discarding());
            long latencyMs = System.currentTimeMillis() - start;
            int status = response.statusCode();

            if (status >= 300 && status < 400) {
                return new TestConnectionResponse(
                        false, status, latencyMs, targetUri.toString(),
                        "Upstream returned a redirect (" + status + "), which is blocked by SSRF safety policy."
                );
            }

            boolean ok = status >= 200 && status < 400;
            String msg = ok
                    ? "Connection succeeded (" + method + " -> HTTP " + status + ")"
                    : "Upstream responded with HTTP " + status + ". Check authentication credentials or route path.";
            return new TestConnectionResponse(ok, status, latencyMs, targetUri.toString(), msg);
        } catch (HttpTimeoutException e) {
            return new TestConnectionResponse(false, null, System.currentTimeMillis() - start, targetUri.toString(),
                    "Connection timed out after 5 seconds.");
        } catch (Exception e) {
            return new TestConnectionResponse(false, null, System.currentTimeMillis() - start, targetUri.toString(),
                    "Connection failed: " + safeErrorMessage(e));
        }
    }

    @Transactional(readOnly = true)
    public TestEndpointResponse testEndpoint(TestEndpointRequest request) {
        AuthenticatedUser current = currentUserProvider.get();
        requireProviderOrAdmin(current);

        String method = request.method().trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_ENDPOINT_METHODS.contains(method)) {
            throw new BadRequestException("Unsupported HTTP method for endpoint testing: " + method);
        }

        ServiceListing existingService = null;
        if (request.serviceId() != null && !request.serviceId().isBlank()) {
            existingService = serviceRepository.findById(request.serviceId())
                    .orElseThrow(() -> new ResourceNotFoundException("Service listing not found: " + request.serviceId()));
            if (!current.getUserId().equals(existingService.getProviderUserId()) && current.getRole() != Role.ADMIN) {
                throw new ForbiddenOperationException("Not authorized to test endpoints for this service");
            }
        }

        if (MUTATING_METHODS.contains(method)) {
            boolean sandboxDesignated = request.isSandbox() != null
                    ? Boolean.TRUE.equals(request.isSandbox())
                    : (existingService != null && existingService.isSandbox());
            if (!sandboxDesignated) {
                throw new ForbiddenOperationException(
                        method + " endpoint testing is restricted to explicitly designated Test / Sandbox services."
                );
            }
            if (!Boolean.TRUE.equals(request.confirmMutation())) {
                throw new BadRequestException(
                        "Explicit confirmation is required before executing a " + method + " request."
                );
            }
        }

        String combinedUrl = buildEndpointTargetUrl(request.endpointUrl(), request.endpointPath());
        URI targetUri = ssrfGuard.validateExternalUrl(combinedUrl);

        AuthCredentials creds = resolveCredentials(
                current,
                request.serviceId(),
                request.upstreamAuthType(),
                request.upstreamHeaderName(),
                request.upstreamSecret(),
                existingService
        );

        HttpRequest.Builder builder = HttpRequest.newBuilder(targetUri)
                .timeout(TIMEOUT)
                .header("User-Agent", "KeyForge-Endpoint-Test/1.0")
                .header("Accept", "application/json, text/plain;q=0.9, */*;q=0.8");

        if ("POST".equals(method) || "PUT".equals(method)) {
            String body = (request.samplePayload() != null && !request.samplePayload().isBlank())
                    ? request.samplePayload().trim()
                    : "{}";
            try {
                objectMapper.readTree(body);
            } catch (Exception e) {
                throw new BadRequestException("Sample Request Payload must be valid JSON before testing " + method + ".");
            }
            builder.header("Content-Type", "application/json");
            builder.method(method, HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8));
        } else {
            builder.method(method, HttpRequest.BodyPublishers.noBody());
        }

        applyAuthHeaders(builder, creds);

        long start = System.currentTimeMillis();
        try {
            HttpResponse<InputStream> response = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofInputStream());
            long latencyMs = System.currentTimeMillis() - start;
            int status = response.statusCode();

            BoundedBody bounded = readBoundedBody(response.body());

            if (status >= 300 && status < 400) {
                return new TestEndpointResponse(
                        false, status, latencyMs, method, targetUri.toString(),
                        bounded.text(), bounded.truncated(),
                        "Redirect (" + status + ") blocked by SSRF protection."
                );
            }

            boolean ok = status >= 200 && status < 300;
            String message = ok
                    ? method + " " + targetUri.getPath() + " succeeded (HTTP " + status + ")"
                    : method + " " + targetUri.getPath() + " returned HTTP " + status;
            return new TestEndpointResponse(ok, status, latencyMs, method, targetUri.toString(), bounded.text(), bounded.truncated(), message);
        } catch (HttpTimeoutException e) {
            return new TestEndpointResponse(false, null, System.currentTimeMillis() - start, method, targetUri.toString(),
                    "", false, "Request timed out after 5 seconds.");
        } catch (Exception e) {
            return new TestEndpointResponse(false, null, System.currentTimeMillis() - start, method, targetUri.toString(),
                    "", false, "Endpoint test failed: " + safeErrorMessage(e));
        }
    }

    private record BoundedBody(String text, boolean truncated) {}

    private BoundedBody readBoundedBody(InputStream stream) {
        if (stream == null) {
            return new BoundedBody("", false);
        }
        try (stream) {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[2048];
            int total = 0;
            boolean truncated = false;
            int read;
            while ((read = stream.read(chunk, 0, Math.min(chunk.length, MAX_RESPONSE_BYTES - total))) != -1) {
                buffer.write(chunk, 0, read);
                total += read;
                if (total >= MAX_RESPONSE_BYTES) {
                    if (stream.read() != -1) {
                        truncated = true;
                    }
                    break;
                }
            }
            String text = buffer.toString(StandardCharsets.UTF_8);
            if (truncated) {
                text = text + "\n... [truncated at 16 KB]";
            }
            return new BoundedBody(text, truncated);
        } catch (Exception e) {
            return new BoundedBody("", false);
        }
    }

    private void requireProviderOrAdmin(AuthenticatedUser current) {
        if (current.getRole() != Role.PROVIDER && current.getRole() != Role.ADMIN) {
            throw new ForbiddenOperationException("Only Provider accounts can test upstream connections");
        }
    }

    private AuthCredentials resolveCredentials(
            AuthenticatedUser current,
            String serviceId,
            UpstreamAuthType reqAuthType,
            String reqHeaderName,
            String reqSecret
    ) {
        ServiceListing existing = null;
        if (reqAuthType != null && reqAuthType != UpstreamAuthType.NONE
                && (reqSecret == null || reqSecret.isBlank())
                && serviceId != null && !serviceId.isBlank()) {
            existing = serviceRepository.findById(serviceId)
                    .orElseThrow(() -> new ResourceNotFoundException("Service listing not found: " + serviceId));
            if (!current.getUserId().equals(existing.getProviderUserId()) && current.getRole() != Role.ADMIN) {
                throw new ForbiddenOperationException("Not authorized to access this service's credentials");
            }
        }
        return resolveCredentials(current, serviceId, reqAuthType, reqHeaderName, reqSecret, existing);
    }

    private AuthCredentials resolveCredentials(
            AuthenticatedUser current,
            String serviceId,
            UpstreamAuthType reqAuthType,
            String reqHeaderName,
            String reqSecret,
            ServiceListing existing
    ) {
        UpstreamAuthType authType = reqAuthType != null ? reqAuthType : UpstreamAuthType.NONE;
        String headerName = reqHeaderName;
        String secret = reqSecret;

        if (authType != UpstreamAuthType.NONE && (secret == null || secret.isBlank()) && existing != null) {
            if (existing.getUpstreamSecretEncrypted() != null) {
                secret = encryptionService.decrypt(existing.getUpstreamSecretEncrypted());
            }
            if ((headerName == null || headerName.isBlank()) && existing.getUpstreamHeaderName() != null) {
                headerName = existing.getUpstreamHeaderName();
            }
        }
        return new AuthCredentials(authType, headerName, secret);
    }

    private void applyAuthHeaders(HttpRequest.Builder builder, AuthCredentials creds) {
        if (creds.authType() == UpstreamAuthType.API_KEY) {
            if (creds.secret() == null || creds.secret().isBlank()) {
                throw new BadRequestException("Upstream API Key secret is required for API Key authentication test.");
            }
            String cleanHeader = (creds.headerName() != null && !creds.headerName().isBlank())
                    ? creds.headerName().trim()
                    : "X-API-Key";
            builder.header(cleanHeader, creds.secret().trim());
        } else if (creds.authType() == UpstreamAuthType.BEARER_TOKEN) {
            if (creds.secret() == null || creds.secret().isBlank()) {
                throw new BadRequestException("Upstream Bearer Token is required for Bearer Token authentication test.");
            }
            builder.header("Authorization", "Bearer " + creds.secret().trim());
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
        return buildEndpointTargetUrl(cleanBase, healthCheckPath);
    }

    private String buildEndpointTargetUrl(String baseUrl, String endpointPath) {
        if (baseUrl == null || baseUrl.isBlank()) {
            throw new BadRequestException("Base Endpoint URL is required");
        }
        if (endpointPath == null || endpointPath.isBlank()) {
            throw new BadRequestException("Endpoint path is required");
        }
        String path = endpointPath.trim();
        if (path.contains(" ") || path.startsWith("http://") || path.startsWith("https://") || path.contains("..")) {
            throw new BadRequestException("Endpoint path must be a safe relative path (e.g. /posts), not a full URL or traversal path.");
        }
        if (!path.startsWith("/")) {
            path = "/" + path;
        }

        try {
            URI baseUri = URI.create(baseUrl.trim());
            if (baseUri.getScheme() == null || baseUri.getAuthority() == null) {
                throw new BadRequestException("Base Endpoint URL must be a valid URL");
            }
            String origin = baseUri.getScheme() + "://" + baseUri.getAuthority();
            String basePath = baseUri.getPath() != null ? baseUri.getPath().replaceAll("/+$", "") : "";
            if (basePath.isEmpty() || basePath.equals("/")) {
                return origin + path;
            }
            if (basePath.equalsIgnoreCase(path) || basePath.endsWith(path)) {
                return origin + basePath;
            }
            if (path.startsWith(basePath + "/")) {
                return origin + path;
            }
            return origin + basePath + path;
        } catch (BadRequestException e) {
            throw e;
        } catch (Exception e) {
            throw new BadRequestException("Invalid Base Endpoint URL or endpoint path");
        }
    }

    private String safeErrorMessage(Exception e) {
        String msg = e.getMessage();
        if (msg == null || msg.isBlank()) {
            return e.getClass().getSimpleName();
        }
        return msg.length() > 180 ? msg.substring(0, 180) + "..." : msg;
    }
}
