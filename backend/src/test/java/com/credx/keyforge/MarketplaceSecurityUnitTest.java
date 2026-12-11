package com.credx.keyforge;

import com.credx.keyforge.dto.marketplace.OpenApiImportResponse;
import com.credx.keyforge.exception.BadRequestException;
import com.credx.keyforge.security.SsrfGuard;
import com.credx.keyforge.service.CredentialEncryptionService;
import com.credx.keyforge.service.OpenApiImportService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;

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
    void openApiImportParsesYamlAndBlocksExternalRefs() {
        OpenApiImportService importer = new OpenApiImportService(new ObjectMapper());

        String validYaml = """
                openapi: 3.0.3
                info:
                  title: Payments API
                  description: Process customer payments securely.
                servers:
                  - url: https://api.payments.example.com
                paths:
                  /charges:
                    post:
                      requestBody:
                        content:
                          application/json:
                            example:
                              amount: 2500
                              currency: USD
                      responses:
                        '200':
                          description: OK
                          content:
                            application/json:
                              example:
                                id: ch_123
                                status: succeeded
                  /health:
                    get:
                      responses:
                        '200':
                          description: Healthy
                """;

        MockMultipartFile yamlFile = new MockMultipartFile(
                "file",
                "payments.yaml",
                "application/yaml",
                validYaml.getBytes(StandardCharsets.UTF_8)
        );

        OpenApiImportResponse parsed = importer.parseOpenApiSpec(yamlFile);
        assertEquals("Payments API", parsed.name());
        assertEquals("Process customer payments securely.", parsed.description());
        assertEquals("https://api.payments.example.com", parsed.endpointUrl());
        assertEquals(2, parsed.declaredEndpoints().size());
        assertEquals("/charges", parsed.declaredEndpoints().get(0).endpoint());
        assertTrue(parsed.declaredEndpoints().get(0).methods().contains("POST"));
        assertNotNull(parsed.samplePayload());
        assertNotNull(parsed.sampleResponse());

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
}
