package com.credx.keyforge.dto.marketplace;

import com.credx.keyforge.entity.UpstreamAuthType;
import jakarta.validation.constraints.NotBlank;

public record TestEndpointRequest(
        String serviceId,
        @NotBlank(message = "Base Endpoint URL is required")
        String endpointUrl,
        @NotBlank(message = "Endpoint path is required")
        String endpointPath,
        @NotBlank(message = "HTTP method is required")
        String method,
        String samplePayload,
        UpstreamAuthType upstreamAuthType,
        String upstreamHeaderName,
        String upstreamSecret,
        Boolean isSandbox,
        Boolean confirmMutation
) {
}
