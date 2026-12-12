import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { forkJoin } from 'rxjs';
import { UsageService } from '../../core/services/usage.service';
import { ProjectService } from '../../core/services/project.service';
import { MarketplaceService } from '../../core/services/marketplace.service';
import { UserModeService } from '../../core/services/user-mode.service';
import { SessionStateService } from '../../core/state/session-state.service';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { UsageCallsSummary, UsageLog } from '../../core/models/usage.model';
import { ApiKey } from '../../core/models/api-key.model';
import { Project } from '../../core/models/project.model';
import { ServiceListing } from '../../core/models/marketplace.model';

type DetailSection = 'calls' | 'keys' | 'projects';

@Component({
  selector: 'kf-usage-details',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatTableModule,
    MatPaginatorModule,
    LoadingSpinnerComponent,
  ],
  template: `
    <div class="kf-page">
      <div class="kf-page-header">
        <div class="kf-page-header__left">
          <button mat-icon-button routerLink="/dashboard" aria-label="Back to Usage">
            <mat-icon>arrow_back</mat-icon>
          </button>
          <div>
            <h1>{{ sectionTitle() }}</h1>
            <p class="kf-page-subtitle">{{ sectionSubtitle() }}</p>
          </div>
        </div>

        <button mat-stroked-button (click)="loadSection()">
          <mat-icon>refresh</mat-icon>
          <span>Refresh</span>
        </button>
      </div>

      @if (loading()) {
        <kf-loading-spinner label="Loading details..."></kf-loading-spinner>
      } @else if (section() === 'calls') {
        <div class="kf-card-grid">
          <div class="kf-stat-card">
            <div class="kf-stat-card__label">Recorded calls (today)</div>
            <div class="kf-stat-card__value">{{ summary()?.totalCalls ?? totalLogElements() }}</div>
          </div>
          <div class="kf-stat-card">
            <div class="kf-stat-card__label">Successful (2xx)</div>
            <div class="kf-stat-card__value">{{ summary()?.successfulCalls ?? successCallCount() }}</div>
          </div>
          <div class="kf-stat-card">
            <div class="kf-stat-card__label">Failed / Blocked (4xx/5xx)</div>
            <div class="kf-stat-card__value">{{ summary()?.failedCalls ?? errorCallCount() }}</div>
          </div>
          <div class="kf-stat-card">
            <div class="kf-stat-card__label">Average latency</div>
            <div class="kf-stat-card__value">{{ summary()?.avgLatencyMs ?? avgLatencyMs() }} ms</div>
          </div>
        </div>

        <div class="kf-table-card">
          @if (logs().length === 0) {
            <div class="kf-empty-table">No API calls recorded for today yet.</div>
          } @else {
            <table mat-table [dataSource]="logs()" class="kf-full-width">
              <ng-container matColumnDef="occurredAt">
                <th mat-header-cell *matHeaderCellDef>Time</th>
                <td mat-cell *matCellDef="let row">{{ row.occurredAt | date: 'medium' }}</td>
              </ng-container>

              <ng-container matColumnDef="apiKeyPrefix">
                <th mat-header-cell *matHeaderCellDef>Key Prefix</th>
                <td mat-cell *matCellDef="let row"><code>{{ row.apiKeyPrefix }}••••</code></td>
              </ng-container>

              <ng-container matColumnDef="endpoint">
                <th mat-header-cell *matHeaderCellDef>Endpoint</th>
                <td mat-cell *matCellDef="let row"><code>{{ row.httpMethod }} {{ row.endpoint }}</code></td>
              </ng-container>

              <ng-container matColumnDef="statusCode">
                <th mat-header-cell *matHeaderCellDef>Status</th>
                <td mat-cell *matCellDef="let row">
                  <span class="kf-badge" [class.kf-badge--ok]="row.statusCode < 400" [class.kf-badge--err]="row.statusCode >= 400">
                    {{ row.statusCode }}
                  </span>
                </td>
              </ng-container>

              <ng-container matColumnDef="responseTimeMs">
                <th mat-header-cell *matHeaderCellDef>Latency</th>
                <td mat-cell *matCellDef="let row">{{ row.responseTimeMs }} ms</td>
              </ng-container>

              <tr mat-header-row *matHeaderRowDef="callColumns"></tr>
              <tr mat-row *matRowDef="let row; columns: callColumns"></tr>
            </table>

            <mat-paginator
              [length]="totalLogElements()"
              [pageSize]="pageSize()"
              [pageIndex]="pageIndex()"
              [pageSizeOptions]="[25, 50, 100]"
              (page)="onCallsPageChange($event)"
            ></mat-paginator>
          }
        </div>
      } @else if (section() === 'keys') {
        <div class="kf-card-grid">
          <div class="kf-stat-card">
            <div class="kf-stat-card__label">Active keys</div>
            <div class="kf-stat-card__value">{{ activeKeyCount() }}</div>
          </div>
          <div class="kf-stat-card">
            <div class="kf-stat-card__label">Total keys</div>
            <div class="kf-stat-card__value">{{ keys().length }}</div>
          </div>
        </div>

        <div class="kf-table-card">
          @if (keys().length === 0) {
            <div class="kf-empty-table">
              {{ userModeService.isProvider() ? 'No developers have issued keys for your services yet.' : 'No API keys created in this workspace yet.' }}
            </div>
          } @else {
            <table mat-table [dataSource]="keys()" class="kf-full-width">
              <ng-container matColumnDef="name">
                <th mat-header-cell *matHeaderCellDef>Key Name</th>
                <td mat-cell *matCellDef="let row">
                  <div class="kf-cell-primary">{{ row.name }}</div>
                  <div class="kf-cell-sub">{{ row.serviceName || row.projectName }}</div>
                </td>
              </ng-container>

              <ng-container matColumnDef="keyPrefix">
                <th mat-header-cell *matHeaderCellDef>Prefix</th>
                <td mat-cell *matCellDef="let row"><code>{{ row.keyPrefix }}••••</code></td>
              </ng-container>

              <ng-container matColumnDef="rateLimit">
                <th mat-header-cell *matHeaderCellDef>Rate Limit</th>
                <td mat-cell *matCellDef="let row">{{ row.rateLimitPerMinute }} rpm</td>
              </ng-container>

              <ng-container matColumnDef="status">
                <th mat-header-cell *matHeaderCellDef>Status</th>
                <td mat-cell *matCellDef="let row">
                  <span class="kf-badge" [class.kf-badge--ok]="row.status === 'ACTIVE'" [class.kf-badge--err]="row.status !== 'ACTIVE'">
                    {{ row.status }}
                  </span>
                </td>
              </ng-container>

              <ng-container matColumnDef="lastUsedAt">
                <th mat-header-cell *matHeaderCellDef>Last Used</th>
                <td mat-cell *matCellDef="let row">{{ row.lastUsedAt ? (row.lastUsedAt | date: 'medium') : 'Never' }}</td>
              </ng-container>

              <tr mat-header-row *matHeaderRowDef="keyColumns"></tr>
              <tr mat-row *matRowDef="let row; columns: keyColumns"></tr>
            </table>
          }
        </div>
      } @else if (userModeService.isProvider()) {
        <div class="kf-card-grid">
          <div class="kf-stat-card">
            <div class="kf-stat-card__label">Listed Services</div>
            <div class="kf-stat-card__value">{{ providerServices().length }}</div>
          </div>
        </div>

        <div class="kf-table-card">
          @if (providerServices().length === 0) {
            <div class="kf-empty-table">No services listed by your company yet.</div>
          } @else {
            <table mat-table [dataSource]="providerServices()" class="kf-full-width">
              <ng-container matColumnDef="name">
                <th mat-header-cell *matHeaderCellDef>Service Name</th>
                <td mat-cell *matCellDef="let row">
                  <a class="kf-link" (click)="openProviderServices()">{{ row.name }}</a>
                </td>
              </ng-container>

              <ng-container matColumnDef="category">
                <th mat-header-cell *matHeaderCellDef>Category</th>
                <td mat-cell *matCellDef="let row"><span class="kf-badge">{{ row.category }}</span></td>
              </ng-container>

              <ng-container matColumnDef="status">
                <th mat-header-cell *matHeaderCellDef>Status</th>
                <td mat-cell *matCellDef="let row">
                  <span class="kf-badge" [class.kf-badge--ok]="row.status === 'PUBLISHED'">{{ row.status || 'PUBLISHED' }}</span>
                </td>
              </ng-container>

              <ng-container matColumnDef="rateLimit">
                <th mat-header-cell *matHeaderCellDef>Default Limit</th>
                <td mat-cell *matCellDef="let row">{{ row.defaultRateLimit || row.rateLimitPerMinute }} rpm</td>
              </ng-container>

              <ng-container matColumnDef="createdAt">
                <th mat-header-cell *matHeaderCellDef>Created</th>
                <td mat-cell *matCellDef="let row">{{ row.createdAt | date: 'mediumDate' }}</td>
              </ng-container>

              <tr mat-header-row *matHeaderRowDef="serviceColumns"></tr>
              <tr mat-row *matRowDef="let row; columns: serviceColumns" (click)="openProviderServices()" class="kf-clickable-row"></tr>
            </table>
          }
        </div>
      } @else {
        <div class="kf-card-grid">
          <div class="kf-stat-card">
            <div class="kf-stat-card__label">Total projects</div>
            <div class="kf-stat-card__value">{{ projects().length }}</div>
          </div>
        </div>

        <div class="kf-table-card">
          @if (projects().length === 0) {
            <div class="kf-empty-table">No custom projects created in this workspace yet.</div>
          } @else {
            <table mat-table [dataSource]="projects()" class="kf-full-width">
              <ng-container matColumnDef="name">
                <th mat-header-cell *matHeaderCellDef>Project Name</th>
                <td mat-cell *matCellDef="let row">
                  <a class="kf-link" (click)="openProject(row.id)">{{ row.name }}</a>
                </td>
              </ng-container>

              <ng-container matColumnDef="environment">
                <th mat-header-cell *matHeaderCellDef>Environment</th>
                <td mat-cell *matCellDef="let row">
                  <span class="kf-badge">{{ row.environment }}</span>
                </td>
              </ng-container>

              <ng-container matColumnDef="activeKeyCount">
                <th mat-header-cell *matHeaderCellDef>Active Keys</th>
                <td mat-cell *matCellDef="let row">{{ row.activeKeyCount }}</td>
              </ng-container>

              <ng-container matColumnDef="createdAt">
                <th mat-header-cell *matHeaderCellDef>Created</th>
                <td mat-cell *matCellDef="let row">{{ row.createdAt | date: 'mediumDate' }}</td>
              </ng-container>

              <tr mat-header-row *matHeaderRowDef="projectColumns"></tr>
              <tr mat-row *matRowDef="let row; columns: projectColumns" (click)="openProject(row.id)" class="kf-clickable-row"></tr>
            </table>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    .kf-page-header__left {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .kf-page-subtitle {
      margin: 4px 0 0 0;
      font-size: 13px;
      color: #71717a;
    }

    .kf-stat-card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 16px 20px;
    }

    .kf-stat-card__label {
      font-size: 12.5px;
      font-weight: 500;
      color: #71717a;
      margin-bottom: 6px;
    }

    .kf-stat-card__value {
      font-size: 24px;
      font-weight: 600;
      color: #18181b;
      font-variant-numeric: tabular-nums;
    }

    .kf-table-card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      overflow: hidden;
    }

    .kf-cell-primary {
      font-weight: 500;
      color: #18181b;
    }

    .kf-cell-sub {
      font-size: 12px;
      color: #71717a;
    }

    .kf-badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 4px;
      background: #f4f4f5;
      color: #3f3f46;
      border: 1px solid #e4e4e7;
    }

    .kf-badge--ok {
      background: #f0fdf4;
      color: #166534;
      border-color: #bbf7d0;
    }

    .kf-badge--err {
      background: #fef2f2;
      color: #991b1b;
      border-color: #fecaca;
    }

    .kf-empty-table {
      padding: 32px;
      text-align: center;
      color: #71717a;
      font-size: 13.5px;
    }

    .kf-link {
      color: #18181b;
      font-weight: 600;
      text-decoration: underline;
      cursor: pointer;
    }

    .kf-clickable-row {
      cursor: pointer;
    }

    .kf-clickable-row:hover {
      background: #fafafa;
    }
  `],
})
export class UsageDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly usageService = inject(UsageService);
  private readonly projectService = inject(ProjectService);
  private readonly marketplaceService = inject(MarketplaceService);
  readonly userModeService = inject(UserModeService);
  private readonly sessionState = inject(SessionStateService);

  section = signal<DetailSection>('calls');
  loading = signal(true);
  logs = signal<UsageLog[]>([]);
  summary = signal<UsageCallsSummary | null>(null);
  totalLogElements = signal(0);
  pageIndex = signal(0);
  pageSize = signal(50);

  keys = signal<ApiKey[]>([]);
  projects = signal<Project[]>([]);
  providerServices = signal<ServiceListing[]>([]);

  callColumns = ['occurredAt', 'apiKeyPrefix', 'endpoint', 'statusCode', 'responseTimeMs'];
  keyColumns = ['name', 'keyPrefix', 'rateLimit', 'status', 'lastUsedAt'];
  projectColumns = ['name', 'environment', 'activeKeyCount', 'createdAt'];
  serviceColumns = ['name', 'category', 'status', 'rateLimit', 'createdAt'];

  sectionTitle = computed(() => {
    switch (this.section()) {
      case 'calls': return 'API Calls Breakdown';
      case 'keys': return this.userModeService.isProvider() ? 'Issued Service API Keys' : 'Workspace API Keys';
      case 'projects': return this.userModeService.isProvider() ? 'Listed Services' : 'Workspace Projects';
    }
  });

  sectionSubtitle = computed(() => {
    switch (this.section()) {
      case 'calls': return "Today's gateway requests, HTTP status codes, and response latency.";
      case 'keys': return this.userModeService.isProvider()
        ? 'API keys issued by developers against your listed services.'
        : 'All provisioned API keys, quotas, and last activity timestamps.';
      case 'projects': return this.userModeService.isProvider()
        ? 'Services published or drafted by your provider account.'
        : 'Projects and environments configured in this workspace.';
    }
  });

  successCallCount = computed(() => this.logs().filter((l) => l.statusCode < 400).length);
  errorCallCount = computed(() => this.logs().filter((l) => l.statusCode >= 400).length);
  avgLatencyMs = computed(() => {
    const items = this.logs();
    if (!items.length) return 0;
    const sum = items.reduce((acc, item) => acc + (item.responseTimeMs || 0), 0);
    return Math.round(sum / items.length);
  });
  activeKeyCount = computed(() => this.keys().filter((k) => k.status === 'ACTIVE').length);

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const s = params.get('section');
      if (s === 'keys' || s === 'projects' || s === 'calls') {
        this.section.set(s);
      } else {
        this.section.set('calls');
      }
      this.pageIndex.set(0);
      this.loadSection();
    });
  }

  onCallsPageChange(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
    this.loadSection();
  }

  loadSection(): void {
    const orgId = this.sessionState.currentOrgId();
    if (!orgId) {
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    const current = this.section();

    if (current === 'calls') {
      forkJoin({
        summary: this.usageService.getUsageSummary(orgId, true),
        page: this.usageService.listOrganizationUsageLogs(orgId, this.pageIndex(), this.pageSize(), true),
      }).subscribe({
        next: ({ summary, page }) => {
          this.summary.set(summary);
          this.logs.set(page.content);
          this.totalLogElements.set(page.totalElements);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
    } else if (current === 'keys') {
      this.usageService.listOrganizationKeys(orgId).subscribe({
        next: (items) => {
          this.keys.set(items);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
    } else if (this.userModeService.isProvider()) {
      this.marketplaceService.getMyServices().subscribe({
        next: (items) => {
          this.providerServices.set(items);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
    } else {
      this.projectService.list(orgId).subscribe({
        next: (items) => {
          this.projects.set(items.filter((p) => !p.name.startsWith('Marketplace Subscriptions')));
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
    }
  }

  openProject(projectId: string): void {
    this.router.navigate(['/projects', projectId, 'keys']);
  }

  openProviderServices(): void {
    this.router.navigate(['/provider/services']);
  }
}
