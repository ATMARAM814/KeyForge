import { Component, DestroyRef, inject, signal, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { interval, startWith, switchMap } from 'rxjs';
import { UsageService } from '../../core/services/usage.service';
import { UserModeService } from '../../core/services/user-mode.service';
import { SessionStateService } from '../../core/state/session-state.service';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { DashboardStats } from '../../core/models/usage.model';

const POLL_INTERVAL_MS = 15000;

@Component({
  selector: 'kf-dashboard',
  standalone: true,
  imports: [CommonModule, MatCardModule, MatIconModule, LoadingSpinnerComponent],
  template: `
    <div class="kf-page">
      <div class="kf-page-header">
        <h1>Usage</h1>
        <span class="kf-dashboard__live-indicator">Live updates</span>
      </div>

      @if (loading()) {
        <kf-loading-spinner label="Loading usage stats..."></kf-loading-spinner>
      } @else if (stats()) {
        <div class="kf-card-grid">
          <div class="kf-stat-card kf-stat-card--clickable" (click)="openDetail('calls')">
            <div class="kf-stat-card__header">
              <div class="kf-stat-card__label">API calls today</div>
              <span class="kf-stat-card__link">Details &rarr;</span>
            </div>
            <div class="kf-stat-card__value">{{ stats()!.totalApiCallsToday | number }}</div>
          </div>

          <div class="kf-stat-card kf-stat-card--clickable" (click)="openDetail('keys')">
            <div class="kf-stat-card__header">
              <div class="kf-stat-card__label">Active keys</div>
              <span class="kf-stat-card__link">Details &rarr;</span>
            </div>
            <div class="kf-stat-card__value">{{ stats()!.activeKeyCount }}</div>
          </div>

          <div class="kf-stat-card kf-stat-card--clickable" (click)="viewErrorAnalytics()">
            <div class="kf-stat-card__header">
              <div class="kf-stat-card__label">Error rate (today)</div>
              <span class="kf-stat-card__link">Details &rarr;</span>
            </div>
            <div class="kf-stat-card__value">{{ stats()!.errorRatePercent }}%</div>
          </div>

          <div class="kf-stat-card kf-stat-card--clickable" (click)="openDetail('projects')">
            <div class="kf-stat-card__header">
              <div class="kf-stat-card__label">{{ userModeService.isProvider() ? 'Listed Services' : 'Projects' }}</div>
              <span class="kf-stat-card__link">Details &rarr;</span>
            </div>
            <div class="kf-stat-card__value">{{ stats()!.totalProjects }}</div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .kf-dashboard__live-indicator {
      font-size: 12px;
      color: #71717a;
    }

    .kf-stat-card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .kf-stat-card--clickable {
      cursor: pointer;
    }

    .kf-stat-card--clickable:hover {
      border-color: #a1a1aa;
    }

    .kf-stat-card__header {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .kf-stat-card__link {
      font-size: 12px;
      color: #52525b;
    }

    .kf-stat-card__value {
      font-size: 26px;
      font-weight: 600;
      color: #18181b;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
    }

    .kf-stat-card__label {
      font-size: 12.5px;
      font-weight: 500;
      color: #71717a;
    }
  `],
})
export class DashboardComponent {
  private readonly usageService = inject(UsageService);
  readonly userModeService = inject(UserModeService);
  private readonly sessionState = inject(SessionStateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);

  stats = signal<DashboardStats | null>(null);
  loading = signal(true);

  viewErrorAnalytics(): void {
    this.router.navigate(['/error-analytics']);
  }

  openDetail(section: 'calls' | 'keys' | 'projects'): void {
    this.router.navigate(['/usage-details', section]);
  }

  constructor() {
    effect(() => {
      const orgId = this.sessionState.currentOrgId();
      if (!orgId) {
        this.loading.set(false);
        return;
      }
      this.loading.set(true);

      // Subscribe to backend SSE push stream for real-time usage metrics
      this.usageService
        .streamDashboardStats(orgId)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (data) => {
            this.stats.set(data);
            this.loading.set(false);
          },
          error: () => {
            // Fallback to one-shot fetch if SSE stream connection closes or errors
            this.usageService.getDashboardStats(orgId).subscribe({
              next: (data) => {
                this.stats.set(data);
                this.loading.set(false);
              },
              error: () => {
                this.loading.set(false);
              },
            });
          },
        });
    });
  }
}
