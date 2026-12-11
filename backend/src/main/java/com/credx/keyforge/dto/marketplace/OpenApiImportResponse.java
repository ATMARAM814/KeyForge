package com.credx.keyforge.dto.marketplace;

import java.util.List;

public record OpenApiImportResponse(
        String name,
        String description,
        String endpointUrl,
        List<DeclaredEndpointPermission> declaredEndpoints,
        String samplePayload,
        String sampleResponse
) {
}
