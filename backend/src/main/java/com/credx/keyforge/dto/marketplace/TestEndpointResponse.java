package com.credx.keyforge.dto.marketplace;

public record TestEndpointResponse(
        boolean success,
        Integer statusCode,
        long latencyMs,
        String method,
        String testedUrl,
        String responseBody,
        boolean truncated,
        String message
) {
}
