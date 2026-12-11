import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ApiKeyService } from '../../core/services/api-key.service';
import { ApiKey } from '../../core/models/api-key.model';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { MaskKeyPipe } from '../../shared/pipes/mask-key.pipe';

@Component({
  selector: 'kf-subscribed-keys',
  standalone: true,
  imports: [
    CommonModule,
    MatTableModule,
    MatButtonModule,
    MatIconModule,
    MatChipsModule,
    MatTooltipModule,
    LoadingSpinnerComponent,
    MaskKeyPipe,
  ],
  template: `
    <div class="kf-page">
      <div class="kf-page-header">
        <div>
          <h1 class="kf-page-title">API Keys</h1>
          <p class="kf-page-subtitle">Manage your subscribed service keys and rate limits.</p>
        </div>
        <button mat-flat-button class="kf-header-btn" (click)="goToMarketplace()">
          <mat-icon>add</mat-icon>
          <span>New Key</span>
        </button>
      </div>

      @if (loading()) {
        <kf-loading-spinner label="Loading keys..."></kf-loading-spinner>
      } @else if (keys().length === 0) {
        <div class="kf-empty-container">
          <div class="kf-empty-card">
            <h2>No API keys yet</h2>
            <p>Subscribe to a service in the Marketplace to generate an API key.</p>
            <button mat-flat-button class="kf-cta-btn" (click)="goToMarketplace()">
              Browse Marketplace
            </button>
          </div>
        </div>
      } @else {
        <div class="kf-table-card">
          <table mat-table [dataSource]="keys()" class="kf-full-width">
            <ng-container matColumnDef="service">
              <th mat-header-cell *matHeaderCellDef>Service</th>
              <td mat-cell *matCellDef="let key">
                <div class="kf-service-name">{{ getCleanServiceName(key) }}</div>
                <div class="kf-provider-sub">{{ key.providerName || 'Provider' }}</div>
              </td>
            </ng-container>

            <ng-container matColumnDef="keyPrefix">
              <th mat-header-cell *matHeaderCellDef>Key</th>
              <td mat-cell *matCellDef="let key">
                <code class="kf-key-code" matTooltip="Secret key is hashed and hidden after generation">{{ key.keyPrefix | maskKey }}</code>
              </td>
            </ng-container>

            <ng-container matColumnDef="rateLimit">
              <th mat-header-cell *matHeaderCellDef>Rate Limit</th>
              <td mat-cell *matCellDef="let key">
                <span class="kf-rate-text">{{ key.rateLimitPerMinute }} rpm</span>
              </td>
            </ng-container>

            <ng-container matColumnDef="createdAt">
              <th mat-header-cell *matHeaderCellDef>Created</th>
              <td mat-cell *matCellDef="let key">
                <span class="kf-date-text">{{ key.createdAt | date: 'mediumDate' }}</span>
              </td>
            </ng-container>

            <ng-container matColumnDef="status">
              <th mat-header-cell *matHeaderCellDef>Status</th>
              <td mat-cell *matCellDef="let key">
                @if (key.status === 'ACTIVE') {
                  <span class="kf-status-badge kf-status-badge--active">Active</span>
                } @else {
                  <span class="kf-status-badge kf-status-badge--revoked">{{ key.status }}</span>
                }
              </td>
            </ng-container>

            <ng-container matColumnDef="actions">
              <th mat-header-cell *matHeaderCellDef style="text-align: right;">Actions</th>
              <td mat-cell *matCellDef="let key" style="text-align: right;">
                <div class="kf-actions-group">
                  <button mat-stroked-button class="kf-btn-playground" (click)="openInPlayground(key)">
                    Test
                  </button>

                  @if (key.status === 'ACTIVE') {
                    <button mat-button color="warn" class="kf-btn-revoke" (click)="revokeKey(key)">
                      Revoke
                    </button>
                  } @else if (key.status === 'SUSPENDED') {
                    <button mat-stroked-button class="kf-btn-playground" (click)="reactivateKey(key)">
                      Reactivate
                    </button>
                  }
                </div>
              </td>
            </ng-container>

            <tr mat-header-row *matHeaderRowDef="displayedColumns"></tr>
            <tr mat-row *matRowDef="let row; columns: displayedColumns"></tr>
          </table>
        </div>
      }
    </div>
  `,
  styles: [`
    .kf-page {
      padding: 28px 32px;
      max-width: 1200px;
      margin: 0 auto;
    }

    .kf-page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      margin-bottom: 20px;
    }

    .kf-page-title {
      font-size: 22px;
      font-weight: 600;
      color: #18181b;
      margin: 0 0 4px 0;
      letter-spacing: -0.02em;
    }

    .kf-page-subtitle {
      font-size: 13.5px;
      color: #71717a;
      margin: 0;
    }

    .kf-header-btn {
      height: 36px;
      border-radius: 6px !important;
      font-weight: 500 !important;
      background: #18181b !important;
      color: #ffffff !important;
    }

    .kf-table-card {
      background: #ffffff;
      border-radius: 8px;
      overflow: hidden;
      border: 1px solid #e4e4e7;
    }

    .kf-full-width {
      width: 100%;
    }

    .kf-service-name {
      font-weight: 500;
      font-size: 13.5px;
      color: #18181b;
    }

    .kf-provider-sub {
      font-size: 12px;
      color: #71717a;
      margin-top: 2px;
    }

    .kf-key-code {
      background: #fafafa;
      color: #18181b;
      padding: 3px 7px;
      border-radius: 4px;
      font-size: 12.5px;
      border: 1px solid #e4e4e7;
    }

    .kf-rate-text {
      font-size: 13px;
      color: #3f3f46;
      font-variant-numeric: tabular-nums;
    }

    .kf-date-text {
      font-size: 13px;
      color: #71717a;
    }

    .kf-status-badge {
      display: inline-block;
      font-size: 11.5px;
      font-weight: 500;
      padding: 2px 8px;
      border-radius: 4px;
    }

    .kf-status-badge--active {
      background: #f0fdf4;
      color: #166534;
      border: 1px solid #bbf7d0;
    }

    .kf-status-badge--revoked {
      background: #fef2f2;
      color: #991b1b;
      border: 1px solid #fecaca;
    }

    .kf-actions-group {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .kf-btn-playground {
      height: 30px;
      line-height: 30px;
      border-radius: 6px !important;
      border-color: #e4e4e7 !important;
      font-size: 12.5px !important;
      font-weight: 500 !important;
    }

    .kf-btn-revoke {
      font-size: 12.5px !important;
      font-weight: 500 !important;
    }

    .kf-empty-container {
      display: flex;
      justify-content: center;
      padding: 32px 0;
    }

    .kf-empty-card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 36px 28px;
      text-align: center;
      max-width: 440px;
    }

    .kf-empty-card h2 {
      font-size: 16px;
      font-weight: 600;
      color: #18181b;
      margin: 0 0 8px 0;
    }

    .kf-empty-card p {
      font-size: 13.5px;
      color: #71717a;
      line-height: 1.5;
      margin: 0 0 20px 0;
    }

    .kf-cta-btn {
      height: 36px;
      border-radius: 6px !important;
      background: #18181b !important;
      color: #ffffff !important;
      font-weight: 500 !important;
      padding: 0 18px;
    }
  `],
})
export class SubscribedKeysComponent implements OnInit {
  private readonly apiKeyService = inject(ApiKeyService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);

  keys = signal<ApiKey[]>([]);
  loading = signal(true);

  displayedColumns = ['service', 'keyPrefix', 'rateLimit', 'createdAt', 'status', 'actions'];

  ngOnInit(): void {
    this.loadKeys();
  }

  loadKeys(): void {
    this.loading.set(true);
    this.apiKeyService.getMySubscribedKeys().subscribe({
      next: (data) => {
        this.keys.set(data);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.snackBar.open('Unable to load subscribed keys', 'Dismiss', { duration: 3000 });
      },
    });
  }

  getCleanServiceName(key: ApiKey): string {
    if (key.serviceName) {
      return key.serviceName;
    }
    if (key.name && key.name.startsWith('Sub: ')) {
      return key.name.substring(5);
    }
    return key.name || 'AI Gateway Service';
  }

  copyPrefix(prefix: string): void {
    navigator.clipboard.writeText(prefix);
    this.snackBar.open(`Copied ${prefix} to clipboard`, undefined, { duration: 2500 });
  }

  goToMarketplace(): void {
    this.router.navigate(['/marketplace']);
  }

  openInPlayground(key: ApiKey): void {
    const queryParams: any = {};
    if (key.serviceId) {
      queryParams.serviceId = key.serviceId;
    }
    this.router.navigate(['/playground'], { queryParams });
  }

  revokeKey(key: ApiKey): void {
    if (!confirm(`Are you sure you want to revoke the key for "${this.getCleanServiceName(key)}"? This cannot be undone.`)) {
      return;
    }

    this.apiKeyService.revoke(key.id).subscribe({
      next: () => {
        this.snackBar.open('API key revoked successfully', undefined, { duration: 3000 });
        this.loadKeys();
      },
      error: () => {
        this.snackBar.open('Unable to revoke key', 'Dismiss', { duration: 3000 });
      },
    });
  }

  reactivateKey(key: ApiKey): void {
    this.apiKeyService.reactivate(key.id).subscribe({
      next: () => {
        this.snackBar.open('API key reactivated successfully', undefined, { duration: 3000 });
        this.loadKeys();
      },
      error: (err) => {
        this.snackBar.open(err.error?.message || 'Unable to reactivate key', 'Dismiss', { duration: 3500 });
      },
    });
  }
}
