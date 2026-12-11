package com.credx.keyforge.dto.marketplace;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

@JsonIgnoreProperties(ignoreUnknown = true)
public record EndpointOperationConfig(
        String samplePayload,
        String sampleResponse,
        Integer successStatusCode,
        String sampleErrorResponse,
        Integer errorStatusCode
) {
}
