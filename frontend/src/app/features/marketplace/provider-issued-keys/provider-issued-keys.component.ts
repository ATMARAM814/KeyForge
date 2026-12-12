import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MarketplaceService } from '../../../core/services/marketplace.service';
import { ProviderIssuedKey } from '../../../core/models/marketplace.model';

@Component({
  selector: 'kf-provider-issued-keys',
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
    MatProgressSpinnerModule,
  ],
  template: `
    <div class="kf-page">
      <div class="kf-page-header">
        <div>
          <h1 class="kf-page-title">Issued Keys &amp; Subscribers</h1>
          <p class="kf-page-subtitle">
            View developers and workspaces that generated API keys for services listed by your company.
          </p>
        </div>
        <button mat-stroked-button (click)="load()" class="kf-refresh-btn">
          <mat-icon>refresh</mat-icon>
          <span>Refresh</span>
        </button>
      </div>

      <!-- Summary Cards -->
      <div class="kf-metrics-row">
        <div class="kf-metric-card">
          <div class="kf-metric-label">Total Issued Keys</div>
          <div class="kf-metric-value">{{ issuedKeys().length }}</div>
        </div>
        <div class="kf-metric-card">
          <div class="kf-metric-label">Active Keys</div>
          <div class="kf-metric-value kf-val-green">{{ activeCount() }}</div>
        </div>
        <div class="kf-metric-card">
          <div class="kf-metric-label">Subscriber Workspaces</div>
          <div class="kf-metric-value">{{ uniqueWorkspaceCount() }}</div>
        </div>
        <div class="kf-metric-card">
          <div class="kf-metric-label">Suspended / Revoked</div>
          <div class="kf-metric-value" [class.kf-val-red]="flaggedCount() > 0">{{ flaggedCount() }}</div>
        </div>
      </div>

      <!-- Filters -->
      <div class="kf-filters-bar">
        <mat-form-field appearance="outline" class="kf-search-field">
          <mat-label>Search developer, email, workspace, or key</mat-label>
          <mat-icon matPrefix>search</mat-icon>
          <input
            matInput
            [ngModel]="searchTerm()"
            (ngModelChange)="searchTerm.set($event)"
            placeholder="Name, email, organization, key prefix..."
          />
        </mat-form-field>

        <mat-form-field appearance="outline" class="kf-filter-select">
          <mat-label>Listed Service</mat-label>
          <mat-select [ngModel]="selectedService()" (ngModelChange)="selectedService.set($event)">
            <mat-option value="ALL">All Listed Services</mat-option>
            @for (svc of serviceOptions(); track svc.id) {
              <mat-option [value]="svc.id">{{ svc.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        <mat-form-field appearance="outline" class="kf-filter-select">
          <mat-label>Key Status</mat-label>
          <mat-select [ngModel]="selectedStatus()" (ngModelChange)="selectedStatus.set($event)">
            <mat-option value="ALL">All Statuses</mat-option>
            <mat-option value="ACTIVE">ACTIVE</mat-option>
            <mat-option value="SUSPENDED">SUSPENDED</mat-option>
            <mat-option value="REVOKED">REVOKED</mat-option>
            <mat-option value="EXPIRED">EXPIRED</mat-option>
          </mat-select>
        </mat-form-field>
      </div>

      @if (loading()) {
        <div class="kf-loading-box">
          <mat-spinner diameter="36"></mat-spinner>
          <p>Loading issued API keys for your services...</p>
        </div>
      } @else if (filteredKeys().length === 0) {
        <div class="kf-empty-card">
          <mat-icon>vpn_key_off</mat-icon>
          <h3>No matching issued API keys</h3>
          <p>
            @if (issuedKeys().length === 0) {
              No developers have generated an API key for your listed services yet.
            } @else {
              Try clearing your search or changing the selected service/status filter.
            }
          </p>
        </div>
      } @else {
        <div class="kf-table-card">
          <table mat-table [dataSource]="filteredKeys()" class="kf-table">
            <ng-container matColumnDef="issuer">
              <th mat-header-cell *matHeaderCellDef>Issued By</th>
              <td mat-cell *matCellDef="let k">
                <div class="kf-primary-text">{{ k.issuerName }}</div>
                <div class="kf-secondary-text">{{ k.issuerEmail || k.ownerContactEmail || '—' }}</div>
                @if (k.ownerContactEmail && k.issuerEmail && k.ownerContactEmail !== k.issuerEmail) {
                  <div class="kf-hint-text">Contact: {{ k.ownerContactEmail }}</div>
                }
              </td>
            </ng-container>

            <ng-container matColumnDef="workspace">
              <th mat-header-cell *matHeaderCellDef>Workspace &amp; Project</th>
              <td mat-cell *matCellDef="let k">
                <div class="kf-primary-text">{{ k.organizationName || 'Personal Workspace' }}</div>
                <div class="kf-secondary-text">
                  {{ k.projectName || 'Default Project' }}
                  <span class="kf-env-pill">{{ k.environment }}</span>
                </div>
              </td>
            </ng-container>

            <ng-container matColumnDef="service">
              <th mat-header-cell *matHeaderCellDef>Service Listed</th>
              <td mat-cell *matCellDef="let k">
                <div class="kf-primary-text">{{ k.serviceName }}</div>
                <div class="kf-secondary-text">{{ k.serviceCategory }} · {{ k.serviceStatus }}</div>
              </td>
            </ng-container>

            <ng-container matColumnDef="apiKey">
              <th mat-header-cell *matHeaderCellDef>API Key</th>
              <td mat-cell *matCellDef="let k">
                <div class="kf-primary-text">{{ k.keyName }}</div>
                <div class="kf-key-meta">
                  <code class="kf-code-pill">{{ k.keyPrefix }}••••</code>
                  <span class="kf-client-pill">{{ k.clientType }}</span>
                </div>
              </td>
            </ng-container>

            <ng-container matColumnDef="limits">
              <th mat-header-cell *matHeaderCellDef>Quota &amp; Risk</th>
              <td mat-cell *matCellDef="let k">
                <div class="kf-primary-text">{{ k.rateLimitPerMinute }} req/min</div>
                <div class="kf-secondary-text">
                  Risk:
                  <span
                    class="kf-risk-score"
                    [class.kf-risk-high]="k.behavioralRiskScore >= 70"
                    [class.kf-risk-med]="k.behavioralRiskScore >= 25 && k.behavioralRiskScore < 70"
                  >
                    {{ k.behavioralRiskScore }} pts
                  </span>
                  · {{ k.riskAction || 'ALLOW' }}
                </div>
              </td>
            </ng-container>

            <ng-container matColumnDef="status">
              <th mat-header-cell *matHeaderCellDef>Status &amp; Issued</th>
              <td mat-cell *matCellDef="let k">
                <span class="kf-status-badge" [class]="'kf-status-' + k.status.toLowerCase()">
                  {{ k.status }}
                </span>
                <div class="kf-secondary-text" style="margin-top: 4px;">
                  Issued {{ k.createdAt | date: 'mediumDate' }}
                </div>
                @if (k.lastUsedAt) {
                  <div class="kf-hint-text">Last used {{ k.lastUsedAt | date: 'short' }}</div>
                }
              </td>
            </ng-container>

            <ng-container matColumnDef="actions">
              <th mat-header-cell *matHeaderCellDef style="text-align: right;">Inspect</th>
              <td mat-cell *matCellDef="let k" style="text-align: right;">
                <button mat-stroked-button class="kf-detail-btn" (click)="openInspect(k)">
                  <mat-icon style="font-size: 16px; width: 16px; height: 16px; margin-right: 4px;">analytics</mat-icon>
                  <span>Inspect</span>
                </button>
              </td>
            </ng-container>

            <tr mat-header-row *matHeaderRowDef="displayedColumns"></tr>
            <tr mat-row *matRowDef="let row; columns: displayedColumns;"></tr>
          </table>
        </div>
      }
    </div>
  `,
  styles: [`
    .kf-page {
      padding: 24px 32px;
      max-width: 1280px;
      margin: 0 auto;
    }

    .kf-page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 20px;
      gap: 16px;
    }

    .kf-page-title {
      font-size: 22px;
      font-weight: 600;
      color: #18181b;
      margin: 0 0 4px 0;
    }

    .kf-page-subtitle {
      color: #71717a;
      font-size: 13.5px;
      margin: 0;
    }

    .kf-refresh-btn {
      color: #27272a;
      border-color: #e4e4e7;
    }

    .kf-metrics-row {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 14px;
      margin-bottom: 20px;
    }

    .kf-metric-card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 16px 18px;
    }

    .kf-metric-label {
      font-size: 12px;
      font-weight: 500;
      color: #71717a;
      margin-bottom: 6px;
    }

    .kf-metric-value {
      font-size: 24px;
      font-weight: 600;
      color: #18181b;
      font-variant-numeric: tabular-nums;
    }

    .kf-val-green { color: #166534; }
    .kf-val-red { color: #b91c1c; }

    .kf-filters-bar {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 16px;
    }

    .kf-search-field { flex: 1 1 320px; }
    .kf-filter-select { width: 220px; }

    .kf-loading-box, .kf-empty-card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 48px 24px;
      text-align: center;
      color: #71717a;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }

    .kf-empty-card h3 {
      margin: 4px 0 0 0;
      color: #18181b;
      font-size: 16px;
      font-weight: 600;
    }

    .kf-empty-card p { margin: 0; font-size: 13.5px; }

    .kf-table-card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      overflow-x: auto;
    }

    .kf-table { width: 100%; }

    .kf-primary-text { font-size: 13.5px; font-weight: 600; color: #18181b; }
    .kf-secondary-text { font-size: 12.5px; color: #52525b; margin-top: 2px; }
    .kf-hint-text { font-size: 11.5px; color: #71717a; margin-top: 2px; }

    .kf-env-pill {
      display: inline-block;
      margin-left: 6px;
      padding: 1px 6px;
      font-size: 10.5px;
      font-weight: 600;
      background: #f4f4f5;
      color: #3f3f46;
      border-radius: 4px;
    }

    .kf-key-meta { display: flex; align-items: center; gap: 6px; margin-top: 3px; }

    .kf-code-pill {
      font-size: 12px;
      background: #fafafa;
      border: 1px solid #e4e4e7;
      padding: 1px 6px;
      border-radius: 4px;
      color: #27272a;
    }

    .kf-client-pill {
      font-size: 10.5px;
      font-weight: 600;
      color: #52525b;
      background: #f4f4f5;
      padding: 1px 6px;
      border-radius: 4px;
    }

    .kf-status-badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 4px;
      border: 1px solid #e4e4e7;
    }

    .kf-status-active { background: #f0fdf4; color: #166534; border-color: #bbf7d0; }
    .kf-status-suspended, .kf-status-revoked { background: #fef2f2; color: #991b1b; border-color: #fecaca; }
    .kf-status-expired { background: #fffbeb; color: #92400e; border-color: #fde68a; }

    .kf-risk-score { font-weight: 600; color: #166534; }
    .kf-risk-med { color: #b45309; }
    .kf-risk-high { color: #b91c1c; }

    .kf-detail-btn {
      font-size: 12.5px;
      border-color: #e4e4e7;
      color: #18181b;
    }

    @media (max-width: 900px) {
      .kf-metrics-row { grid-template-columns: repeat(2, 1fr); }
    }
  `],
})
export class ProviderIssuedKeysComponent implements OnInit {
  private readonly marketplaceService = inject(MarketplaceService);
  private readonly router = inject(Router);

  issuedKeys = signal<ProviderIssuedKey[]>([]);
  loading = signal(true);
  searchTerm = signal('');
  selectedService = signal('ALL');
  selectedStatus = signal('ALL');

  displayedColumns = ['issuer', 'workspace', 'service', 'apiKey', 'limits', 'status', 'actions'];

  serviceOptions = computed(() => {
    const map = new Map<string, string>();
    for (const k of this.issuedKeys()) {
      if (k.serviceId && k.serviceName) {
        map.set(k.serviceId, k.serviceName);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  });

  activeCount = computed(() => this.issuedKeys().filter((k) => k.status === 'ACTIVE').length);

  flaggedCount = computed(
    () => this.issuedKeys().filter((k) => k.status === 'SUSPENDED' || k.status === 'REVOKED').length
  );

  uniqueWorkspaceCount = computed(() => {
    const ids = new Set(this.issuedKeys().map((k) => k.organizationId || k.issuerEmail || k.apiKeyId));
    return ids.size;
  });

  filteredKeys = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const svc = this.selectedService();
    const st = this.selectedStatus();
    return this.issuedKeys().filter((k) => {
      if (svc !== 'ALL' && k.serviceId !== svc) return false;
      if (st !== 'ALL' && k.status !== st) return false;
      if (!term) return true;
      return [
        k.issuerName,
        k.issuerEmail,
        k.ownerContactEmail,
        k.organizationName,
        k.projectName,
        k.serviceName,
        k.keyName,
        k.keyPrefix,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.marketplaceService.getProviderIssuedKeys().subscribe({
      next: (rows) => {
        this.issuedKeys.set(rows);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }

  openInspect(key: ProviderIssuedKey): void {
    this.router.navigate(['/provider/issued-keys', key.apiKeyId]);
  }
}
