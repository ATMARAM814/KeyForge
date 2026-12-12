import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MarketplaceService } from '../../../core/services/marketplace.service';
import { UserModeService } from '../../../core/services/user-mode.service';
import { ServiceListing } from '../../../core/models/marketplace.model';
import { ApiKey } from '../../../core/models/api-key.model';
import { PublishServiceDialogComponent } from './publish-service-dialog.component';
import { formatServicePricingLabel } from '../../../shared/utils/format.utils';

@Component({
  selector: 'kf-provider-services',
  standalone: true,
  imports: [
    CommonModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatTableModule,
    MatChipsModule,
    MatDialogModule,
    MatSnackBarModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
  ],
  template: `
    <div class="kf-provider-page">
      <div class="kf-provider-header">
        <div>
          <h1>{{ isAdmin ? 'All Platform Services (Read-Only)' : 'Provider Governance & Policy Console' }}</h1>
          <p>{{ isAdmin
            ? 'Platform owner visibility across all provider listings, policy templates, and developer rate-limit elevation requests.'
            : 'Configure provider security policies, audit traffic limits, and review developer elevation requests.' }}</p>
        </div>
        @if (!isAdmin) {
          <button mat-flat-button color="primary" class="kf-btn-publish" (click)="openPublishDialog()">
            <mat-icon>add</mat-icon>
            <span>Publish Service / Model</span>
          </button>
        }
      </div>

      <!-- Quick Metrics -->
      <div class="kf-metrics-row">
        <mat-card class="kf-metric-card">
          <div class="kf-metric-label">Published Services</div>
          <div class="kf-metric-value">{{ services().length }}</div>
        </mat-card>
        <mat-card class="kf-metric-card">
          <div class="kf-metric-label">Pending Quota Elevation Requests</div>
          <div class="kf-metric-value" [class.kf-metric-alert]="pendingRequestsCount() > 0">
            {{ pendingRequestsCount() }}
          </div>
        </mat-card>
        <mat-card class="kf-metric-card">
          <div class="kf-metric-label">Gateway Policy Enforcement</div>
          <div class="kf-metric-value kf-status-up">Active & Enforced</div>
        </mat-card>
      </div>

      <!-- Tab Navigation -->
      <div class="kf-tab-bar">
        <button
          class="kf-tab-btn"
          [class.active]="activeTab() === 'services'"
          (click)="activeTab.set('services')"
        >
          <mat-icon>hub</mat-icon>
          <span>Published Services & Policy Templates</span>
          <span class="kf-tab-count">{{ services().length }}</span>
        </button>

        <button
          class="kf-tab-btn"
          [class.active]="activeTab() === 'requests'"
          (click)="activeTab.set('requests')"
        >
          <mat-icon>speed</mat-icon>
          <span>Rate Limit Increase Requests</span>
          @if (pendingRequestsCount() > 0) {
            <span class="kf-tab-badge">{{ pendingRequestsCount() }}</span>
          }
        </button>
      </div>

      <!-- TAB 1: Services & Policy Templates -->
      @if (activeTab() === 'services') {
        <mat-card class="kf-services-table-card">
          @if (loading()) {
            <div class="kf-table-loading">
              <mat-spinner diameter="40"></mat-spinner>
              <p>Loading your services & policy templates...</p>
            </div>
          } @else if (services().length === 0) {
            <div class="kf-table-empty">
              <mat-icon>cloud_off</mat-icon>
              <h3>No services published yet</h3>
              <p>{{ isAdmin ? 'No provider services have been listed on the platform yet.' : 'Click "Publish Service / Model" above to list your first API or AI model with governance templates.' }}</p>
              @if (!isAdmin) {
                <button mat-flat-button color="primary" (click)="openPublishDialog()">
                  <mat-icon>add</mat-icon> Publish Your First Service
                </button>
              }
            </div>
          } @else {
            <table mat-table [dataSource]="services()" class="kf-table">
              <ng-container matColumnDef="name">
                <th mat-header-cell *matHeaderCellDef>Name & Category</th>
                <td mat-cell *matCellDef="let s">
                  <div class="kf-table-name">{{ s.name }}</div>
                  <div class="kf-cat-row">
                    <span class="kf-lifecycle-badge"
                          [class.kf-lifecycle--pub]="(s.status || 'PUBLISHED') === 'PUBLISHED'"
                          [class.kf-lifecycle--draft]="s.status === 'DRAFT'"
                          [class.kf-lifecycle--dep]="s.status === 'DEPRECATED'">
                      {{ s.status || 'PUBLISHED' }}
                    </span>
                    <span class="kf-cat-badge">{{ s.category }}</span>
                    <span class="kf-tier-badge">{{ formatPricingLabel(s) }}</span>
                    @if (s.upstreamAuthType && s.upstreamAuthType !== 'NONE') {
                      <span class="kf-tier-badge">{{ s.upstreamAuthType === 'API_KEY' ? 'Auth: API Key' : 'Auth: Bearer' }}</span>
                    }
                  </div>
                </td>
              </ng-container>

              <ng-container matColumnDef="endpoint">
                <th mat-header-cell *matHeaderCellDef>Gateway Endpoint</th>
                <td mat-cell *matCellDef="let s">
                  <code>{{ s.endpointUrl }}</code>
                </td>
              </ng-container>

              <ng-container matColumnDef="rateLimit">
                <th mat-header-cell *matHeaderCellDef>Rate Limit Bounds</th>
                <td mat-cell *matCellDef="let s">
                  <div class="kf-rate-info">
                    <strong>Default:</strong> {{ s.defaultRateLimit || s.rateLimitPerMinute }} rpm
                  </div>
                  <div class="kf-rate-max">
                    <strong>Max Ceiling:</strong> {{ s.maxRateLimit || 1000 }} rpm
                  </div>
                </td>
              </ng-container>

              <ng-container matColumnDef="policy">
                <th mat-header-cell *matHeaderCellDef>Provider Policy Template</th>
                <td mat-cell *matCellDef="let s">
                  <div class="kf-policy-tags">
                    <span class="kf-policy-tag" title="Maximum expiration duration">
                      Max Expiry: {{ s.maxExpiryDays || 365 }}d
                    </span>
                    <span class="kf-policy-tag" [class.kf-tag-ok]="s.allowNeverExpires" [class.kf-tag-deny]="!s.allowNeverExpires">
                      {{ s.allowNeverExpires ? 'Never Allowed' : 'No Permanent Keys' }}
                    </span>
                    <span class="kf-policy-tag" [class.kf-tag-warn]="s.requireIpAllowlistForProduction">
                      {{ s.requireIpAllowlistForProduction ? 'IP Allowlist Required (Prod)' : 'Optional Allowlist' }}
                    </span>
                  </div>
                </td>
              </ng-container>

              <ng-container matColumnDef="actions">
                <th mat-header-cell *matHeaderCellDef>Actions</th>
                <td mat-cell *matCellDef="let s">
                  <div class="kf-row-actions">
                    <button mat-stroked-button class="kf-row-btn" (click)="editService(s)" title="Edit Service">
                      Edit
                    </button>
                    @if (s.status === 'DRAFT' || s.status === 'DEPRECATED') {
                      <button mat-flat-button color="primary" class="kf-row-btn" (click)="changeServiceStatus(s, 'PUBLISHED')">
                        Publish
                      </button>
                    } @else {
                      <button mat-stroked-button class="kf-row-btn kf-row-btn--warn" (click)="changeServiceStatus(s, 'DEPRECATED')">
                        Deprecate
                      </button>
                    }
                    <button mat-icon-button color="warn" (click)="deleteService(s)" title="Delete Service">
                      <mat-icon>delete_outline</mat-icon>
                    </button>
                  </div>
                </td>
              </ng-container>

              <tr mat-header-row *matHeaderRowDef="columns"></tr>
              <tr mat-row *matRowDef="let row; columns: columns"></tr>
            </table>
          }
        </mat-card>
      }

      <!-- TAB 2: Rate Limit Increase Requests -->
      @if (activeTab() === 'requests') {
        <mat-card class="kf-services-table-card">
          @if (loadingRequests()) {
            <div class="kf-table-loading">
              <mat-spinner diameter="40"></mat-spinner>
              <p>Loading rate limit elevation requests...</p>
            </div>
          } @else if (rateLimitRequests().length === 0) {
            <div class="kf-table-empty">
              <mat-icon>verified</mat-icon>
              <h3>No Rate Limit Elevation Requests</h3>
              <p>All developers are currently operating within your standard plan quota baselines.</p>
            </div>
          } @else {
            <table mat-table [dataSource]="rateLimitRequests()" class="kf-table">
              <ng-container matColumnDef="key">
                <th mat-header-cell *matHeaderCellDef>Key / App Identity</th>
                <td mat-cell *matCellDef="let r">
                  <div class="kf-table-name">{{ r.name }}</div>
                  <div class="kf-key-meta">
                    <code>{{ r.keyPrefix }}...</code>
                    <span class="kf-client-chip">{{ r.clientType || 'SERVER' }}</span>
                  </div>
                </td>
              </ng-container>

              <ng-container matColumnDef="service">
                <th mat-header-cell *matHeaderCellDef>Service Target</th>
                <td mat-cell *matCellDef="let r">
                  <div class="kf-table-name">{{ r.serviceName }}</div>
                  <div class="kf-owner-email">{{ r.ownerEmail || 'No contact' }}</div>
                </td>
              </ng-container>

              <ng-container matColumnDef="traffic">
                <th mat-header-cell *matHeaderCellDef>Declared Baseline Profile</th>
                <td mat-cell *matCellDef="let r">
                  <div class="kf-baseline-line">
                    <span>Expected Daily:</span> <strong>{{ r.expectedRequestsPerDay ? (r.expectedRequestsPerDay | number) : '—' }}</strong>
                  </div>
                  <div class="kf-baseline-line">
                    <span>Expected Peak:</span> <strong>{{ r.expectedPeakPerMinute ? r.expectedPeakPerMinute + ' rpm' : '—' }}</strong>
                  </div>
                  <div class="kf-baseline-line">
                    <span>Regions:</span> <code>{{ r.typicalRegions || 'GLOBAL' }}</code>
                  </div>
                </td>
              </ng-container>

              <ng-container matColumnDef="requestQuota">
                <th mat-header-cell *matHeaderCellDef>Quota Request</th>
                <td mat-cell *matCellDef="let r">
                  <div class="kf-quota-comparison">
                    <span class="kf-quota-current">Current: {{ r.rateLimitPerMinute }} rpm</span>
                    <mat-icon class="kf-arrow-icon">arrow_forward</mat-icon>
                    <span class="kf-quota-requested">Requested: {{ r.requestedRateLimit }} rpm</span>
                  </div>
                  <div class="kf-reason-box" *ngIf="r.requestedRateLimitReason">
                    <strong>Reason:</strong> "{{ r.requestedRateLimitReason }}"
                  </div>
                </td>
              </ng-container>

              <ng-container matColumnDef="status">
                <th mat-header-cell *matHeaderCellDef>Approval Status</th>
                <td mat-cell *matCellDef="let r">
                  @switch (r.rateLimitApprovalStatus) {
                    @case ('PENDING_APPROVAL') {
                      <span class="kf-status-pill kf-status-pending">
                        <mat-icon>hourglass_top</mat-icon> Pending Approval
                      </span>
                    }
                    @case ('APPROVED') {
                      <span class="kf-status-pill kf-status-approved">
                        <mat-icon>check_circle</mat-icon> Approved
                      </span>
                    }
                    @case ('REJECTED') {
                      <span class="kf-status-pill kf-status-rejected">
                        <mat-icon>cancel</mat-icon> Rejected
                      </span>
                    }
                    @default {
                      <span class="kf-status-pill">{{ r.rateLimitApprovalStatus }}</span>
                    }
                  }
                </td>
              </ng-container>

              <ng-container matColumnDef="actions">
                <th mat-header-cell *matHeaderCellDef>Provider Action</th>
                <td mat-cell *matCellDef="let r">
                  @if (r.rateLimitApprovalStatus === 'PENDING_APPROVAL') {
                    @if (isAdmin) {
                      <span class="kf-resolved-text">Awaiting Owning Provider</span>
                    } @else {
                      <div class="kf-action-btns">
                        <button
                          mat-flat-button
                          class="kf-btn-approve"
                          (click)="approveRequest(r)"
                          [disabled]="processingKeyId() === r.id"
                        >
                          <mat-icon>check</mat-icon>
                          <span>Approve</span>
                        </button>
                        <button
                          mat-stroked-button
                          class="kf-btn-reject"
                          (click)="rejectRequest(r)"
                          [disabled]="processingKeyId() === r.id"
                        >
                          <mat-icon>close</mat-icon>
                          <span>Reject</span>
                        </button>
                      </div>
                    }
                  } @else {
                    <span class="kf-resolved-text">Resolved</span>
                  }
                </td>
              </ng-container>

              <tr mat-header-row *matHeaderRowDef="requestColumns"></tr>
              <tr mat-row *matRowDef="let row; columns: requestColumns"></tr>
            </table>
          }
        </mat-card>
      }
    </div>
  `,
  styles: [`
    .kf-provider-page {
      padding: 28px 32px;
      max-width: 1200px;
      margin: 0 auto;
    }

    .kf-provider-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      margin-bottom: 20px;
    }

    .kf-provider-header h1 {
      font-size: 22px;
      font-weight: 600;
      margin: 0 0 4px 0;
      color: #18181b;
      letter-spacing: -0.02em;
    }

    .kf-provider-header p {
      color: #71717a;
      margin: 0;
      font-size: 13.5px;
    }

    .kf-btn-publish {
      height: 36px;
      font-weight: 500;
      background: #18181b !important;
      color: #ffffff !important;
      border-radius: 6px !important;
    }

    .kf-metrics-row {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 16px;
      margin-bottom: 20px;
    }

    .kf-metric-card {
      padding: 16px 20px !important;
      border-radius: 8px !important;
      background: #ffffff;
      border: 1px solid #e4e4e7;
    }

    .kf-metric-label {
      font-size: 12px;
      color: #71717a;
      font-weight: 500;
      margin-bottom: 6px;
    }

    .kf-metric-value {
      font-size: 22px;
      font-weight: 600;
      color: #18181b;
      font-variant-numeric: tabular-nums;
    }

    .kf-metric-alert {
      color: #b45309;
    }

    .kf-status-up {
      color: #166534;
    }

    .kf-tab-bar {
      display: flex;
      gap: 6px;
      margin-bottom: 14px;
      border-bottom: 1px solid #e4e4e7;
    }

    .kf-tab-btn {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 14px;
      border: none;
      border-bottom: 2px solid transparent;
      background: transparent;
      color: #71717a;
      font-weight: 500;
      font-size: 13.5px;
      cursor: pointer;
    }

    .kf-tab-btn:hover {
      color: #18181b;
    }

    .kf-tab-btn.active {
      color: #18181b;
      border-bottom-color: #18181b;
      font-weight: 600;
    }

    .kf-tab-count {
      background: #f4f4f5;
      color: #52525b;
      font-size: 11px;
      padding: 1px 6px;
      border-radius: 4px;
      font-weight: 600;
    }

    .kf-tab-badge {
      background: #dc2626;
      color: #fff;
      font-size: 11px;
      padding: 1px 6px;
      border-radius: 4px;
      font-weight: 600;
    }

    .kf-services-table-card {
      border-radius: 8px !important;
      overflow: hidden;
      padding: 0 !important;
      border: 1px solid #e4e4e7;
    }

    .kf-table {
      width: 100%;
    }

    .kf-table th {
      background: #fafafa;
      color: #71717a;
      font-weight: 500;
      font-size: 12px;
      padding: 12px 16px;
    }

    .kf-table td {
      padding: 14px 16px;
      border-bottom: 1px solid #f4f4f5;
      vertical-align: middle;
    }

    .kf-table-name {
      font-weight: 600;
      color: #18181b;
      font-size: 13.5px;
      margin-bottom: 4px;
    }

    .kf-cat-row {
      display: flex;
      gap: 6px;
      align-items: center;
    }

    .kf-cat-badge {
      font-size: 11px;
      padding: 1px 6px;
      border-radius: 4px;
      background: #f4f4f5;
      color: #3f3f46;
      font-weight: 500;
    }

    .kf-tier-badge {
      font-size: 11px;
      padding: 1px 6px;
      border-radius: 4px;
      background: #fafafa;
      color: #71717a;
      border: 1px solid #e4e4e7;
    }

    .kf-policy-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .kf-policy-tag {
      font-size: 11px;
      padding: 2px 6px;
      border-radius: 4px;
      background: #fafafa;
      color: #3f3f46;
      font-weight: 500;
      border: 1px solid #e4e4e7;
    }

    .kf-tag-ok {
      background: #f0fdf4;
      color: #166534;
      border-color: #bbf7d0;
    }

    .kf-tag-deny {
      background: #fef2f2;
      color: #991b1b;
      border-color: #fecaca;
    }

    .kf-tag-warn {
      background: #fffbeb;
      color: #92400e;
      border-color: #fde68a;
    }

    .kf-key-meta {
      display: flex;
      gap: 8px;
      align-items: center;
      margin-top: 4px;
    }

    .kf-client-chip {
      font-size: 10px;
      text-transform: uppercase;
      font-weight: 600;
      padding: 1px 5px;
      border-radius: 4px;
      background: #f4f4f5;
      color: #52525b;
    }

    .kf-owner-email {
      font-size: 12px;
      color: #71717a;
    }

    .kf-baseline-line {
      font-size: 12px;
      color: #52525b;
      margin-bottom: 2px;
    }

    .kf-baseline-line span {
      color: #71717a;
      margin-right: 4px;
    }

    .kf-quota-comparison {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
    }

    .kf-quota-current {
      color: #71717a;
    }

    .kf-arrow-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
      color: #a1a1aa;
    }

    .kf-quota-requested {
      font-weight: 600;
      color: #18181b;
    }

    .kf-reason-box {
      margin-top: 6px;
      background: #fafafa;
      padding: 6px 10px;
      border-radius: 4px;
      border-left: 2px solid #52525b;
      font-size: 12px;
      color: #3f3f46;
    }

    .kf-status-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11.5px;
      font-weight: 500;
      padding: 2px 8px;
      border-radius: 4px;
    }

    .kf-status-pill mat-icon {
      font-size: 15px;
      width: 15px;
      height: 15px;
    }

    .kf-status-pending {
      background: #fef3c7;
      color: #92400e;
    }

    .kf-status-approved {
      background: #dcfce7;
      color: #166534;
    }

    .kf-status-rejected {
      background: #fee2e2;
      color: #991b1b;
    }

    .kf-action-btns {
      display: flex;
      gap: 8px;
    }

    .kf-btn-approve {
      background: #16a34a !important;
      color: #fff !important;
      font-size: 12px;
      font-weight: 700;
      height: 32px;
      padding: 0 12px;
      border-radius: 6px;
    }

    .kf-btn-approve mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
      margin-right: 4px;
    }

    .kf-btn-reject {
      color: #dc2626 !important;
      border-color: #fca5a5 !important;
      font-size: 12px;
      font-weight: 700;
      height: 32px;
      padding: 0 12px;
      border-radius: 6px;
    }

    .kf-btn-reject mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
      margin-right: 4px;
    }

    .kf-resolved-text {
      font-size: 12px;
      color: #94a3b8;
      font-style: italic;
    }

    .kf-table-loading, .kf-table-empty {
      padding: 48px;
      text-align: center;
      color: #64748b;
    }

    .kf-table-empty mat-icon {
      font-size: 40px;
      width: 40px;
      height: 40px;
      color: #94a3b8;
      margin-bottom: 12px;
    }

    .kf-lifecycle-badge {
      font-size: 10.5px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 4px;
      letter-spacing: 0.03em;
    }

    .kf-lifecycle--pub {
      background: #f0fdf4;
      color: #166534;
      border: 1px solid #bbf7d0;
    }

    .kf-lifecycle--draft {
      background: #f4f4f5;
      color: #3f3f46;
      border: 1px solid #e4e4e7;
    }

    .kf-lifecycle--dep {
      background: #fffbeb;
      color: #92400e;
      border: 1px solid #fde68a;
    }

    .kf-row-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .kf-row-btn {
      height: 30px !important;
      font-size: 12px !important;
      padding: 0 10px !important;
      min-width: auto !important;
    }

    .kf-row-btn--warn {
      color: #92400e !important;
      border-color: #fde68a !important;
    }
  `],
})
export class ProviderServicesComponent implements OnInit {
  private readonly marketplaceService = inject(MarketplaceService);
  private readonly userModeService = inject(UserModeService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  readonly isAdmin = this.userModeService.isAdmin();

  activeTab = signal<'services' | 'requests'>('services');

  loading = signal(true);
  services = signal<ServiceListing[]>([]);
  columns = this.isAdmin
    ? ['name', 'endpoint', 'rateLimit', 'policy']
    : ['name', 'endpoint', 'rateLimit', 'policy', 'actions'];

  loadingRequests = signal(false);
  rateLimitRequests = signal<ApiKey[]>([]);
  requestColumns = ['key', 'service', 'traffic', 'requestQuota', 'status', 'actions'];

  processingKeyId = signal<string | null>(null);

  get pendingRequestsCount(): () => number {
    return () => this.rateLimitRequests().filter(r => r.rateLimitApprovalStatus === 'PENDING_APPROVAL').length;
  }

  ngOnInit(): void {
    this.loadMyServices();
    this.loadRateLimitRequests();
  }

  loadMyServices(): void {
    this.loading.set(true);
    this.marketplaceService.getMyServices().subscribe({
      next: (data) => {
        this.services.set(data);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }

  loadRateLimitRequests(): void {
    this.loadingRequests.set(true);
    this.marketplaceService.getProviderRateLimitRequests().subscribe({
      next: (requests) => {
        this.rateLimitRequests.set(requests);
        this.loadingRequests.set(false);
      },
      error: () => {
        this.loadingRequests.set(false);
      },
    });
  }

  approveRequest(req: ApiKey): void {
    this.processingKeyId.set(req.id);
    this.marketplaceService.approveRateLimitRequest(req.id).subscribe({
      next: () => {
        this.processingKeyId.set(null);
        this.snackBar.open(`Approved rate limit of ${req.requestedRateLimit} rpm for key '${req.name}'!`, 'Dismiss', { duration: 3500 });
        this.loadRateLimitRequests();
      },
      error: (err) => {
        this.processingKeyId.set(null);
        this.snackBar.open(err.error?.message || 'Failed to approve request', 'Dismiss', { duration: 3500 });
      },
    });
  }

  rejectRequest(req: ApiKey): void {
    this.processingKeyId.set(req.id);
    this.marketplaceService.rejectRateLimitRequest(req.id).subscribe({
      next: () => {
        this.processingKeyId.set(null);
        this.snackBar.open(`Rejected rate limit request for '${req.name}'.`, 'Dismiss', { duration: 3500 });
        this.loadRateLimitRequests();
      },
      error: (err) => {
        this.processingKeyId.set(null);
        this.snackBar.open(err.error?.message || 'Failed to reject request', 'Dismiss', { duration: 3500 });
      },
    });
  }

  openPublishDialog(): void {
    const ref = this.dialog.open(PublishServiceDialogComponent, {
      width: '700px',
      maxWidth: '95vw',
    });
    ref.afterClosed().subscribe((created) => {
      if (created) {
        this.loadMyServices();
      }
    });
  }

  editService(service: ServiceListing): void {
    const ref = this.dialog.open(PublishServiceDialogComponent, {
      width: '700px',
      maxWidth: '95vw',
      data: { service },
    });
    ref.afterClosed().subscribe((updated) => {
      if (updated) {
        this.loadMyServices();
      }
    });
  }

  changeServiceStatus(service: ServiceListing, status: 'DRAFT' | 'PUBLISHED' | 'DEPRECATED'): void {
    if (status === 'DEPRECATED' && !confirm(`Deprecate '${service.name}'? It will be hidden from new consumers while existing keys keep working.`)) {
      return;
    }
    this.marketplaceService.updateServiceStatus(service.id, status).subscribe({
      next: () => {
        this.snackBar.open(`Service '${service.name}' updated to ${status}.`, 'Dismiss', { duration: 3000 });
        this.loadMyServices();
      },
      error: (err) => {
        this.snackBar.open(err.error?.message || 'Failed to update service status', 'Dismiss', { duration: 3500 });
      },
    });
  }

  formatPricingLabel = formatServicePricingLabel;

  deleteService(service: ServiceListing): void {
    if (!confirm(`Are you sure you want to unpublish '${service.name}'?`)) return;

    this.marketplaceService.deleteService(service.id).subscribe({
      next: () => {
        this.snackBar.open('Service deleted', 'Dismiss', { duration: 2500 });
        this.loadMyServices();
      },
      error: () => {
        this.snackBar.open('Failed to delete service', 'Dismiss', { duration: 3000 });
      },
    });
  }
}
