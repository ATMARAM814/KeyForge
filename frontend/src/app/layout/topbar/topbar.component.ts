import { Component, inject, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatDividerModule } from '@angular/material/divider';
import { Router } from '@angular/router';
import { SessionStateService } from '../../core/state/session-state.service';
import { AuthService } from '../../core/services/auth.service';
import { UserModeService } from '../../core/services/user-mode.service';

@Component({
  selector: 'kf-topbar',
  standalone: true,
  imports: [CommonModule, MatToolbarModule, MatIconModule, MatButtonModule, MatMenuModule, MatDividerModule],
  template: `
    <mat-toolbar class="kf-topbar">
      <button mat-icon-button (click)="menuToggle.emit()" aria-label="Toggle navigation" class="kf-menu-btn">
        <mat-icon>menu</mat-icon>
      </button>

      <div class="kf-topbar__brand-wrap" (click)="navigateHome()">
        <span class="kf-topbar__brand">KeyForge</span>
      </div>

      <span class="kf-topbar__spacer"></span>

      @if (sessionState.organizations().length > 0) {
        <button mat-button [matMenuTriggerFor]="orgMenu" class="kf-topbar__org-switcher">
          <mat-icon>domain</mat-icon>
          <span>{{ sessionState.currentOrganization()?.name ?? 'Workspace' }}</span>
          <mat-icon>arrow_drop_down</mat-icon>
        </button>
        <mat-menu #orgMenu="matMenu" class="kf-org-menu">
          @for (org of sessionState.organizations(); track org.id) {
            <button mat-menu-item (click)="selectOrg(org.id)">
              {{ org.name }}
              <span class="kf-topbar__org-plan">{{ org.planTier }}</span>
            </button>
          }
        </mat-menu>
      }

      <button mat-icon-button [matMenuTriggerFor]="userMenu" class="kf-topbar__avatar-btn" aria-label="User menu">
        <mat-icon>account_circle</mat-icon>
      </button>
      <mat-menu #userMenu="matMenu" class="kf-user-menu" xPosition="before">
        <div class="kf-menu-profile">
          <div class="kf-menu-name">{{ sessionState.currentUser()?.fullName }}</div>
          <div class="kf-menu-email">{{ sessionState.currentUser()?.email }}</div>
          <div class="kf-menu-badge-wrap">
            <span class="kf-menu-role-tag" [class.kf-menu-role-tag--prov]="userModeService.isProvider()">
              {{ sessionState.currentUser()?.role === 'DEVELOPER' ? 'Developer' : sessionState.currentUser()?.role }}
            </span>
          </div>
        </div>
        <mat-divider style="border-top-color: #e4e4e7; margin: 4px 0;"></mat-divider>
        <button mat-menu-item (click)="logout()" class="kf-menu-signout">
          <mat-icon style="color: #dc2626; font-size: 18px; width: 18px; height: 18px; margin-right: 8px;">logout</mat-icon>
          <span style="color: #dc2626; font-weight: 500; font-size: 13px;">Sign out</span>
        </button>
      </mat-menu>
    </mat-toolbar>
  `,
  styles: [`
    .kf-topbar {
      position: sticky;
      top: 0;
      z-index: 100;
      background: #ffffff;
      color: #18181b;
      border-bottom: 1px solid #e4e4e7;
      display: flex;
      align-items: center;
      gap: 10px;
      height: 56px;
      padding: 0 16px;
    }

    .kf-menu-btn {
      color: #52525b;
    }

    .kf-topbar__brand-wrap {
      display: flex;
      align-items: center;
      cursor: pointer;
      user-select: none;
    }

    .kf-topbar__brand {
      font-weight: 700;
      font-size: 17px;
      letter-spacing: -0.02em;
      color: #18181b;
    }

    .kf-topbar__spacer {
      flex: 1;
    }

    .kf-topbar__org-switcher {
      font-size: 13px;
      font-weight: 500;
      color: #27272a;
      border: 1px solid #e4e4e7;
      border-radius: 6px;
      height: 32px;
      padding: 0 10px;
      display: flex;
      align-items: center;
      gap: 6px;
      background: #ffffff;
    }

    .kf-topbar__org-switcher:hover {
      background: #f4f4f5;
    }

    .kf-topbar__org-switcher mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
      color: #71717a;
    }

    .kf-topbar__org-plan {
      font-size: 10px;
      font-weight: 600;
      color: #52525b;
      background: #f4f4f5;
      padding: 1px 5px;
      border-radius: 4px;
      margin-left: 8px;
      text-transform: uppercase;
    }

    .kf-topbar__avatar-btn {
      color: #52525b;
    }
  `],
})
export class TopbarComponent {
  protected readonly sessionState = inject(SessionStateService);
  protected readonly userModeService = inject(UserModeService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  menuToggle = output<void>();

  navigateHome(): void {
    if (this.userModeService.isProvider()) {
      this.router.navigate(['/provider/services']);
    } else {
      this.router.navigate(['/marketplace']);
    }
  }

  navigateMarketplace(): void {
    this.router.navigate(['/marketplace']);
  }

  navigateTestingConsole(): void {
    this.router.navigate(['/playground']);
  }

  navigateProviderServices(): void {
    this.router.navigate(['/provider/services']);
  }

  selectOrg(orgId: string): void {
    this.sessionState.setCurrentOrg(orgId);
  }

  logout(): void {
    this.authService.logout();
    this.router.navigate(['/login']);
  }
}
