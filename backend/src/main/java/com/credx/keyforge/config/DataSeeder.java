package com.credx.keyforge.config;

import com.credx.keyforge.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Ensures schema constraints and columns are up to date
 * and removes legacy dummy/seeded accounts and organizations.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class DataSeeder implements CommandLineRunner {

    private final UserRepository userRepository;
    private final JdbcTemplate jdbcTemplate;

    @Override
    public void run(String... args) {
        log.info("Running database migration and cleanup...");

        try {
            // Update role constraint for developer/provider separation
            jdbcTemplate.execute("ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check");
            jdbcTemplate.execute("UPDATE users SET role = 'DEVELOPER' WHERE role NOT IN ('DEVELOPER', 'PROVIDER', 'ADMIN')");
            jdbcTemplate.execute("ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('DEVELOPER', 'PROVIDER', 'ADMIN'))");

            // Update api_keys status constraint to support SUSPENDED
            jdbcTemplate.execute("ALTER TABLE api_keys DROP CONSTRAINT IF EXISTS api_keys_status_check");
            jdbcTemplate.execute("ALTER TABLE api_keys ADD CONSTRAINT api_keys_status_check CHECK (status IN ('ACTIVE', 'REVOKED', 'EXPIRED', 'SUSPENDED'))");

            // Ensure profile columns exist
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS primary_stack VARCHAR(255)");
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS github_url VARCHAR(255)");
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS use_case VARCHAR(255)");
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_name VARCHAR(255)");
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS website_url VARCHAR(255)");
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS provider_type VARCHAR(255)");
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS support_email VARCHAR(255)");
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS base_api_url VARCHAR(255)");
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_scheme VARCHAR(100)");
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS hosting_region VARCHAR(100)");
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS default_rate_limit INT");
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS sla_tier VARCHAR(100)");
            jdbcTemplate.execute("ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS service_id VARCHAR(36)");
            jdbcTemplate.execute("ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS last_observed_region VARCHAR(100)");
            jdbcTemplate.execute("ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS last_risk_anomalies VARCHAR(2000)");
            jdbcTemplate.execute("ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS last_evaluated_at TIMESTAMP");
            jdbcTemplate.execute("ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS last_evaluated_rpm INT");
            jdbcTemplate.execute("ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS last_evaluated_daily_count BIGINT");
            jdbcTemplate.execute("ALTER TABLE service_listings ADD COLUMN IF NOT EXISTS declared_endpoints VARCHAR(3000)");
            jdbcTemplate.execute("ALTER TABLE service_listings ADD COLUMN IF NOT EXISTS billing_unit VARCHAR(40)");
            jdbcTemplate.execute("ALTER TABLE service_listings ADD COLUMN IF NOT EXISTS price_per_unit_usd DOUBLE PRECISION");
            jdbcTemplate.execute("ALTER TABLE service_listings ADD COLUMN IF NOT EXISTS sample_error_response VARCHAR(2000)");
            jdbcTemplate.execute("ALTER TABLE service_listings ADD COLUMN IF NOT EXISTS sample_error_status_code INT");
            jdbcTemplate.execute("ALTER TABLE service_listings ADD COLUMN IF NOT EXISTS health_check_path VARCHAR(500)");
            jdbcTemplate.execute("ALTER TABLE service_listings ADD COLUMN IF NOT EXISTS upstream_auth_type VARCHAR(30)");
            jdbcTemplate.execute("ALTER TABLE service_listings ADD COLUMN IF NOT EXISTS upstream_header_name VARCHAR(100)");
            jdbcTemplate.execute("ALTER TABLE service_listings ADD COLUMN IF NOT EXISTS upstream_secret_encrypted VARCHAR(2000)");
            jdbcTemplate.execute("ALTER TABLE service_listings ADD COLUMN IF NOT EXISTS status VARCHAR(30)");
            jdbcTemplate.execute("UPDATE service_listings SET status = 'PUBLISHED' WHERE status IS NULL");
            jdbcTemplate.execute("UPDATE service_listings SET upstream_auth_type = 'NONE' WHERE upstream_auth_type IS NULL");
            jdbcTemplate.execute("ALTER TABLE service_listings DROP CONSTRAINT IF EXISTS service_listings_status_check");
            jdbcTemplate.execute("ALTER TABLE service_listings ADD CONSTRAINT service_listings_status_check CHECK (status IN ('DRAFT', 'PUBLISHED', 'DEPRECATED'))");
            jdbcTemplate.execute("ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS details VARCHAR(1000)");
            jdbcTemplate.execute("ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS risk_score INT");
            log.info("Schema verified and updated successfully");
        } catch (Exception e) {
            log.warn("Schema constraint/column update: {}", e.getMessage());
        }

        try {
            // Remove legacy dummy organizations, keys, and accounts (Acme Corp, Northwind, etc.)
            jdbcTemplate.execute("DELETE FROM api_key_usage_logs WHERE api_key_id IN (SELECT id FROM api_keys WHERE project_id IN (SELECT id FROM projects WHERE organization_id IN (SELECT id FROM organizations WHERE slug IN ('acme-corp', 'northwind-traders'))))");
            jdbcTemplate.execute("DELETE FROM api_key_scopes WHERE api_key_id IN (SELECT id FROM api_keys WHERE project_id IN (SELECT id FROM projects WHERE organization_id IN (SELECT id FROM organizations WHERE slug IN ('acme-corp', 'northwind-traders'))))");
            jdbcTemplate.execute("DELETE FROM audit_logs WHERE organization_id IN (SELECT id FROM organizations WHERE slug IN ('acme-corp', 'northwind-traders'))");
            jdbcTemplate.execute("DELETE FROM api_keys WHERE project_id IN (SELECT id FROM projects WHERE organization_id IN (SELECT id FROM organizations WHERE slug IN ('acme-corp', 'northwind-traders')))");
            jdbcTemplate.execute("DELETE FROM projects WHERE organization_id IN (SELECT id FROM organizations WHERE slug IN ('acme-corp', 'northwind-traders'))");
            jdbcTemplate.execute("DELETE FROM organization_memberships WHERE organization_id IN (SELECT id FROM organizations WHERE slug IN ('acme-corp', 'northwind-traders'))");
            jdbcTemplate.execute("DELETE FROM organizations WHERE slug IN ('acme-corp', 'northwind-traders')");
            jdbcTemplate.execute("DELETE FROM organization_memberships WHERE user_id IN (SELECT id FROM users WHERE email IN ('alice@acme.dev', 'carol@northwind.dev', 'bob@acme.dev', 'admin@credx.dev'))");
            jdbcTemplate.execute("DELETE FROM users WHERE email IN ('alice@acme.dev', 'carol@northwind.dev', 'bob@acme.dev', 'admin@credx.dev')");
            log.info("Legacy demo accounts cleanup checked");
        } catch (Exception e) {
            log.warn("Cleanup of legacy demo accounts: {}", e.getMessage());
        }
    }
}
