import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { OrganizationService } from '../../core/services/organization.service';
import { SessionStateService } from '../../core/state/session-state.service';
import { AuditLogEntry } from '../../core/models/audit-log.model';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';

@Component({
  selector: 'kf-audit-log',
  standalone: true,
  imports: [
    CommonModule,
    MatTableModule,
    MatPaginatorModule,
    MatChipsModule,
    MatIconModule,
    MatButtonModule,
    LoadingSpinnerComponent,
    EmptyStateComponent,
  ],
  template: `
    <div class="kf-page">
      <div class="kf-page-header">
        <div>
          <h1 class="kf-page-title">Audit Log</h1>
          <p class="kf-page-subtitle">{{ roleSubtitle() }}</p>
        </div>
        <button mat-stroked-button (click)="load()" class="kf-refresh-btn">
          <mat-icon>refresh</mat-icon>
          <span>Refresh</span>
        </button>
      </div>

      @if (loading()) {
        <kf-loading-spinner label="Loading audit logs..."></kf-loading-spinner>
      } @else if (logs().length === 0) {
        <kf-empty-state
          icon="history"
          title="No audit events found"
          message="Security and management events (key creation, revocation, rotation, subscriptions) will be automatically recorded here."
        ></kf-empty-state>
      } @else {
        <div class="kf-table-card mat-elevation-z1">
          <table mat-table [dataSource]="logs()" style="width: 100%;">
            <ng-container matColumnDef="createdAt">
              <th mat-header-cell *matHeaderCellDef style="width: 180px;">Timestamp</th>
              <td mat-cell *matCellDef="let log" class="kf-timestamp-cell">
                {{ log.createdAt | date: 'medium' }}
              </td>
            </ng-container>

            <ng-container matColumnDef="actorEmail">
              <th mat-header-cell *matHeaderCellDef>Actor / User</th>
              <td mat-cell *matCellDef="let log">
                <span class="kf-actor-pill">{{ log.actorEmail }}</span>
              </td>
            </ng-container>

            <ng-container matColumnDef="action">
              <th mat-header-cell *matHeaderCellDef>Action</th>
              <td mat-cell *matCellDef="let log">
                <span class="kf-action-badge" [class]="actionChipClass(log.action)">
                  {{ formatAction(log.action) }}
                </span>
              </td>
            </ng-container>

            <ng-container matColumnDef="details">
              <th mat-header-cell *matHeaderCellDef>Event Details</th>
              <td mat-cell *matCellDef="let log" class="kf-details-cell">
                {{ log.details || (log.targetType + ' ID: ' + log.targetId) }}
              </td>
            </ng-container>

            <ng-container matColumnDef="targetType">
              <th mat-header-cell *matHeaderCellDef>Target</th>
              <td mat-cell *matCellDef="let log">
                <code class="kf-target-code">{{ log.targetType }}</code>
              </td>
            </ng-container>

            <tr mat-header-row *matHeaderRowDef="displayedColumns"></tr>
            <tr mat-row *matRowDef="let row; columns: displayedColumns"></tr>
          </table>

          <mat-paginator
            [length]="totalElements()"
            [pageSize]="pageSize()"
            [pageIndex]="pageIndex()"
            [pageSizeOptions]="[10, 20, 50]"
            (page)="onPageChange($event)"
          ></mat-paginator>
        </div>
      }
    </div>
  `,
  styles: [`
    .kf-page {
      padding: 24px 32px;
      max-width: 1200px;
      margin: 0 auto;
    }

    .kf-page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 24px;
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

    .kf-table-card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      overflow: hidden;
    }

    .kf-timestamp-cell {
      font-size: 13px;
      color: #475569;
      white-space: nowrap;
    }

    .kf-actor-pill {
      font-size: 13px;
      color: #0f172a;
      font-weight: 500;
    }

    .kf-action-badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 4px;
      letter-spacing: 0.02em;
      border: 1px solid #e4e4e7;
    }

    .action-chip-created {
      background-color: #f0fdf4;
      color: #166534;
      border-color: #bbf7d0;
    }

    .action-chip-revoked {
      background-color: #fef2f2;
      color: #991b1b;
      border-color: #fecaca;
    }

    .action-chip-rotated {
      background-color: #f4f4f5;
      color: #18181b;
      border-color: #d4d4d8;
    }

    .action-chip-published {
      background-color: #f4f4f5;
      color: #18181b;
      border-color: #d4d4d8;
    }

    .action-chip-deprecated,
    .action-chip-suspended {
      background-color: #fffbeb;
      color: #92400e;
      border-color: #fde68a;
    }

    .action-chip-updated {
      background-color: #eff6ff;
      color: #1d4ed8;
      border-color: #bfdbfe;
    }

    .action-chip-deleted {
      background-color: #fef2f2;
      color: #991b1b;
      border-color: #fecaca;
    }

    .action-chip-approved {
      background-color: #f0fdf4;
      color: #166534;
      border-color: #bbf7d0;
    }

    .action-chip-registered {
      background-color: #fafafa;
      color: #3f3f46;
      border-color: #e4e4e7;
    }

    .action-chip-default {
      background-color: #fafafa;
      color: #52525b;
      border-color: #e4e4e7;
    }

    .kf-details-cell {
      font-size: 13px;
      color: #3f3f46;
    }

    .kf-target-code {
      font-size: 11.5px;
      background: #fafafa;
      border: 1px solid #e4e4e7;
      padding: 2px 6px;
      border-radius: 4px;
      color: #52525b;
    }
  `],
})
export class AuditLogComponent implements OnInit {
  private readonly orgService = inject(OrganizationService);
  private readonly sessionState = inject(SessionStateService);

  logs = signal<AuditLogEntry[]>([]);
  totalElements = signal(0);
  pageSize = signal(10);
  pageIndex = signal(0);
  loading = signal(true);

  displayedColumns = ['createdAt', 'actorEmail', 'action', 'details', 'targetType'];

  ngOnInit(): void {
    this.load();
  }

  roleSubtitle(): string {
    const role = this.sessionState.currentUser()?.role;
    if (role === 'ADMIN') {
      return 'Platform-wide user registration, service, and API key audit history.';
    }
    if (role === 'PROVIDER') {
      return 'Audit history for your services (created, edited, deprecated, published), issued keys, and rate-limit decisions.';
    }
    return 'Audit history for your API key subscriptions and quota events.';
  }

  load(): void {
    this.loading.set(true);
    const isAdmin = this.sessionState.currentUser()?.role === 'ADMIN';
    const orgId = isAdmin ? null : this.sessionState.currentOrgId();

    this.orgService.getAuditLogs(orgId, this.pageIndex(), this.pageSize()).subscribe({
      next: (page) => {
        this.logs.set(page.content);
        this.totalElements.set(page.totalElements);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }

  onPageChange(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
    this.load();
  }

  formatAction(action: string): string {
    return action.replace(/_/g, ' ');
  }

  actionChipClass(action: string): string {
    switch (action) {
      case 'API_KEY_CREATED':
      case 'API_KEY_REACTIVATED':
      case 'RATE_LIMIT_APPROVED':
        return 'action-chip-created';
      case 'API_KEY_REVOKED':
      case 'SERVICE_DELETED':
      case 'RATE_LIMIT_REJECTED':
        return 'action-chip-revoked';
      case 'KEY_AUTO_SUSPENDED':
      case 'KEY_THROTTLED':
      case 'RISK_ALERT_TRIGGERED':
      case 'SERVICE_DEPRECATED':
        return 'action-chip-deprecated';
      case 'SERVICE_UPDATED':
        return 'action-chip-updated';
      case 'API_KEY_ROTATED':
      case 'SERVICE_PUBLISHED':
      case 'SERVICE_DRAFT_SAVED':
      case 'SERVICE_MOVED_TO_DRAFT':
        return 'action-chip-published';
      case 'USER_REGISTERED':
        return 'action-chip-registered';
      default:
        return 'action-chip-default';
    }
  }
}
