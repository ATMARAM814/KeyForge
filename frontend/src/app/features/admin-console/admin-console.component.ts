import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, interval } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AdminService } from '../../core/services/admin.service';
import { MarketplaceService } from '../../core/services/marketplace.service';
import { ApiKeyService } from '../../core/services/api-key.service';
import { OrganizationService } from '../../core/services/organization.service';
import { AdminOverview, AdminUsageLogItem, UserSummary } from '../../core/models/admin.model';
import { ProviderIssuedKey, ServiceListing, ServiceStatus } from '../../core/models/marketplace.model';
import { AuditLogEntry } from '../../core/models/audit-log.model';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';

type AdminTab = 'overview' | 'users' | 'services' | 'keys' | 'traffic' | 'audit';

@Component({
  selector: 'kf-admin-console',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatTableModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule,
    MatTooltipModule,
    LoadingSpinnerComponent,
  ],
  template: `
    <div class="kf-admin-page">
      <div class="kf-page-header">
        <div>
          <div class="kf-eyebrow">PLATFORM GOVERNANCE &amp; FULL ACCESS CONTROL</div>
          <h1 class="kf-page-title">Admin Control Center</h1>
          <p class="kf-page-subtitle">
            Unified visibility across all developers, service providers, API listings, issued keys, behavioral security events, and live traffic.
          </p>
        </div>
        <div class="kf-header-actions">
          <span class="kf-live-badge">Auto-refresh: 15s</span>
          <button mat-stroked-button (click)="loadAll(false)" [disabled]="refreshing()" class="kf-refresh-btn">
            <mat-icon>refresh</mat-icon>
            <span>Refresh All</span>
          </button>
        </div>
      </div>

      @if (loading()) {
        <kf-loading-spinner label="Loading platform-wide telemetry..."></kf-loading-spinner>
      } @else {
        <!-- Top KPI Summary Strip -->
        @if (overview(); as ov) {
          <div class="kf-kpi-grid">
            <div class="kf-kpi-card">
              <div class="kf-kpi-label">API Calls Today / All-Time</div>
              <div class="kf-kpi-value">{{ ov.callsToday | number }} <span class="kf-kpi-sub">/ {{ ov.totalApiCalls | number }}</span></div>
            </div>
            <div class="kf-kpi-card">
              <div class="kf-kpi-label">Error Rate (Today / All)</div>
              <div class="kf-kpi-value" [class.kf-val-red]="ov.errorRateTodayPercent > 10">
                {{ ov.errorRateTodayPercent }}% <span class="kf-kpi-sub">/ {{ ov.errorRatePercent }}%</span>
              </div>
            </div>
            <div class="kf-kpi-card">
              <div class="kf-kpi-label">Users (Devs · Providers · Admins)</div>
              <div class="kf-kpi-value">
                {{ ov.totalUsers }}
                <span class="kf-kpi-sub">({{ ov.developerCount }} · {{ ov.providerCount }} · {{ ov.adminCount }})</span>
              </div>
            </div>
            <div class="kf-kpi-card">
              <div class="kf-kpi-label">Services (Pub · Draft · Dep)</div>
              <div class="kf-kpi-value">
                {{ ov.totalServices }}
                <span class="kf-kpi-sub">({{ ov.publishedServices }} · {{ ov.draftServices }} · {{ ov.deprecatedServices }})</span>
              </div>
            </div>
            <div class="kf-kpi-card">
              <div class="kf-kpi-label">Keys (Active / Suspended)</div>
              <div class="kf-kpi-value">
                <span class="kf-val-green">{{ ov.activeKeyCount }}</span>
                <span class="kf-kpi-sub"> / </span>
                <span [class.kf-val-red]="ov.suspendedKeyCount > 0">{{ ov.suspendedKeyCount }}</span>
              </div>
            </div>
            <div class="kf-kpi-card">
              <div class="kf-kpi-label">Workspaces &amp; Pending Approvals</div>
              <div class="kf-kpi-value">
                {{ ov.totalOrganizations }}
                <span class="kf-kpi-sub">orgs · {{ ov.pendingRateLimitRequests }} pending</span>
              </div>
            </div>
          </div>
        }

        <!-- Navigation Tabs -->
        <div class="kf-tab-bar">
          <button type="button" class="kf-tab-btn" [class.active]="activeTab() === 'overview'" (click)="activeTab.set('overview')">
            <mat-icon>dashboard</mat-icon>
            <span>Overview</span>
          </button>
          <button type="button" class="kf-tab-btn" [class.active]="activeTab() === 'users'" (click)="activeTab.set('users')">
            <mat-icon>group</mat-icon>
            <span>Users</span>
            <span class="kf-count-pill">{{ users().length }}</span>
          </button>
          <button type="button" class="kf-tab-btn" [class.active]="activeTab() === 'services'" (click)="activeTab.set('services')">
            <mat-icon>hub</mat-icon>
            <span>Services</span>
            <span class="kf-count-pill">{{ services().length }}</span>
          </button>
          <button type="button" class="kf-tab-btn" [class.active]="activeTab() === 'keys'" (click)="activeTab.set('keys')">
            <mat-icon>vpn_key</mat-icon>
            <span>Issued Keys &amp; Risk</span>
            <span class="kf-count-pill">{{ keys().length }}</span>
          </button>
          <button type="button" class="kf-tab-btn" [class.active]="activeTab() === 'traffic'" (click)="activeTab.set('traffic')">
            <mat-icon>query_stats</mat-icon>
            <span>Live Traffic</span>
            <span class="kf-count-pill">{{ usageLogs().length }}</span>
          </button>
          <button type="button" class="kf-tab-btn" [class.active]="activeTab() === 'audit'" (click)="activeTab.set('audit')">
            <mat-icon>history</mat-icon>
            <span>Audit &amp; Security Logs</span>
            <span class="kf-count-pill">{{ auditLogs().length }}</span>
          </button>
        </div>

        <!-- TAB 1: OVERVIEW -->
        @if (activeTab() === 'overview') {
          <div class="kf-overview-grid">
            <!-- Flagged / Suspended / High Risk Keys -->
            <section class="kf-panel-card">
              <div class="kf-panel-head">
                <div>
                  <h2>Attention: Suspended &amp; Elevated-Risk Keys</h2>
                  <p>Keys currently auto-suspended, throttled, or flagged with behavioral risk &ge; 25.</p>
                </div>
                <button mat-stroked-button (click)="activeTab.set('keys')">View All Keys</button>
              </div>
              @if (flaggedKeys().length === 0) {
                <div class="kf-empty-inline">All platform API keys are operating within normal baseline risk.</div>
              } @else {
                <div class="kf-mini-list">
                  @for (k of flaggedKeys().slice(0, 8); track k.apiKeyId) {
                    <div class="kf-mini-row">
                      <div>
                        <div class="kf-primary-text">
                          {{ k.keyName }} <code class="kf-code-pill">{{ k.keyPrefix }}••••</code>
                          <span class="kf-badge" [class]="'kf-status-' + k.status.toLowerCase()">{{ k.status }}</span>
                        </div>
                        <div class="kf-secondary-text">
                          {{ k.issuerName }} ({{ k.issuerEmail }}) · {{ k.serviceName }} · Score: {{ k.behavioralRiskScore }}/100 ({{ k.riskAction }})
                        </div>
                      </div>
                      <div class="kf-row-actions">
                        <button mat-stroked-button (click)="inspectKey(k.apiKeyId)">Inspect</button>
                        @if (k.status === 'SUSPENDED') {
                          <button mat-flat-button color="primary" (click)="reactivateKey(k)">Reactivate</button>
                        }
                      </div>
                    </div>
                  }
                </div>
              }
            </section>

            <!-- Pending Rate Limit Elevation Requests -->
            <section class="kf-panel-card">
              <div class="kf-panel-head">
                <div>
                  <h2>Pending Rate Limit Requests</h2>
                  <p>Developer throughput elevation requests awaiting provider or admin decision.</p>
                </div>
              </div>
              @if (pendingRateLimits().length === 0) {
                <div class="kf-empty-inline">No pending rate-limit upgrade requests across the platform.</div>
              } @else {
                <div class="kf-mini-list">
                  @for (req of pendingRateLimits(); track req.apiKeyId) {
                    <div class="kf-mini-row">
                      <div>
                        <div class="kf-primary-text">
                          {{ req.keyName }} · Requested {{ req.requestedRateLimit }} rpm
                          <span class="kf-secondary-text">(Current: {{ req.rateLimitPerMinute }} rpm)</span>
                        </div>
                        <div class="kf-secondary-text">
                          {{ req.issuerName }} · {{ req.serviceName }} — {{ req.requestedRateLimitReason || 'No reason provided' }}
                        </div>
                      </div>
                      <div class="kf-row-actions">
                        <button mat-stroked-button color="primary" (click)="approveRateLimit(req)">Approve</button>
                        <button mat-stroked-button color="warn" (click)="rejectRateLimit(req)">Reject</button>
                      </div>
                    </div>
                  }
                </div>
              }
            </section>

            <!-- Latest Platform Audit Activity -->
            <section class="kf-panel-card kf-span-2">
              <div class="kf-panel-head">
                <div>
                  <h2>Recent Platform Security &amp; Governance Events</h2>
                  <p>Latest account registrations, service lifecycle updates, key issuances, and automated mitigations.</p>
                </div>
                <button mat-stroked-button (click)="activeTab.set('audit')">View Full Log</button>
              </div>
              @if (auditLogs().length === 0) {
                <div class="kf-empty-inline">No audit activity recorded yet.</div>
              } @else {
                <div class="kf-mini-list">
                  @for (ev of auditLogs().slice(0, 8); track ev.id) {
                    <div class="kf-mini-row">
                      <div>
                        <div class="kf-primary-text">
                          <span class="kf-badge">{{ ev.action }}</span>
                          {{ ev.actorEmail }}
                        </div>
                        <div class="kf-secondary-text">{{ ev.details || (ev.targetType + ': ' + ev.targetId) }}</div>
                      </div>
                      <span class="kf-secondary-text">{{ ev.createdAt | date: 'medium' }}</span>
                    </div>
                  }
                </div>
              }
            </section>
          </div>
        }

        <!-- TAB 2: USERS -->
        @if (activeTab() === 'users') {
          <div class="kf-filter-bar">
            <mat-form-field appearance="outline" class="kf-search-field">
              <mat-label>Search users by name, email, or workspace</mat-label>
              <mat-icon matPrefix>search</mat-icon>
              <input matInput [ngModel]="userSearch()" (ngModelChange)="userSearch.set($event)" />
            </mat-form-field>
            <mat-form-field appearance="outline" class="kf-select-field">
              <mat-label>Role</mat-label>
              <mat-select [ngModel]="userRoleFilter()" (ngModelChange)="userRoleFilter.set($event)">
                <mat-option value="ALL">All Roles</mat-option>
                <mat-option value="DEVELOPER">Developers</mat-option>
                <mat-option value="PROVIDER">Service Providers</mat-option>
                <mat-option value="ADMIN">Admins</mat-option>
              </mat-select>
            </mat-form-field>
          </div>

          <div class="kf-table-card">
            <table mat-table [dataSource]="filteredUsers()" class="kf-full-width">
              <ng-container matColumnDef="user">
                <th mat-header-cell *matHeaderCellDef>User</th>
                <td mat-cell *matCellDef="let u">
                  <div class="kf-primary-text">{{ u.fullName }}</div>
                  <div class="kf-secondary-text">{{ u.email }}</div>
                </td>
              </ng-container>

              <ng-container matColumnDef="role">
                <th mat-header-cell *matHeaderCellDef>Account Role</th>
                <td mat-cell *matCellDef="let u">
                  <span class="kf-badge" [class]="'kf-role-' + u.role.toLowerCase()">{{ u.role }}</span>
                </td>
              </ng-container>

              <ng-container matColumnDef="profile">
                <th mat-header-cell *matHeaderCellDef>Profile / Stack / Provider Info</th>
                <td mat-cell *matCellDef="let u">
                  @if (u.role === 'PROVIDER') {
                    <div class="kf-primary-text">{{ u.organizationName || 'Service Provider' }}</div>
                    <div class="kf-secondary-text">
                      {{ u.providerType || 'API Provider' }}
                      @if (u.hostingRegion) { · {{ u.hostingRegion }} }
                      @if (u.slaTier) { · {{ u.slaTier }} }
                    </div>
                  } @else if (u.role === 'DEVELOPER') {
                    <div class="kf-secondary-text">{{ u.primaryStack || 'Developer Workspace' }}</div>
                  } @else {
                    <div class="kf-secondary-text">Platform Administrator</div>
                  }
                </td>
              </ng-container>

              <ng-container matColumnDef="memberships">
                <th mat-header-cell *matHeaderCellDef>Workspaces</th>
                <td mat-cell *matCellDef="let u">
                  @for (m of u.memberships; track m.organizationId) {
                    <span class="kf-workspace-chip">{{ m.organizationName }} ({{ m.role }})</span>
                  }
                </td>
              </ng-container>

              <ng-container matColumnDef="createdAt">
                <th mat-header-cell *matHeaderCellDef>Joined</th>
                <td mat-cell *matCellDef="let u">{{ u.createdAt | date: 'mediumDate' }}</td>
              </ng-container>

              <tr mat-header-row *matHeaderRowDef="userCols"></tr>
              <tr mat-row *matRowDef="let row; columns: userCols"></tr>
            </table>
          </div>
        }

        <!-- TAB 3: ALL SERVICES -->
        @if (activeTab() === 'services') {
          <div class="kf-filter-bar">
            <mat-form-field appearance="outline" class="kf-search-field">
              <mat-label>Search services by name, provider, or endpoint URL</mat-label>
              <mat-icon matPrefix>search</mat-icon>
              <input matInput [ngModel]="serviceSearch()" (ngModelChange)="serviceSearch.set($event)" />
            </mat-form-field>
            <mat-form-field appearance="outline" class="kf-select-field">
              <mat-label>Lifecycle Status</mat-label>
              <mat-select [ngModel]="serviceStatusFilter()" (ngModelChange)="serviceStatusFilter.set($event)">
                <mat-option value="ALL">All Statuses</mat-option>
                <mat-option value="PUBLISHED">PUBLISHED</mat-option>
                <mat-option value="DRAFT">DRAFT</mat-option>
                <mat-option value="DEPRECATED">DEPRECATED</mat-option>
              </mat-select>
            </mat-form-field>
          </div>

          <div class="kf-table-card">
            <table mat-table [dataSource]="filteredServices()" class="kf-full-width">
              <ng-container matColumnDef="service">
                <th mat-header-cell *matHeaderCellDef>Service Listing</th>
                <td mat-cell *matCellDef="let s">
                  <div class="kf-primary-text">{{ s.name }}</div>
                  <div class="kf-secondary-text"><code>{{ s.endpointUrl }}</code></div>
                </td>
              </ng-container>

              <ng-container matColumnDef="provider">
                <th mat-header-cell *matHeaderCellDef>Provider</th>
                <td mat-cell *matCellDef="let s">
                  <div class="kf-primary-text">{{ s.providerName }}</div>
                  <div class="kf-secondary-text">{{ s.category }} · {{ s.pricingTier }}</div>
                </td>
              </ng-container>

              <ng-container matColumnDef="limits">
                <th mat-header-cell *matHeaderCellDef>Policy Limits</th>
                <td mat-cell *matCellDef="let s">
                  <div>Default: {{ s.defaultRateLimit || s.rateLimitPerMinute }} rpm</div>
                  <div class="kf-secondary-text">Max: {{ s.maxRateLimit || s.rateLimitPerMinute }} rpm · Auth: {{ s.upstreamAuthType || 'NONE' }}</div>
                </td>
              </ng-container>

              <ng-container matColumnDef="status">
                <th mat-header-cell *matHeaderCellDef>Status</th>
                <td mat-cell *matCellDef="let s">
                  <span class="kf-badge" [class]="'kf-svc-' + (s.status || 'PUBLISHED').toLowerCase()">
                    {{ s.status || 'PUBLISHED' }}
                  </span>
                </td>
              </ng-container>

              <ng-container matColumnDef="actions">
                <th mat-header-cell *matHeaderCellDef style="text-align: right;">Governance Actions</th>
                <td mat-cell *matCellDef="let s" style="text-align: right;">
                  <div class="kf-row-actions" style="justify-content: flex-end;">
                    @if (s.status !== 'PUBLISHED') {
                      <button mat-stroked-button (click)="changeServiceStatus(s, 'PUBLISHED')">Publish</button>
                    }
                    @if (s.status === 'PUBLISHED') {
                      <button mat-stroked-button color="warn" (click)="changeServiceStatus(s, 'DEPRECATED')">Deprecate</button>
                    }
                    @if (s.status !== 'DRAFT') {
                      <button mat-stroked-button (click)="changeServiceStatus(s, 'DRAFT')">Move to Draft</button>
                    }
                  </div>
                </td>
              </ng-container>

              <tr mat-header-row *matHeaderRowDef="serviceCols"></tr>
              <tr mat-row *matRowDef="let row; columns: serviceCols"></tr>
            </table>
          </div>
        }

        <!-- TAB 4: ALL ISSUED KEYS & RISK -->
        @if (activeTab() === 'keys') {
          <div class="kf-filter-bar">
            <mat-form-field appearance="outline" class="kf-search-field">
              <mat-label>Search developer, email, service, workspace, or key prefix</mat-label>
              <mat-icon matPrefix>search</mat-icon>
              <input matInput [ngModel]="keySearch()" (ngModelChange)="keySearch.set($event)" />
            </mat-form-field>
            <mat-form-field appearance="outline" class="kf-select-field">
              <mat-label>Key Status</mat-label>
              <mat-select [ngModel]="keyStatusFilter()" (ngModelChange)="keyStatusFilter.set($event)">
                <mat-option value="ALL">All Statuses</mat-option>
                <mat-option value="ACTIVE">ACTIVE</mat-option>
                <mat-option value="SUSPENDED">SUSPENDED</mat-option>
                <mat-option value="REVOKED">REVOKED</mat-option>
                <mat-option value="EXPIRED">EXPIRED</mat-option>
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline" class="kf-select-field">
              <mat-label>Risk Level</mat-label>
              <mat-select [ngModel]="keyRiskFilter()" (ngModelChange)="keyRiskFilter.set($event)">
                <mat-option value="ALL">All Risk Levels</mat-option>
                <mat-option value="NORMAL">Normal (0–24)</mat-option>
                <mat-option value="MODERATE">Moderate (25–44)</mat-option>
                <mat-option value="HIGH">High (45–69)</mat-option>
                <mat-option value="CRITICAL">Critical (70–100)</mat-option>
              </mat-select>
            </mat-form-field>
          </div>

          <div class="kf-table-card">
            <table mat-table [dataSource]="filteredKeys()" class="kf-full-width">
              <ng-container matColumnDef="developer">
                <th mat-header-cell *matHeaderCellDef>Developer &amp; Workspace</th>
                <td mat-cell *matCellDef="let k">
                  <div class="kf-primary-text">{{ k.issuerName }}</div>
                  <div class="kf-secondary-text">{{ k.issuerEmail }} · {{ k.organizationName }}</div>
                </td>
              </ng-container>

              <ng-container matColumnDef="key">
                <th mat-header-cell *matHeaderCellDef>Key &amp; Service</th>
                <td mat-cell *matCellDef="let k">
                  <div class="kf-primary-text">
                    {{ k.keyName }} <code class="kf-code-pill">{{ k.keyPrefix }}••••</code>
                  </div>
                  <div class="kf-secondary-text">{{ k.serviceName || k.projectName }} · {{ k.environment }}</div>
                </td>
              </ng-container>

              <ng-container matColumnDef="risk">
                <th mat-header-cell *matHeaderCellDef>Behavioral Risk &amp; Limit</th>
                <td mat-cell *matCellDef="let k">
                  <div class="kf-primary-text" [class.kf-val-red]="k.behavioralRiskScore >= 70">
                    Score: {{ k.behavioralRiskScore }}/100 · {{ k.riskAction || 'ALLOW' }}
                  </div>
                  <div class="kf-secondary-text">Limit: {{ k.rateLimitPerMinute }} rpm · Client: {{ k.clientType }}</div>
                </td>
              </ng-container>

              <ng-container matColumnDef="status">
                <th mat-header-cell *matHeaderCellDef>Status</th>
                <td mat-cell *matCellDef="let k">
                  <span class="kf-badge" [class]="'kf-status-' + k.status.toLowerCase()">{{ k.status }}</span>
                  <div class="kf-secondary-text" style="margin-top: 2px;">
                    {{ k.lastUsedAt ? ('Used ' + (k.lastUsedAt | date: 'short')) : 'Never used' }}
                  </div>
                </td>
              </ng-container>

              <ng-container matColumnDef="actions">
                <th mat-header-cell *matHeaderCellDef style="text-align: right;">Admin Actions</th>
                <td mat-cell *matCellDef="let k" style="text-align: right;">
                  <div class="kf-row-actions" style="justify-content: flex-end;">
                    @if (k.serviceId) {
                      <button mat-stroked-button (click)="inspectKey(k.apiKeyId)">Inspect</button>
                    }
                    @if (k.status === 'SUSPENDED') {
                      <button mat-flat-button color="primary" (click)="reactivateKey(k)">Reactivate</button>
                    }
                    @if (k.status === 'ACTIVE' || k.status === 'SUSPENDED') {
                      <button mat-stroked-button color="warn" (click)="revokeKey(k)">Revoke</button>
                    }
                  </div>
                </td>
              </ng-container>

              <tr mat-header-row *matHeaderRowDef="keyCols"></tr>
              <tr mat-row *matRowDef="let row; columns: keyCols"></tr>
            </table>
          </div>
        }

        <!-- TAB 5: LIVE TRAFFIC LOGS -->
        @if (activeTab() === 'traffic') {
          <div class="kf-filter-bar">
            <mat-form-field appearance="outline" class="kf-search-field">
              <mat-label>Search traffic by service, developer email, key prefix, or endpoint</mat-label>
              <mat-icon matPrefix>search</mat-icon>
              <input matInput [ngModel]="trafficSearch()" (ngModelChange)="trafficSearch.set($event)" />
            </mat-form-field>
            <mat-form-field appearance="outline" class="kf-select-field">
              <mat-label>HTTP Status Filter</mat-label>
              <mat-select [ngModel]="trafficStatusFilter()" (ngModelChange)="trafficStatusFilter.set($event)">
                <mat-option value="ALL">All Requests</mat-option>
                <mat-option value="2XX">Successful (2xx)</mat-option>
                <mat-option value="ERR">Blocked / Errors (4xx/5xx)</mat-option>
                <mat-option value="429">Throttled / Rate-Limited (429)</mat-option>
              </mat-select>
            </mat-form-field>
          </div>

          <div class="kf-table-card">
            <table mat-table [dataSource]="filteredUsageLogs()" class="kf-full-width">
              <ng-container matColumnDef="time">
                <th mat-header-cell *matHeaderCellDef>Time</th>
                <td mat-cell *matCellDef="let log">{{ log.occurredAt | date: 'medium' }}</td>
              </ng-container>

              <ng-container matColumnDef="developer">
                <th mat-header-cell *matHeaderCellDef>Caller</th>
                <td mat-cell *matCellDef="let log">
                  <div class="kf-primary-text">{{ log.developerName }}</div>
                  <div class="kf-secondary-text">{{ log.developerEmail }} · <code>{{ log.keyPrefix }}••••</code></div>
                </td>
              </ng-container>

              <ng-container matColumnDef="service">
                <th mat-header-cell *matHeaderCellDef>Service &amp; Endpoint</th>
                <td mat-cell *matCellDef="let log">
                  <div class="kf-primary-text">{{ log.serviceName }}</div>
                  <div class="kf-secondary-text"><code>{{ log.httpMethod }} {{ log.endpoint }}</code></div>
                </td>
              </ng-container>

              <ng-container matColumnDef="status">
                <th mat-header-cell *matHeaderCellDef>Status</th>
                <td mat-cell *matCellDef="let log">
                  <span class="kf-badge" [class]="log.statusCode < 400 ? 'kf-status-active' : 'kf-status-suspended'">
                    {{ log.statusCode }}
                  </span>
                </td>
              </ng-container>

              <ng-container matColumnDef="latency">
                <th mat-header-cell *matHeaderCellDef>Latency</th>
                <td mat-cell *matCellDef="let log">{{ log.responseTimeMs }} ms</td>
              </ng-container>

              <tr mat-header-row *matHeaderRowDef="trafficCols"></tr>
              <tr mat-row *matRowDef="let row; columns: trafficCols"></tr>
            </table>
          </div>
        }

        <!-- TAB 6: AUDIT LOGS -->
        @if (activeTab() === 'audit') {
          <div class="kf-filter-bar">
            <mat-form-field appearance="outline" class="kf-search-field">
              <mat-label>Search audit logs by actor email, action, or details</mat-label>
              <mat-icon matPrefix>search</mat-icon>
              <input matInput [ngModel]="auditSearch()" (ngModelChange)="auditSearch.set($event)" />
            </mat-form-field>
          </div>

          <div class="kf-table-card">
            <table mat-table [dataSource]="filteredAuditLogs()" class="kf-full-width">
              <ng-container matColumnDef="createdAt">
                <th mat-header-cell *matHeaderCellDef>Timestamp</th>
                <td mat-cell *matCellDef="let ev">{{ ev.createdAt | date: 'medium' }}</td>
              </ng-container>

              <ng-container matColumnDef="actorEmail">
                <th mat-header-cell *matHeaderCellDef>Actor / User</th>
                <td mat-cell *matCellDef="let ev">{{ ev.actorEmail }}</td>
              </ng-container>

              <ng-container matColumnDef="action">
                <th mat-header-cell *matHeaderCellDef>Action</th>
                <td mat-cell *matCellDef="let ev"><span class="kf-badge">{{ ev.action }}</span></td>
              </ng-container>

              <ng-container matColumnDef="details">
                <th mat-header-cell *matHeaderCellDef>Event Details</th>
                <td mat-cell *matCellDef="let ev">{{ ev.details || (ev.targetType + ': ' + ev.targetId) }}</td>
              </ng-container>

              <tr mat-header-row *matHeaderRowDef="auditCols"></tr>
              <tr mat-row *matRowDef="let row; columns: auditCols"></tr>
            </table>
          </div>
        }
      }
    </div>
  `,
  styles: [`
    .kf-admin-page {
      padding: 24px 32px 48px;
      max-width: 1360px;
      margin: 0 auto;
    }

    .kf-page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      margin-bottom: 20px;
      flex-wrap: wrap;
    }

    .kf-eyebrow {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      color: #64748b;
      margin-bottom: 4px;
    }

    .kf-page-title {
      font-size: 23px;
      font-weight: 600;
      color: #18181b;
      margin: 0 0 4px 0;
    }

    .kf-page-subtitle {
      margin: 0;
      font-size: 13.5px;
      color: #71717a;
    }

    .kf-header-actions {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .kf-live-badge {
      font-size: 12px;
      color: #15803d;
      background: #f0fdf4;
      border: 1px solid #bbf7d0;
      padding: 4px 10px;
      border-radius: 999px;
      font-weight: 600;
    }

    .kf-refresh-btn { border-color: #e4e4e7; color: #18181b; }

    .kf-kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }

    .kf-kpi-card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 15px 18px;
    }

    .kf-kpi-label {
      font-size: 12px;
      font-weight: 500;
      color: #71717a;
      margin-bottom: 6px;
    }

    .kf-kpi-value {
      font-size: 22px;
      font-weight: 600;
      color: #18181b;
      font-variant-numeric: tabular-nums;
    }

    .kf-kpi-sub { font-size: 13px; font-weight: 500; color: #71717a; }
    .kf-val-green { color: #166534; }
    .kf-val-red { color: #b91c1c; }

    .kf-tab-bar {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      border-bottom: 1px solid #e4e4e7;
      padding-bottom: 10px;
      margin-bottom: 18px;
    }

    .kf-tab-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 14px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: #52525b;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }

    .kf-tab-btn mat-icon { font-size: 17px; width: 17px; height: 17px; }
    .kf-tab-btn:hover { background: #f4f4f5; color: #18181b; }
    .kf-tab-btn.active {
      background: #18181b;
      color: #ffffff;
      font-weight: 600;
    }

    .kf-count-pill {
      font-size: 11px;
      padding: 1px 6px;
      border-radius: 999px;
      background: rgba(113, 113, 122, 0.14);
    }
    .kf-tab-btn.active .kf-count-pill { background: rgba(255, 255, 255, 0.2); }

    .kf-overview-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 16px;
    }

    .kf-span-2 { grid-column: 1 / -1; }

    .kf-panel-card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 18px 20px;
    }

    .kf-panel-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      border-bottom: 1px solid #f4f4f5;
      padding-bottom: 10px;
      margin-bottom: 12px;
    }

    .kf-panel-head h2 { margin: 0 0 2px 0; font-size: 15px; font-weight: 600; color: #18181b; }
    .kf-panel-head p { margin: 0; font-size: 12.5px; color: #71717a; }

    .kf-empty-inline { font-size: 13px; color: #71717a; padding: 14px 0; }

    .kf-mini-list { display: flex; flex-direction: column; gap: 10px; }

    .kf-mini-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      background: #fafafa;
      border: 1px solid #e4e4e7;
      border-radius: 6px;
      flex-wrap: wrap;
    }

    .kf-filter-bar { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
    .kf-search-field { flex: 1 1 320px; }
    .kf-select-field { width: 210px; }

    .kf-table-card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      overflow-x: auto;
    }

    .kf-full-width { width: 100%; }
    .kf-primary-text { font-size: 13.5px; font-weight: 600; color: #18181b; }
    .kf-secondary-text { font-size: 12px; color: #52525b; margin-top: 2px; }

    .kf-code-pill {
      font-size: 11.5px;
      background: #fafafa;
      border: 1px solid #e4e4e7;
      padding: 1px 6px;
      border-radius: 4px;
      color: #27272a;
    }

    .kf-badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 4px;
      border: 1px solid #e4e4e7;
      background: #f4f4f5;
      color: #3f3f46;
    }

    .kf-role-admin { background: #ede7f6; color: #512da8; border-color: #d1c4e9; }
    .kf-role-provider { background: #eff6ff; color: #1d4ed8; border-color: #bfdbfe; }
    .kf-role-developer { background: #f0fdf4; color: #166534; border-color: #bbf7d0; }

    .kf-svc-published, .kf-status-active { background: #f0fdf4; color: #166534; border-color: #bbf7d0; }
    .kf-svc-deprecated, .kf-status-suspended, .kf-status-revoked { background: #fef2f2; color: #991b1b; border-color: #fecaca; }
    .kf-svc-draft, .kf-status-expired { background: #fffbeb; color: #92400e; border-color: #fde68a; }

    .kf-workspace-chip {
      display: inline-block;
      font-size: 11.5px;
      padding: 2px 8px;
      margin: 2px 4px 2px 0;
      background: #f4f4f5;
      border: 1px solid #e4e4e7;
      border-radius: 4px;
      color: #27272a;
    }

    .kf-row-actions { display: flex; gap: 6px; flex-wrap: wrap; }

    @media (max-width: 960px) {
      .kf-overview-grid { grid-template-columns: 1fr; }
    }
  `],
})
export class AdminConsoleComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly marketplaceService = inject(MarketplaceService);
  private readonly apiKeyService = inject(ApiKeyService);
  private readonly orgService = inject(OrganizationService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  activeTab = signal<AdminTab>('overview');
  loading = signal(true);
  refreshing = signal(false);

  overview = signal<AdminOverview | null>(null);
  users = signal<UserSummary[]>([]);
  services = signal<ServiceListing[]>([]);
  keys = signal<ProviderIssuedKey[]>([]);
  usageLogs = signal<AdminUsageLogItem[]>([]);
  auditLogs = signal<AuditLogEntry[]>([]);

  // Filters
  userSearch = signal('');
  userRoleFilter = signal('ALL');
  serviceSearch = signal('');
  serviceStatusFilter = signal('ALL');
  keySearch = signal('');
  keyStatusFilter = signal('ALL');
  keyRiskFilter = signal('ALL');
  trafficSearch = signal('');
  trafficStatusFilter = signal('ALL');
  auditSearch = signal('');

  userCols = ['user', 'role', 'profile', 'memberships', 'createdAt'];
  serviceCols = ['service', 'provider', 'limits', 'status', 'actions'];
  keyCols = ['developer', 'key', 'risk', 'status', 'actions'];
  trafficCols = ['time', 'developer', 'service', 'status', 'latency'];
  auditCols = ['createdAt', 'actorEmail', 'action', 'details'];

  flaggedKeys = computed(() =>
    this.keys().filter(
      (k) => k.status === 'SUSPENDED' || k.behavioralRiskScore >= 25 || k.riskAction === 'THROTTLE'
    )
  );

  pendingRateLimits = computed(() =>
    this.keys().filter((k) => k.rateLimitApprovalStatus === 'PENDING_APPROVAL')
  );

  filteredUsers = computed(() => {
    const term = this.userSearch().trim().toLowerCase();
    const role = this.userRoleFilter();
    return this.users().filter((u) => {
      if (role !== 'ALL' && u.role !== role) return false;
      if (!term) return true;
      return [u.fullName, u.email, u.organizationName, ...(u.memberships || []).map((m) => m.organizationName)]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  });

  filteredServices = computed(() => {
    const term = this.serviceSearch().trim().toLowerCase();
    const st = this.serviceStatusFilter();
    return this.services().filter((s) => {
      if (st !== 'ALL' && (s.status || 'PUBLISHED') !== st) return false;
      if (!term) return true;
      return [s.name, s.providerName, s.endpointUrl, s.category]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  });

  filteredKeys = computed(() => {
    const term = this.keySearch().trim().toLowerCase();
    const st = this.keyStatusFilter();
    const rk = this.keyRiskFilter();
    return this.keys().filter((k) => {
      if (st !== 'ALL' && k.status !== st) return false;
      if (rk === 'NORMAL' && k.behavioralRiskScore >= 25) return false;
      if (rk === 'MODERATE' && (k.behavioralRiskScore < 25 || k.behavioralRiskScore >= 45)) return false;
      if (rk === 'HIGH' && (k.behavioralRiskScore < 45 || k.behavioralRiskScore >= 70)) return false;
      if (rk === 'CRITICAL' && k.behavioralRiskScore < 70) return false;
      if (!term) return true;
      return [k.issuerName, k.issuerEmail, k.organizationName, k.serviceName, k.keyName, k.keyPrefix]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  });

  filteredUsageLogs = computed(() => {
    const term = this.trafficSearch().trim().toLowerCase();
    const st = this.trafficStatusFilter();
    return this.usageLogs().filter((l) => {
      if (st === '2XX' && l.statusCode >= 400) return false;
      if (st === 'ERR' && l.statusCode < 400) return false;
      if (st === '429' && l.statusCode !== 429) return false;
      if (!term) return true;
      return [l.serviceName, l.developerName, l.developerEmail, l.keyPrefix, l.endpoint]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  });

  filteredAuditLogs = computed(() => {
    const term = this.auditSearch().trim().toLowerCase();
    if (!term) return this.auditLogs();
    return this.auditLogs().filter((a) =>
      [a.actorEmail, a.action, a.details, a.targetType, a.targetId]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term))
    );
  });

  ngOnInit(): void {
    this.loadAll(true);

    interval(15000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadAll(false));
  }

  loadAll(initial: boolean): void {
    if (!initial) {
      this.refreshing.set(true);
    }

    forkJoin({
      overview: this.adminService.getOverview(),
      users: this.adminService.getUsers(),
      services: this.adminService.getServices(),
      keys: this.adminService.getKeys(),
      usageLogs: this.adminService.getUsageLogs(150),
      auditPage: this.orgService.getAuditLogs(null, 0, 100),
    }).subscribe({
      next: ({ overview, users, services, keys, usageLogs, auditPage }) => {
        this.overview.set(overview);
        this.users.set(users);
        this.services.set(services);
        this.keys.set(keys);
        this.usageLogs.set(usageLogs);
        this.auditLogs.set(auditPage.content);
        this.loading.set(false);
        this.refreshing.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.refreshing.set(false);
      },
    });
  }

  inspectKey(apiKeyId: string): void {
    this.router.navigate(['/provider/issued-keys', apiKeyId]);
  }

  reactivateKey(key: ProviderIssuedKey): void {
    this.apiKeyService.reactivate(key.apiKeyId).subscribe({
      next: () => {
        this.snackBar.open(`Reactivated key "${key.keyName}"`, 'Dismiss', { duration: 3000 });
        this.loadAll(false);
      },
      error: (err) => {
        this.snackBar.open(err?.error?.message || 'Failed to reactivate key', 'Dismiss', { duration: 3500 });
      },
    });
  }

  revokeKey(key: ProviderIssuedKey): void {
    this.adminService.revokeKey(key.apiKeyId).subscribe({
      next: () => {
        this.snackBar.open(`Revoked key "${key.keyName}"`, 'Dismiss', { duration: 3000 });
        this.loadAll(false);
      },
      error: (err) => {
        this.snackBar.open(err?.error?.message || 'Failed to revoke key', 'Dismiss', { duration: 3500 });
      },
    });
  }

  changeServiceStatus(service: ServiceListing, status: ServiceStatus): void {
    this.marketplaceService.updateServiceStatus(service.id, status).subscribe({
      next: () => {
        this.snackBar.open(`Updated "${service.name}" to ${status}`, 'Dismiss', { duration: 3000 });
        this.loadAll(false);
      },
      error: (err) => {
        this.snackBar.open(err?.error?.message || 'Failed to update service status', 'Dismiss', { duration: 3500 });
      },
    });
  }

  approveRateLimit(key: ProviderIssuedKey): void {
    this.marketplaceService.approveRateLimitRequest(key.apiKeyId).subscribe({
      next: () => {
        this.snackBar.open(`Approved ${key.requestedRateLimit} rpm for "${key.keyName}"`, 'Dismiss', { duration: 3000 });
        this.loadAll(false);
      },
      error: (err) => {
        this.snackBar.open(err?.error?.message || 'Failed to approve rate limit request', 'Dismiss', { duration: 3500 });
      },
    });
  }

  rejectRateLimit(key: ProviderIssuedKey): void {
    this.marketplaceService.rejectRateLimitRequest(key.apiKeyId).subscribe({
      next: () => {
        this.snackBar.open(`Rejected rate limit request for "${key.keyName}"`, 'Dismiss', { duration: 3000 });
        this.loadAll(false);
      },
      error: (err) => {
        this.snackBar.open(err?.error?.message || 'Failed to reject rate limit request', 'Dismiss', { duration: 3500 });
      },
    });
  }
}
