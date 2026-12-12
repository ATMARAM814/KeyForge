package com.credx.keyforge.security;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.InetAddress;
import java.util.Locale;

/**
 * Determines the caller's geographical region using trusted network source IP
 * geolocation or explicitly verified reverse-proxy headers only.
 * Client-supplied headers such as X-Region are never trusted.
 */
@Component
public class TrustedRegionResolver {

    public static final String UNKNOWN_REGION = "UNKNOWN";

    private final boolean trustProxyGeoHeaders;

    public TrustedRegionResolver(
            @Value("${keyforge.security.trust-proxy-geo-headers:false}") boolean trustProxyGeoHeaders) {
        this.trustProxyGeoHeaders = trustProxyGeoHeaders;
    }

    public String resolveFromRequest(HttpServletRequest request, String clientIp) {
        if (trustProxyGeoHeaders && request != null) {
            String proxyCountry = firstNonBlank(
                    request.getHeader("CloudFront-Viewer-Country"),
                    request.getHeader("CF-IPCountry")
            );
            String mapped = normalizeRegionCode(proxyCountry);
            if (!UNKNOWN_REGION.equals(mapped)) {
                return mapped;
            }
        }
        return resolveFromIp(clientIp);
    }

    public String resolveFromIp(String clientIp) {
        if (clientIp == null || clientIp.isBlank()) {
            return UNKNOWN_REGION;
        }
        try {
            InetAddress addr = InetAddress.getByName(clientIp.trim());
            if (addr.isAnyLocalAddress()
                    || addr.isLoopbackAddress()
                    || addr.isLinkLocalAddress()
                    || addr.isSiteLocalAddress()
                    || addr.isMulticastAddress()) {
                return UNKNOWN_REGION;
            }
        } catch (Exception e) {
            return UNKNOWN_REGION;
        }
        // Without a verified GeoIP database or trusted proxy header, do not guess location
        return UNKNOWN_REGION;
    }

    public String normalizeRegionCode(String rawCode) {
        if (rawCode == null || rawCode.isBlank()) {
            return UNKNOWN_REGION;
        }
        String code = rawCode.trim().toUpperCase(Locale.ROOT);
        if (code.equals("XX") || code.equals("T1") || code.equals("UNKNOWN")) {
            return UNKNOWN_REGION;
        }
        return switch (code) {
            case "US", "CA", "NA" -> "US";
            case "EU", "GB", "UK", "DE", "FR", "NL", "ES", "IT", "SE", "IE", "PL" -> "EU";
            case "APAC", "IN", "JP", "SG", "AU", "KR", "TW", "HK" -> "APAC";
            case "MEA", "AE", "SA", "ZA", "EG", "NG", "KE" -> "MEA";
            case "LATAM", "BR", "MX", "AR", "CL", "CO" -> "LATAM";
            default -> code;
        };
    }

    private String firstNonBlank(String a, String b) {
        if (a != null && !a.isBlank()) return a;
        if (b != null && !b.isBlank()) return b;
        return null;
    }
}
