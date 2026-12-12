package com.credx.keyforge.dto.common;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.util.List;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record ApiErrorResponse(
        Instant timestamp,
        int status,
        String error,
        String message,
        String path,
        List<String> details,
        Integer effectiveRateLimit
) {
    public static ApiErrorResponse of(int status, String error, String message, String path) {
        return new ApiErrorResponse(Instant.now(), status, error, message, path, List.of(), null);
    }

    public static ApiErrorResponse of(int status, String error, String message, String path, List<String> details) {
        return new ApiErrorResponse(Instant.now(), status, error, message, path, details, null);
    }

    public static ApiErrorResponse ofPolicy(int status, String error, String message, String path, Integer effectiveRateLimit) {
        return new ApiErrorResponse(Instant.now(), status, error, message, path, List.of(), effectiveRateLimit);
    }
}
