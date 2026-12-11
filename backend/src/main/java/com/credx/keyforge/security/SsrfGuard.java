package com.credx.keyforge.security;

import com.credx.keyforge.exception.BadRequestException;
import org.springframework.stereotype.Component;

import java.net.InetAddress;
import java.net.URI;
import java.util.Locale;
import java.util.Set;

/**
 * Validates outbound HTTP/HTTPS URLs before connection testing to prevent SSRF
 * against localhost, private networks, link-local cloud metadata services, and unsafe hosts.
 */
@Component
public class SsrfGuard {

    private static final Set<String> BLOCKED_HOSTS = Set.of(
            "localhost",
            "localhost.localdomain",
            "metadata.google.internal",
            "metadata.goog",
            "metadata",
            "169.254.169.254",
            "100.100.100.200",
            "fd00:ec2::254"
    );

    public URI validateExternalUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank() || rawUrl.contains(" ")) {
            throw new BadRequestException("Destination URL is required and must be a valid http:// or https:// URL");
        }

        URI uri;
        try {
            uri = new URI(rawUrl.trim());
        } catch (Exception e) {
            throw new BadRequestException("Invalid URL syntax: " + e.getMessage());
        }

        String scheme = uri.getScheme();
        if (scheme == null || (!scheme.equalsIgnoreCase("http") && !scheme.equalsIgnoreCase("https"))) {
            throw new BadRequestException("Only http:// and https:// schemes are allowed for connection checks");
        }

        if (uri.getRawUserInfo() != null && !uri.getRawUserInfo().isBlank()) {
            throw new BadRequestException("Embedded credentials in URLs are not allowed");
        }

        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new BadRequestException("Destination URL must contain a valid hostname");
        }

        String lowerHost = host.toLowerCase(Locale.ROOT);
        if (BLOCKED_HOSTS.contains(lowerHost)
                || lowerHost.endsWith(".localhost")
                || lowerHost.endsWith(".local")
                || lowerHost.endsWith(".internal")) {
            throw new BadRequestException("Blocked unsafe internal or metadata destination host: " + host);
        }

        InetAddress[] addresses;
        try {
            addresses = InetAddress.getAllByName(host);
        } catch (Exception e) {
            throw new BadRequestException("Unable to resolve host '" + host + "': " + e.getMessage());
        }

        if (addresses.length == 0) {
            throw new BadRequestException("No network address resolved for host: " + host);
        }

        for (InetAddress addr : addresses) {
            if (isUnsafeAddress(addr)) {
                throw new BadRequestException("Destination IP (" + addr.getHostAddress() + ") is a blocked private, loopback, or metadata address");
            }
        }

        return uri;
    }

    private boolean isUnsafeAddress(InetAddress addr) {
        if (addr.isAnyLocalAddress()
                || addr.isLoopbackAddress()
                || addr.isLinkLocalAddress()
                || addr.isSiteLocalAddress()
                || addr.isMulticastAddress()) {
            return true;
        }

        byte[] raw = addr.getAddress();
        if (raw.length == 4) {
            int b0 = raw[0] & 0xFF;
            int b1 = raw[1] & 0xFF;
            // 100.64.0.0/10 (Carrier-grade NAT / cloud shared space)
            if (b0 == 100 && (b1 >= 64 && b1 <= 127)) {
                return true;
            }
            // 169.254.0.0/16 (Link-local / cloud metadata)
            if (b0 == 169 && b1 == 254) {
                return true;
            }
            // 0.0.0.0/8 ("This" network)
            if (b0 == 0) {
                return true;
            }
            // 192.0.0.0/24, 192.0.2.0/24, 198.18.0.0/15 (Benchmarking / IETF protocol)
            if ((b0 == 198 && (b1 == 18 || b1 == 19))) {
                return true;
            }
        } else if (raw.length == 16) {
            int firstByte = raw[0] & 0xFF;
            // fc00::/7 Unique Local IPv6 addresses
            if ((firstByte & 0xFE) == 0xFC) {
                return true;
            }
        }

        return false;
    }
}
