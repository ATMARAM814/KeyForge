package com.credx.keyforge.dto.marketplace;

public record RiskAnomalyDetail(
        String code,
        String title,
        String reason,
        String impact,
        Long expectedValue,
        Long observedValue,
        String unit,
        Double multiplier,
        int points
) {
}
