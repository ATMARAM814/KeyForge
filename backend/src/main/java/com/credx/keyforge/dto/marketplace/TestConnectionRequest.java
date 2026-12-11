package com.credx.keyforge.dto.marketplace;

import com.credx.keyforge.entity.UpstreamAuthType;
import jakarta.validation.constraints.NotBlank;

public record TestConnectionRequest(
        String serviceId,
        @NotBlank(message = "Endpoint URL is required")
        String endpointUrl,
        String healthCheckPath,
        String method,
        UpstreamAuthType upstreamAuthType,
        String upstreamHeaderName,
        String upstreamSecret
) {
}
