package com.credx.keyforge.dto.marketplace;

public record TestConnectionResponse(
        boolean connected,
        Integer statusCode,
        long latencyMs,
        String testedUrl,
        String message
) {
}
