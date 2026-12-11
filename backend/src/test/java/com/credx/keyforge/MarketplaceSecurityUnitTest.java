package com.credx.keyforge;

import com.credx.keyforge.dto.marketplace.DeclaredEndpointPermission;
import com.credx.keyforge.dto.marketplace.EndpointOperationConfig;
import com.credx.keyforge.dto.marketplace.OpenApiImportResponse;
import com.credx.keyforge.dto.marketplace.TestEndpointRequest;
import com.credx.keyforge.entity.Role;
import com.credx.keyforge.entity.ServiceCategory;
import com.credx.keyforge.entity.UpstreamAuthType;
import com.credx.keyforge.exception.BadRequestException;
import com.credx.keyforge.exception.ForbiddenOperationException;
import com.credx.keyforge.repository.ServiceListingRepository;
import com.credx.keyforge.security.AuthenticatedUser;
import com.credx.keyforge.security.CurrentUserProvider;
import com.credx.keyforge.security.SsrfGuard;
import com.credx.keyforge.service.ConnectionTestService;
import com.credx.keyforge.service.CredentialEncryptionService;
import com.credx.keyforge.service.OpenApiImportService;
import com.credx.keyforge.service.ServiceListingService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class MarketplaceSecurityUnitTest {

    @Test
    void encryptionRoundTripAndUniqueIv() {
        CredentialEncryptionService enc = new CredentialEncryptionService("unit-test-encryption-secret-key-32-chars");
        String cipher1 = enc.encrypt("sk-upstream-secret-123");
        String cipher2 = enc.encrypt("sk-upstream-secret-123");

        assertNotNull(cipher1);
        assertNotEquals("sk-upstream-secret-123", cipher1);
        assertNotEquals(cipher1, cipher2, "Random IV should produce distinct ciphertexts");
        assertEquals("sk-upstream-secret-123", enc.decrypt(cipher1));
        assertEquals("sk-upstream-secret-123", enc.decrypt(cipher2));
    }

    @Test
    void ssrfGuardBlocksLocalhostPrivateAndMetadataTargets() {
        SsrfGuard guard = new SsrfGuard();

        assertThrows(BadRequestException.class, () -> guard.validateExternalUrl("http://localhost:8080/health"));
        assertThrows(BadRequestException.class, () -> guard.validateExternalUrl("http://127.0.0.1/admin"));
        assertThrows(BadRequestException.class, () -> guard.validateExternalUrl("http://169.254.169.254/latest/meta-data/"));
        assertThrows(BadRequestException.class, () -> guard.validateExternalUrl("http://10.0.0.5/internal"));
        assertThrows(BadRequestException.class, () -> guard.validateExternalUrl("http://192.168.1.10/status"));
        assertThrows(BadRequestException.class, () -> guard.validateExternalUrl("http://metadata.google.internal/computeMetadata/v1/"));
        assertThrows(BadRequestException.class, () -> guard.validateExternalUrl("file:///etc/passwd"));
        assertThrows(BadRequestException.class, () -> guard.validateExternalUrl("https://user:pass@example.com/api"));
    }

    @Test
    void openApiImportParsesPerOperationConfigsAndBlocksExternalRefs() {
        OpenApiImportService importer = new OpenApiImportService(new ObjectMapper());

        String validYaml = """
                openapi: 3.0.3
                info:
                  title: Posts API
                  description: Manage blog posts cleanly.
                servers:
                  - url: https://api.posts.example.com
                paths:
                  /posts:
                    get:
                      responses:
                        '200':
                          description: List posts
                          content:
                            application/json:
                              example:
                                - id: 1
                                  title: Hello
                    post:
                      requestBody:
                        content:
                          application/json:
                            example:
                              title: New Post
                      responses:
                        '201':
                          description: Created
                          content:
                            application/json:
                              example:
                                id: 101
                                title: New Post
                        '400':
                          description: Bad Request
                          content:
                            application/json:
                              example:
                                error: missing_title
                """;

        MockMultipartFile yamlFile = new MockMultipartFile(
                "file",
                "posts.yaml",
                "application/yaml",
                validYaml.getBytes(StandardCharsets.UTF_8)
        );

        OpenApiImportResponse parsed = importer.parseOpenApiSpec(yamlFile);
        assertEquals("Posts API", parsed.name());
        assertEquals("https://api.posts.example.com", parsed.endpointUrl());
        assertEquals(1, parsed.declaredEndpoints().size());

        DeclaredEndpointPermission posts = parsed.declaredEndpoints().get(0);
        assertEquals("/posts", posts.endpoint());
        assertTrue(posts.methods().containsAll(List.of("GET", "POST")));
        assertNotNull(posts.operationConfigs());
        assertEquals(200, posts.operationConfigs().get("GET").successStatusCode());
        assertEquals(201, posts.operationConfigs().get("POST").successStatusCode());
        assertEquals(400, posts.operationConfigs().get("POST").errorStatusCode());
        assertNotNull(posts.operationConfigs().get("POST").samplePayload());
        assertNull(posts.operationConfigs().get("GET").samplePayload());

        String externalRefYaml = """
                openapi: 3.0.3
                info:
                  title: Unsafe Spec
                paths:
                  /leak:
                    get:
                      responses:
                        '200':
                          description: bad
                          content:
                            application/json:
                              schema:
                                $ref: "http://169.254.169.254/latest/meta-data/"
                """;
        MockMultipartFile badFile = new MockMultipartFile(
                "file",
                "unsafe.yaml",
                "application/yaml",
                externalRefYaml.getBytes(StandardCharsets.UTF_8)
        );

        assertThrows(BadRequestException.class, () -> importer.parseOpenApiSpec(badFile));
    }

    @Test
    void normalizeEndpointsPreservesAndValidatesPerMethodConfigs() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        DeclaredEndpointPermission getPosts = new DeclaredEndpointPermission(
                "/posts",
                List.of("GET"),
                Map.of("GET", new EndpointOperationConfig(null, "[{\"id\":1}]", 200, "{\"error\":\"not_found\"}", 404))
        );
        DeclaredEndpointPermission postPosts = new DeclaredEndpointPermission(
                "/posts",
                List.of("POST"),
                Map.of("POST", new EndpointOperationConfig("{\"title\":\"Hi\"}", "{\"id\":101}", 201, "{\"error\":\"invalid\"}", 422))
        );

        String json = ServiceListingService.normalizeEndpointsWithMapper(
                mapper,
                List.of(getPosts, postPosts),
                ServiceCategory.REST_API,
                "https://jsonplaceholder.typicode.com"
        );

        List<DeclaredEndpointPermission> normalized = mapper.readValue(json, new TypeReference<>() {});
        assertEquals(1, normalized.size());
        DeclaredEndpointPermission merged = normalized.get(0);
        assertEquals(List.of("GET", "POST"), merged.methods());
        assertEquals(200, merged.operationConfigs().get("GET").successStatusCode());
        assertEquals(404, merged.operationConfigs().get("GET").errorStatusCode());
        assertEquals(201, merged.operationConfigs().get("POST").successStatusCode());
        assertEquals(422, merged.operationConfigs().get("POST").errorStatusCode());

        DeclaredEndpointPermission invalidJsonOp = new DeclaredEndpointPermission(
                "/posts",
                List.of("POST"),
                Map.of("POST", new EndpointOperationConfig("{broken json", null, 200, null, 400))
        );
        assertThrows(BadRequestException.class, () -> ServiceListingService.normalizeEndpointsWithMapper(
                mapper,
                List.of(invalidJsonOp),
                ServiceCategory.REST_API,
                "https://jsonplaceholder.typicode.com"
        ));
    }

    @Test
    void testEndpointEnforcesSandboxConfirmationAndSsrf() {
        CurrentUserProvider userProvider = Mockito.mock(CurrentUserProvider.class);
        Mockito.when(userProvider.get()).thenReturn(new AuthenticatedUser("prov-1", "prov@test.com", Role.PROVIDER));

        ConnectionTestService service = new ConnectionTestService(
                new SsrfGuard(),
                Mockito.mock(ServiceListingRepository.class),
                new CredentialEncryptionService("unit-test-encryption-secret-key-32-chars"),
                userProvider,
                new ObjectMapper()
        );

        // Mutating request blocked if not designated as sandbox
        assertThrows(ForbiddenOperationException.class, () -> service.testEndpoint(
                new TestEndpointRequest(null, "https://jsonplaceholder.typicode.com", "/posts", "POST",
                        "{\"title\":\"test\"}", UpstreamAuthType.NONE, null, null, false, true)
        ));

        // Mutating request blocked without explicit confirmation
        assertThrows(BadRequestException.class, () -> service.testEndpoint(
                new TestEndpointRequest(null, "https://jsonplaceholder.typicode.com", "/posts", "DELETE",
                        null, UpstreamAuthType.NONE, null, null, true, false)
        ));

        // SSRF blocked even when combined with endpointPath or path traversal
        assertThrows(BadRequestException.class, () -> service.testEndpoint(
                new TestEndpointRequest(null, "https://jsonplaceholder.typicode.com", "/../admin", "GET",
                        null, UpstreamAuthType.NONE, null, null, true, false)
        ));
        assertThrows(BadRequestException.class, () -> service.testEndpoint(
                new TestEndpointRequest(null, "http://127.0.0.1:8080", "/posts", "GET",
                        null, UpstreamAuthType.NONE, null, null, false, false)
        ));
    }
}
