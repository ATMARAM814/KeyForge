import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatInputModule } from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MarketplaceService } from '../../core/services/marketplace.service';
import { ServiceCategory, ServiceListing } from '../../core/models/marketplace.model';
import { SessionStateService } from '../../core/state/session-state.service';
import { UserModeService } from '../../core/services/user-mode.service';
import { formatServicePricingLabel } from '../../shared/utils/format.utils';


@Component({
  selector: 'kf-marketplace',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatChipsModule,
    MatInputModule,
    MatFormFieldModule,
    MatProgressSpinnerModule,
    MatSnackBarModule,
    MatDialogModule,
    MatTooltipModule,
  ],
  template: `
    <div class="kf-market-page">
      <div class="kf-market-container">
        @if (userModeService.isProvider()) {
          <div class="kf-provider-role-notice">
            <span>Viewing marketplace as <strong>{{ sessionState.currentUser()?.fullName }}</strong>.</span>
            <a (click)="goToProviderConsole()">Manage your services &rarr;</a>
          </div>
        }

        <div class="kf-market-header">
          <div>
            <h1 class="kf-market-title">Marketplace</h1>
            <p class="kf-market-subtitle">Browse available models and services and issue scoped API keys.</p>
          </div>
        </div>

        <div class="kf-toolbar">
          <div class="kf-toolbar-search">
            <mat-icon class="kf-search-icon">search</mat-icon>
            <input
              type="text"
              [(ngModel)]="searchQuery"
              (ngModelChange)="onSearchChange()"
              placeholder="Search models, providers, or categories..."
              class="kf-search-input"
            />
            @if (searchQuery) {
              <button mat-icon-button (click)="clearSearch()" class="kf-search-clear" aria-label="Clear search">
                <mat-icon>close</mat-icon>
              </button>
            }
          </div>

          <button
            type="button"
            class="kf-filters-btn"
            [class.kf-filters-btn--active]="filtersOpen() || activeFilterCount() > 0"
            (click)="toggleFiltersPanel()"
          >
            <mat-icon>tune</mat-icon>
            <span>Filters</span>
            @if (activeFilterCount() > 0) {
              <span class="kf-filter-count">{{ activeFilterCount() }}</span>
            }
            <mat-icon class="kf-chevron">{{ filtersOpen() ? 'expand_less' : 'expand_more' }}</mat-icon>
          </button>
        </div>

        @if (filtersOpen()) {
          <div class="kf-filters-panel">
            <div class="kf-filter-groups">
              <div class="kf-filter-group">
                <div class="kf-filter-group-title">Category</div>
                <div class="kf-filter-options">
                  @for (cat of categoryOptions; track cat.value) {
                    <label class="kf-filter-check">
                      <input
                        type="checkbox"
                        [checked]="selectedCategories().includes(cat.value)"
                        (change)="toggleCategoryFilter(cat.value)"
                      />
                      <span>{{ cat.label }}</span>
                    </label>
                  }
                </div>
              </div>

              <div class="kf-filter-group">
                <div class="kf-filter-group-title">Pricing Tier</div>
                <div class="kf-filter-options">
                  @for (tier of pricingOptions; track tier) {
                    <label class="kf-filter-check">
                      <input
                        type="checkbox"
                        [checked]="selectedPricingTiers().includes(tier)"
                        (change)="togglePricingFilter(tier)"
                      />
                      <span>{{ tier }}</span>
                    </label>
                  }
                </div>
              </div>

              <div class="kf-filter-group">
                <div class="kf-filter-group-title">Minimum Rate Limit</div>
                <div class="kf-filter-options">
                  @for (opt of rateLimitOptions; track opt.value) {
                    <label class="kf-filter-check">
                      <input
                        type="radio"
                        name="rateLimitFilter"
                        [checked]="minRateLimit() === opt.value"
                        (change)="setMinRateLimit(opt.value)"
                      />
                      <span>{{ opt.label }}</span>
                    </label>
                  }
                </div>
              </div>
            </div>

            <div class="kf-filters-footer">
              <button type="button" class="kf-reset-link" (click)="clearAllFilters()">Reset all filters</button>
              <button type="button" class="kf-apply-close-btn" (click)="filtersOpen.set(false)">Done</button>
            </div>
          </div>
        }

        <div class="kf-catalog-meta">
          <span>{{ filteredServices().length }} service{{ filteredServices().length === 1 ? '' : 's' }}</span>
          @if (activeFilterCount() > 0 || searchQuery) {
            <button type="button" class="kf-reset-link" (click)="clearAllFilters()">Clear all filters</button>
          }
        </div>

        @if (loading()) {
          <div class="kf-market-loading">
            <mat-spinner diameter="32"></mat-spinner>
          </div>
        } @else if (filteredServices().length === 0) {
          <div class="kf-empty-state">
            <div>
              <p class="kf-empty-title">No services found</p>
              <p class="kf-empty-desc">No published APIs match your current search or filters.</p>
            </div>
            <div class="kf-empty-actions">
              <button mat-stroked-button (click)="clearAllFilters()">Reset filters</button>
              <button mat-flat-button color="primary" (click)="loadServices()">Refresh</button>
            </div>
          </div>
        } @else {
          <div class="kf-services-grid">
            @for (item of filteredServices(); track item.id) {
              <div class="kf-service-card">
                <div class="kf-card-top">
                  <span class="kf-cat-label">{{ formatCategory(item.category) }}</span>
                  <span class="kf-tier-label">{{ formatPricingLabel(item) }}</span>
                </div>

                <h3 class="kf-card-title">{{ item.name }}</h3>
                <div class="kf-card-provider">by {{ item.providerName }}</div>

                <p class="kf-card-desc">{{ item.description }}</p>

                <div class="kf-card-meta-row">
                  <code class="kf-endpoint-code" [title]="item.endpointUrl">{{ item.endpointUrl }}</code>
                  <span class="kf-rate-text">{{ item.rateLimitPerMinute }} rpm</span>
                </div>

                <div class="kf-card-actions">
                  @if (isMyService(item)) {
                    <button mat-flat-button class="kf-action-sub" (click)="goToProviderConsole()">
                      Manage Service
                    </button>
                  } @else {
                    <button mat-flat-button class="kf-action-sub" (click)="subscribe(item)">
                      Get API Key
                    </button>
                  }

                  <button mat-stroked-button class="kf-action-test" (click)="testInPlayground(item)">
                    Test in Console
                  </button>
                </div>
              </div>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    .kf-market-page {
      background: #fafafa;
      min-height: calc(100vh - 56px);
      padding: 28px 32px 56px 32px;
      color: #18181b;
    }

    .kf-market-container {
      max-width: 1200px;
      margin: 0 auto;
    }

    .kf-provider-role-notice {
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 6px;
      padding: 10px 14px;
      margin-bottom: 20px;
      font-size: 13px;
      color: #3f3f46;
    }

    .kf-provider-role-notice a {
      color: #18181b;
      font-weight: 600;
      cursor: pointer;
      text-decoration: underline;
    }

    .kf-market-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      margin-bottom: 20px;
      gap: 16px;
      flex-wrap: wrap;
    }

    .kf-market-title {
      font-size: 22px;
      font-weight: 600;
      color: #18181b;
      letter-spacing: -0.02em;
      margin: 0 0 4px 0;
    }

    .kf-market-subtitle {
      font-size: 13.5px;
      color: #71717a;
      margin: 0;
    }

    .kf-toolbar {
      display: flex;
      flex-direction: row;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 16px;
    }

    .kf-toolbar-search {
      position: relative;
      flex: 1;
      min-width: 240px;
      max-width: 440px;
    }

    .kf-search-icon {
      position: absolute;
      left: 11px;
      top: 50%;
      transform: translateY(-50%);
      color: #a1a1aa;
      font-size: 18px;
      width: 18px;
      height: 18px;
    }

    .kf-search-input {
      width: 100%;
      height: 38px;
      padding: 0 36px 0 36px;
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 6px;
      font-size: 13.5px;
      color: #18181b;
      outline: none;
    }

    .kf-search-input:focus {
      border-color: #18181b;
    }

    .kf-search-clear {
      position: absolute;
      right: 2px;
      top: 50%;
      transform: translateY(-50%);
      color: #71717a;
    }

    .kf-filters-btn {
      height: 38px;
      padding: 0 12px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 6px;
      font-size: 13.5px;
      font-weight: 500;
      color: #18181b;
      cursor: pointer;
    }

    .kf-filters-btn:hover {
      background: #f4f4f5;
    }

    .kf-filters-btn--active {
      border-color: #18181b;
      background: #fafafa;
    }

    .kf-filters-btn mat-icon {
      font-size: 17px;
      width: 17px;
      height: 17px;
      color: #52525b;
    }

    .kf-filters-btn .kf-chevron {
      margin-left: 2px;
      color: #71717a;
    }

    .kf-filter-count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      border-radius: 999px;
      background: #18181b;
      color: #ffffff;
      font-size: 11px;
      font-weight: 600;
    }

    .kf-filters-panel {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 16px 18px;
      margin-bottom: 16px;
    }

    .kf-filter-groups {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 20px;
    }

    .kf-filter-group-title {
      font-size: 11.5px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #71717a;
      margin-bottom: 10px;
    }

    .kf-filter-options {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .kf-filter-check {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: #27272a;
      cursor: pointer;
      user-select: none;
    }

    .kf-filter-check input {
      accent-color: #18181b;
      cursor: pointer;
    }

    .kf-filters-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 14px;
      padding-top: 12px;
      border-top: 1px solid #f4f4f5;
    }

    .kf-apply-close-btn {
      height: 30px;
      padding: 0 14px;
      border-radius: 6px;
      border: 1px solid #18181b;
      background: #18181b;
      color: #ffffff;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
    }

    .kf-catalog-meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 14px;
      font-size: 12.5px;
      color: #71717a;
    }

    .kf-reset-link {
      background: none;
      border: none;
      padding: 0;
      font-size: 12.5px;
      color: #18181b;
      text-decoration: underline;
      cursor: pointer;
    }

    .kf-market-loading {
      display: flex;
      justify-content: center;
      padding: 48px 0;
    }

    .kf-empty-state {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 20px 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
      margin-top: 8px;
    }

    .kf-empty-title {
      font-size: 14.5px;
      font-weight: 600;
      color: #18181b;
      margin: 0 0 3px 0;
    }

    .kf-empty-desc {
      font-size: 13px;
      color: #71717a;
      margin: 0;
    }

    .kf-empty-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .kf-services-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
      gap: 16px;
    }

    .kf-service-card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
    }

    .kf-service-card:hover {
      border-color: #d4d4d8;
    }

    .kf-card-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 10px;
      font-size: 11.5px;
    }

    .kf-cat-label {
      font-weight: 600;
      color: #52525b;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .kf-tier-label {
      color: #71717a;
      font-weight: 500;
    }

    .kf-card-title {
      font-size: 16px;
      font-weight: 600;
      color: #18181b;
      margin: 0 0 3px 0;
      line-height: 1.3;
    }

    .kf-card-provider {
      font-size: 12.5px;
      color: #71717a;
      margin-bottom: 10px;
    }

    .kf-card-desc {
      font-size: 13px;
      color: #52525b;
      line-height: 1.5;
      margin: 0 0 14px 0;
      flex-grow: 1;
    }

    .kf-card-meta-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 10px;
      background: #fafafa;
      border: 1px solid #f4f4f5;
      border-radius: 6px;
      margin-bottom: 14px;
    }

    .kf-endpoint-code {
      font-size: 12px;
      color: #27272a;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .kf-rate-text {
      font-size: 12px;
      color: #71717a;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }

    .kf-card-actions {
      display: flex;
      gap: 8px;
    }

    .kf-action-sub {
      flex: 1;
      height: 36px;
      background: #18181b !important;
      color: #ffffff !important;
      border-radius: 6px !important;
      font-weight: 500 !important;
      font-size: 13px !important;
    }

    .kf-action-test {
      height: 36px;
      border-radius: 6px !important;
      border-color: #e4e4e7 !important;
      color: #27272a !important;
      font-weight: 500 !important;
      font-size: 13px !important;
    }

    .kf-action-test:hover {
      background: #f4f4f5;
    }
  `],
})
export class MarketplaceComponent implements OnInit {
  private readonly marketplaceService = inject(MarketplaceService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  protected readonly sessionState = inject(SessionStateService);
  protected readonly userModeService = inject(UserModeService);

  isMyService(item: ServiceListing): boolean {
    const user = this.sessionState.currentUser();
    if (!user || user.role !== 'PROVIDER') return false;
    return item.providerUserId === user.userId;
  }

  goToProviderConsole(): void {
    this.router.navigate(['/provider/services']);
  }

  services = signal<ServiceListing[]>([]);
  loading = signal(true);
  subscribingId = signal<string | null>(null);

  searchQuery = '';
  searchTerm = signal('');
  filtersOpen = signal(false);
  selectedCategories = signal<ServiceCategory[]>([]);
  selectedPricingTiers = signal<string[]>([]);
  minRateLimit = signal<number>(0);

  categoryOptions: { label: string; value: ServiceCategory }[] = [
    { label: 'Frontier AI & LLMs', value: 'AI_LLM' as ServiceCategory },
    { label: 'Speech & Voice', value: 'SPEECH' as ServiceCategory },
    { label: 'Computer Vision', value: 'COMPUTER_VISION' as ServiceCategory },
    { label: 'Financial & NLP', value: 'NLP' as ServiceCategory },
    { label: 'REST APIs & Webhooks', value: 'REST_API' as ServiceCategory },
    { label: 'Utilities', value: 'UTILITY' as ServiceCategory },
  ];

  pricingOptions: string[] = ['Free / Community', 'Pro / Usage-Based', 'Enterprise'];

  rateLimitOptions: { label: string; value: number }[] = [
    { label: 'Any rate limit', value: 0 },
    { label: '60+ req/min', value: 60 },
    { label: '120+ req/min', value: 120 },
    { label: '150+ req/min', value: 150 },
  ];

  activeFilterCount = computed(() =>
    this.selectedCategories().length +
    this.selectedPricingTiers().length +
    (this.minRateLimit() > 0 ? 1 : 0)
  );

  filteredServices = computed(() => {
    const query = this.searchTerm().trim().toLowerCase();
    const cats = this.selectedCategories();
    const tiers = this.selectedPricingTiers();
    const minRate = this.minRateLimit();

    return this.services().filter((item) => {
      if (cats.length > 0 && !cats.includes(item.category)) {
        return false;
      }
      if (tiers.length > 0 && !tiers.includes((item.pricingTier || 'Free / Community').trim())) {
        return false;
      }
      if (minRate > 0 && (item.rateLimitPerMinute || 0) < minRate) {
        return false;
      }
      if (query) {
        const hay = `${item.name} ${item.description} ${item.providerName} ${item.category}`.toLowerCase();
        if (!hay.includes(query)) {
          return false;
        }
      }
      return true;
    });
  });

  ngOnInit(): void {
    this.loadServices();
  }

  loadServices(): void {
    this.loading.set(true);
    this.marketplaceService
      .listServices()
      .subscribe({
        next: (data) => {
          this.services.set(data);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.snackBar.open('Failed to load marketplace services', 'Dismiss', { duration: 3000 });
        },
      });
  }

  toggleFiltersPanel(): void {
    this.filtersOpen.update((v) => !v);
  }

  toggleCategoryFilter(cat: ServiceCategory): void {
    const current = this.selectedCategories();
    this.selectedCategories.set(
      current.includes(cat) ? current.filter((c) => c !== cat) : [...current, cat]
    );
  }

  togglePricingFilter(tier: string): void {
    const current = this.selectedPricingTiers();
    this.selectedPricingTiers.set(
      current.includes(tier) ? current.filter((t) => t !== tier) : [...current, tier]
    );
  }

  setMinRateLimit(rate: number): void {
    this.minRateLimit.set(rate);
  }

  onSearchChange(): void {
    this.searchTerm.set(this.searchQuery);
  }

  clearSearch(): void {
    this.searchQuery = '';
    this.searchTerm.set('');
  }

  clearAllFilters(): void {
    this.searchQuery = '';
    this.searchTerm.set('');
    this.selectedCategories.set([]);
    this.selectedPricingTiers.set([]);
    this.minRateLimit.set(0);
  }

  subscribe(service: ServiceListing): void {
    this.router.navigate(['/marketplace/subscribe', service.id]);
  }

  testInPlayground(service: ServiceListing): void {
    this.router.navigate(['/playground'], { queryParams: { serviceId: service.id } });
  }

  copyEndpoint(url: string): void {
    navigator.clipboard.writeText(url);
    this.snackBar.open(`Copied ${url} to clipboard`, undefined, { duration: 2500 });
  }

  formatCategory(category: ServiceCategory): string {
    return category.replace('_', ' ');
  }

  formatPricingLabel = formatServicePricingLabel;

  getCategoryIcon(category: ServiceCategory): string {
    switch (category) {
      case 'AI_LLM': return 'psychology';
      case 'SPEECH': return 'graphic_eq';
      case 'COMPUTER_VISION': return 'visibility';
      case 'NLP': return 'analytics';
      case 'REST_API': return 'api';
      default: return 'widgets';
    }
  }
}
