package com.credx.keyforge.exception;

import lombok.Getter;

@Getter
public class GatewayPolicyException extends RuntimeException {
    private final int status;
    private final String errorCode;
    private final Integer effectiveRateLimit;

    public GatewayPolicyException(int status, String errorCode, String message) {
        this(status, errorCode, message, null);
    }

    public GatewayPolicyException(int status, String errorCode, String message, Integer effectiveRateLimit) {
        super(message);
        this.status = status;
        this.errorCode = errorCode;
        this.effectiveRateLimit = effectiveRateLimit;
    }
}
