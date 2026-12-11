package com.credx.keyforge.dto.marketplace;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.List;
import java.util.Map;

@JsonIgnoreProperties(ignoreUnknown = true)
public record DeclaredEndpointPermission(
        String endpoint,
        List<String> methods,
        Map<String, EndpointOperationConfig> operationConfigs
) {
    public DeclaredEndpointPermission(String endpoint, List<String> methods) {
        this(endpoint, methods, null);
    }
}
