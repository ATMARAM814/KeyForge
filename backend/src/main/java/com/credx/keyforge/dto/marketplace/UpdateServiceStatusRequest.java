package com.credx.keyforge.dto.marketplace;

import com.credx.keyforge.entity.ServiceStatus;
import jakarta.validation.constraints.NotNull;

public record UpdateServiceStatusRequest(
        @NotNull(message = "Status is required")
        ServiceStatus status
) {
}
