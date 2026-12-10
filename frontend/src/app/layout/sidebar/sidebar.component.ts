import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';
import { MatDividerModule } from '@angular/material/divider';
import { SessionStateService } from '../../core/state/session-state.service';
import { UserModeService } from '../../core/services/user-mode.service';

@Component({
  selector: 'kf-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, MatListModule, MatIconModule, MatDividerModule],
  template: `
    <mat-nav-list class="kf-sidebar">
      <div class="kf-sidebar-header">
        @if (userModeService.isDeveloper()) {
          <span class="kf-role-label">Developer</span>
        } @else {
          <span class="kf-role-label">Provider</span>
        }
      </div>

      @if (userModeService.isDeveloper()) {
        <a mat-list-item routerLink="/marketplace" routerLinkActive="kf-sidebar__item--active">
          <mat-icon matListItemIcon class="kf-nav-icon">storefront</mat-icon>
          <span matListItemTitle>Marketplace</span>
        </a>

        <a mat-list-item routerLink="/playground" routerLinkActive="kf-sidebar__item--active">
          <mat-icon matListItemIcon class="kf-nav-icon">terminal</mat-icon>
          <span matListItemTitle>API Testing Console</span>
        </a>

        <a mat-list-item routerLink="/subscribed-keys" routerLinkActive="kf-sidebar__item--active">
          <mat-icon matListItemIcon class="kf-nav-icon">vpn_key</mat-icon>
          <span matListItemTitle>API Keys</span>
        </a>

        <a mat-list-item routerLink="/dashboard" routerLinkActive="kf-sidebar__item--active">
          <mat-icon matListItemIcon class="kf-nav-icon">analytics</mat-icon>
          <span matListItemTitle>Usage</span>
        </a>
      }

      @if (userModeService.isProvider()) {
        <a mat-list-item routerLink="/provider/services" routerLinkActive="kf-sidebar__item--active">
          <mat-icon matListItemIcon class="kf-nav-icon">inventory_2</mat-icon>
          <span matListItemTitle>Services</span>
        </a>

        <a mat-list-item routerLink="/projects" routerLinkActive="kf-sidebar__item--active">
          <mat-icon matListItemIcon class="kf-nav-icon">folder_special</mat-icon>
          <span matListItemTitle>Projects</span>
        </a>

        <a mat-list-item routerLink="/dashboard" routerLinkActive="kf-sidebar__item--active">
          <mat-icon matListItemIcon class="kf-nav-icon">query_stats</mat-icon>
          <span matListItemTitle>Usage</span>
        </a>
      }

      <mat-divider style="margin: 10px 12px; border-top-color: #f4f4f5;"></mat-divider>

      <a mat-list-item routerLink="/audit-log" routerLinkActive="kf-sidebar__item--active">
        <mat-icon matListItemIcon class="kf-nav-icon">history</mat-icon>
        <span matListItemTitle>Audit Log</span>
      </a>

      @if (sessionState.currentUser()?.role === 'ADMIN') {
        <mat-divider style="margin: 8px 12px; border-top-color: #f4f4f5;"></mat-divider>
        <a mat-list-item routerLink="/admin-console" routerLinkActive="kf-sidebar__item--active">
          <mat-icon matListItemIcon class="kf-nav-icon">admin_panel_settings</mat-icon>
          <span matListItemTitle>Admin</span>
        </a>
      }
    </mat-nav-list>
  `,
  styles: [`
    .kf-sidebar {
      padding: 12px 8px;
    }

    .kf-sidebar-header {
      padding: 4px 12px 8px 12px;
    }

    .kf-role-label {
      display: block;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #71717a;
    }

    .kf-sidebar a[mat-list-item] {
      border-radius: 6px;
      margin-bottom: 2px;
      height: 38px;
      padding: 0 10px !important;
    }

    .kf-sidebar .kf-nav-icon {
      color: #71717a;
      font-size: 18px;
      width: 18px;
      height: 18px;
      margin-right: 10px !important;
      margin-left: 2px !important;
    }

    .kf-sidebar span[matListItemTitle] {
      font-size: 13.5px;
      white-space: nowrap;
      overflow: visible;
    }

    .kf-sidebar__item--active {
      background-color: #f4f4f5 !important;
      font-weight: 600;
    }

    .kf-sidebar__item--active .kf-nav-icon {
      color: #18181b !important;
    }

    .kf-sidebar__item--active span {
      color: #18181b !important;
      font-weight: 600;
    }
  `],
})
export class SidebarComponent {
  protected readonly sessionState = inject(SessionStateService);
  protected readonly userModeService = inject(UserModeService);
}
