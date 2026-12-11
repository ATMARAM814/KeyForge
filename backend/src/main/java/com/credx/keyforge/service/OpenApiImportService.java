package com.credx.keyforge.service;

import com.credx.keyforge.dto.marketplace.DeclaredEndpointPermission;
import com.credx.keyforge.dto.marketplace.EndpointOperationConfig;
import com.credx.keyforge.dto.marketplace.OpenApiImportResponse;
import com.credx.keyforge.exception.BadRequestException;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.Operation;
import io.swagger.v3.oas.models.PathItem;
import io.swagger.v3.parser.OpenAPIV3Parser;
import io.swagger.v3.parser.core.models.ParseOptions;
import io.swagger.v3.parser.core.models.SwaggerParseResult;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class OpenApiImportService {

    private static final long MAX_SPEC_BYTES = 1_048_576L; // 1 MB
    private static final Pattern EXTERNAL_REF_PATTERN = Pattern.compile(
            "\\$ref[\"']?\\s*:\\s*[\"']?(https?://|file:|ftp:|classpath:|\\.\\./)",
            Pattern.CASE_INSENSITIVE
    );

    private final ObjectMapper objectMapper;

    public OpenApiImportResponse parseOpenApiSpec(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("Please upload a non-empty OpenAPI 3.0 JSON or YAML file.");
        }
        if (file.getSize() > MAX_SPEC_BYTES) {
            throw new BadRequestException("OpenAPI file exceeds the 1 MB size limit.");
        }

        String originalName = file.getOriginalFilename() != null ? file.getOriginalFilename().toLowerCase(Locale.ROOT) : "";
        if (!originalName.endsWith(".json") && !originalName.endsWith(".yaml") && !originalName.endsWith(".yml")) {
            throw new BadRequestException("Only .json, .yaml, or .yml OpenAPI files are supported.");
        }

        String content;
        try {
            content = new String(file.getBytes(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            throw new BadRequestException("Unable to read uploaded OpenAPI file.");
        }

        if (content.isBlank()) {
            throw new BadRequestException("Uploaded OpenAPI specification is empty.");
        }

        Matcher extMatcher = EXTERNAL_REF_PATTERN.matcher(content);
        if (extMatcher.find()) {
            throw new BadRequestException("External $ref references are disabled for security reasons. Please provide a self-contained OpenAPI spec.");
        }

        ParseOptions options = new ParseOptions();
        options.setResolve(true);
        options.setResolveFully(false);
        options.setResolveCombinators(false);

        SwaggerParseResult result;
        try {
            result = new OpenAPIV3Parser().readContents(content, null, options);
        } catch (Exception e) {
            throw new BadRequestException("Invalid OpenAPI 3.0 specification: " + e.getMessage());
        }

        if (result == null || result.getOpenAPI() == null) {
            String details = (result != null && result.getMessages() != null && !result.getMessages().isEmpty())
                    ? String.join("; ", result.getMessages())
                    : "Unable to parse OpenAPI 3.0 document.";
            throw new BadRequestException("Invalid OpenAPI specification: " + details);
        }

        OpenAPI openAPI = result.getOpenAPI();
        if (openAPI.getOpenapi() == null || !openAPI.getOpenapi().startsWith("3.")) {
            throw new BadRequestException("Only OpenAPI 3.x specifications are supported.");
        }

        String name = "";
        String description = "";
        if (openAPI.getInfo() != null) {
            if (openAPI.getInfo().getTitle() != null) {
                name = openAPI.getInfo().getTitle().trim();
                if (name.length() > 100) name = name.substring(0, 100);
            }
            if (openAPI.getInfo().getDescription() != null) {
                description = openAPI.getInfo().getDescription().trim();
                if (description.length() > 2000) description = description.substring(0, 2000);
            }
        }

        String endpointUrl = "";
        if (openAPI.getServers() != null && !openAPI.getServers().isEmpty()) {
            String candidate = openAPI.getServers().get(0).getUrl();
            if (candidate != null && (candidate.startsWith("http://") || candidate.startsWith("https://"))) {
                endpointUrl = candidate.trim();
            }
        }

        List<DeclaredEndpointPermission> endpoints = new ArrayList<>();
        String extractedRequestSample = null;
        String extractedResponseSample = null;

        if (openAPI.getPaths() != null) {
            for (Map.Entry<String, PathItem> entry : openAPI.getPaths().entrySet()) {
                String path = entry.getKey();
                PathItem item = entry.getValue();
                if (path == null || path.isBlank() || item == null) continue;

                List<String> methods = new ArrayList<>();
                Map<String, EndpointOperationConfig> opConfigs = new LinkedHashMap<>();
                Map<String, Operation> opMap = new LinkedHashMap<>();
                if (item.getGet() != null) opMap.put("GET", item.getGet());
                if (item.getPost() != null) opMap.put("POST", item.getPost());
                if (item.getPut() != null) opMap.put("PUT", item.getPut());
                if (item.getPatch() != null) opMap.put("PATCH", item.getPatch());
                if (item.getDelete() != null) opMap.put("DELETE", item.getDelete());

                for (Map.Entry<String, Operation> opEntry : opMap.entrySet()) {
                    String methodName = opEntry.getKey();
                    methods.add(methodName);
                    Operation op = opEntry.getValue();

                    String reqSample = extractRequestExample(op);
                    ResponseMatch successMatch = extractSuccessResponseExample(op);
                    ResponseMatch errorMatch = extractErrorResponseExample(op);

                    if (extractedRequestSample == null && reqSample != null) {
                        extractedRequestSample = reqSample;
                    }
                    if (extractedResponseSample == null && successMatch.body() != null) {
                        extractedResponseSample = successMatch.body();
                    }

                    opConfigs.put(methodName, new EndpointOperationConfig(
                            reqSample,
                            successMatch.body(),
                            successMatch.statusCode() != null ? successMatch.statusCode() : ("POST".equals(methodName) ? 201 : 200),
                            errorMatch.body(),
                            errorMatch.statusCode() != null ? errorMatch.statusCode() : 400
                    ));
                }

                if (!methods.isEmpty()) {
                    String cleanPath = path.startsWith("/") ? path : "/" + path;
                    endpoints.add(new DeclaredEndpointPermission(cleanPath, methods, opConfigs));
                }
            }
        }

        if (endpoints.isEmpty()) {
            throw new BadRequestException("No API paths or HTTP methods were found in the OpenAPI specification.");
        }

        return new OpenApiImportResponse(
                name,
                description,
                endpointUrl,
                endpoints,
                extractedRequestSample,
                extractedResponseSample
        );
    }

    private String extractRequestExample(Operation op) {
        if (op == null || op.getRequestBody() == null || op.getRequestBody().getContent() == null) {
            return null;
        }
        var media = op.getRequestBody().getContent().get("application/json");
        if (media == null) return null;
        return serializeExample(media.getExample());
    }

    private record ResponseMatch(Integer statusCode, String body) {}

    private ResponseMatch extractSuccessResponseExample(Operation op) {
        if (op == null || op.getResponses() == null) {
            return new ResponseMatch(null, null);
        }
        for (String code : List.of("200", "201", "202", "204")) {
            var resp = op.getResponses().get(code);
            if (resp != null) {
                String body = null;
                if (resp.getContent() != null && resp.getContent().get("application/json") != null) {
                    body = serializeExample(resp.getContent().get("application/json").getExample());
                }
                return new ResponseMatch(Integer.parseInt(code), body);
            }
        }
        return new ResponseMatch(null, null);
    }

    private ResponseMatch extractErrorResponseExample(Operation op) {
        if (op == null || op.getResponses() == null) {
            return new ResponseMatch(null, null);
        }
        for (Map.Entry<String, io.swagger.v3.oas.models.responses.ApiResponse> entry : op.getResponses().entrySet()) {
            try {
                int code = Integer.parseInt(entry.getKey().trim());
                if (code >= 400 && code <= 599) {
                    var resp = entry.getValue();
                    String body = null;
                    if (resp != null && resp.getContent() != null && resp.getContent().get("application/json") != null) {
                        body = serializeExample(resp.getContent().get("application/json").getExample());
                    }
                    return new ResponseMatch(code, body);
                }
            } catch (NumberFormatException ignored) {}
        }
        return new ResponseMatch(null, null);
    }

    private String serializeExample(Object example) {
        if (example == null) return null;
        try {
            if (example instanceof String s) {
                objectMapper.readTree(s);
                return s;
            }
            return objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(example);
        } catch (Exception ignored) {
            return null;
        }
    }
}
