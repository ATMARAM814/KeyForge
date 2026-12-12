package com.credx.keyforge.dto.usage;

public record UsageCallsSummaryResponse(
        long totalCalls,
        long successfulCalls,
        long failedCalls,
        long avgLatencyMs
) {
}
