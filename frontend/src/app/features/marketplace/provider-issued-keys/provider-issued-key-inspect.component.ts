import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { interval } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MarketplaceService } from '../../../core/services/marketplace.service';
import { SessionStateService } from '../../../core/state/session-state.service';
import { ProviderIssuedKeyInspect, RiskAnomalyDetail } from '../../../core/models/marketplace.model';

@Component({
  selector: 'kf-provider-issued-key-inspect',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
  ],
  template: `
    <div class="kf-page">
      <div class="kf-page-header">
        <div class="kf-header-left">
          <button
            mat-stroked-button
            [routerLink]="isAdmin() ? '/admin-console' : '/provider/issued-keys'"
            class="kf-back-btn"
          >
            <mat-icon>arrow_back</mat-icon>
            <span>{{ isAdmin() ? 'Back to Admin Dashboard' : 'Back to Issued Keys' }}</span>
          </button>

          <div>
            <div class="kf-eyebrow">
              <span>BEHAVIORAL SECURITY MONITOR</span>
              <span class="kf-live-dot" title="Auto-updating live every 3 seconds">Live telemetry</span>
            </div>
            @if (inspectData(); as d) {
              <h1 class="kf-page-title">
                Behavioral Security Monitor
                <code class="kf-code-pill">{{ d.keyName }} · {{ d.keyPrefix }}••••</code>
              </h1>
              <p class="kf-page-subtitle">
                Issued by <strong>{{ d.issuerName }}</strong> ({{ d.issuerEmail || d.ownerContactEmail || '—' }})
                · {{ d.serviceName }}
              </p>
            } @else {
              <h1 class="kf-page-title">Behavioral Security Monitor</h1>
              <p class="kf-page-subtitle">Real-time behavioral risk assessment, traffic analysis, and security timeline.</p>
            }
          </div>
        </div>

        <button mat-stroked-button (click)="refreshInspect(false)" [disabled]="inspectRefreshing()" class="kf-refresh-btn">
          <mat-icon>refresh</mat-icon>
          <span>Refresh</span>
        </button>
      </div>

      @if (inspectLoading()) {
        <div class="kf-state-card">
          <mat-spinner diameter="36"></mat-spinner>
          <p>Loading live Behavioral Security Monitor telemetry...</p>
        </div>
      } @else if (inspectError()) {
        <div class="kf-state-card kf-state-error">
          <mat-icon>error_outline</mat-icon>
          <p>{{ inspectError() }}</p>
          <button mat-stroked-button routerLink="/provider/issued-keys">Return to Issued Keys</button>
        </div>
      } @else if (inspectData(); as d) {
        <div class="kf-sections-stack">

          <!-- 1. Behavioral Risk Assessment -->
          <section class="kf-section-card">
            <div class="kf-section-header">
              <h2>1. Behavioral Risk Assessment</h2>
              <span class="kf-eval-time">
                Latest assessment:
                {{ d.lastEvaluatedAt ? (d.lastEvaluatedAt | date: 'medium') : 'Not yet evaluated' }}
              </span>
            </div>

            <div class="kf-risk-summary-grid">
              <div>
                <div class="kf-sub-label">Latest Risk Score</div>
                <div class="kf-big-score" [class]="severityClass(d.riskSeverity)">
                  {{ d.behavioralRiskScore }} <span class="kf-score-denom">/ 100</span>
                </div>
              </div>

              <div>
                <div class="kf-sub-label">Risk Level</div>
                <span class="kf-severity-pill" [class]="severityClass(d.riskSeverity)">
                  {{ d.riskSeverity }}
                </span>
              </div>

              <div>
                <div class="kf-sub-label">Automated Security Action</div>
                <span class="kf-action-pill" [class]="actionClass(d.mitigationAction)">
                  {{ formatSecurityActionLabel(d.mitigationAction) }}
                </span>
              </div>
            </div>

            <div class="kf-risk-bar-wrap">
              <div class="kf-risk-bar-track">
                <div
                  class="kf-risk-bar-fill"
                  [class]="severityClass(d.riskSeverity)"
                  [style.width.%]="d.behavioralRiskScore"
                ></div>
              </div>
              <div class="kf-risk-scale">
                <span>Allow</span>
                <span>Alert</span>
                <span>Throttle</span>
                <span>Suspend</span>
              </div>
            </div>
          </section>

          <!-- 2. Application Traffic Analysis -->
          <section class="kf-section-card">
            <div class="kf-section-header">
              <h2>2. Application Traffic Analysis</h2>
            </div>

            <div class="kf-compare-grid">
              <div class="kf-compare-tile">
                <div class="kf-sub-label">Daily Request Volume (Today UTC)</div>
                <div class="kf-compare-pair">
                  <div>
                    <span class="kf-pair-tag">Expected Daily Requests</span>
                    <strong>{{ d.expectedRequestsPerDay ? (d.expectedRequestsPerDay | number) : 'Not set' }}</strong>
                  </div>
                  <div>
                    <span class="kf-pair-tag">Requests Recorded Today</span>
                    <strong [class.kf-val-red]="isDailyExceeded(d)">{{ d.actualDailyRequests | number }}</strong>
                  </div>
                </div>
              </div>

              <div class="kf-compare-tile">
                <div class="kf-sub-label">Traffic Rate (Requests / Minute)</div>
                <div class="kf-compare-triple">
                  <div>
                    <span class="kf-pair-tag">Expected Peak</span>
                    <strong>{{ d.expectedPeakPerMinute ? d.expectedPeakPerMinute + ' req/min' : 'Not set' }}</strong>
                  </div>
                  <div>
                    <span class="kf-pair-tag">Current Live Traffic</span>
                    <strong>{{ d.currentLiveRpm }} req/min</strong>
                  </div>
                  <div>
                    <span class="kf-pair-tag">Latest Risk Assessment</span>
                    <strong [class.kf-val-red]="isAssessmentPeakExceeded(d)">
                      {{ d.latestEvaluatedRpm !== null && d.latestEvaluatedRpm !== undefined ? d.latestEvaluatedRpm + ' req/min' : 'Not yet evaluated' }}
                    </strong>
                  </div>
                </div>
              </div>

              <div class="kf-compare-tile">
                <div class="kf-sub-label">Geographical Region</div>
                <div class="kf-compare-pair">
                  <div>
                    <span class="kf-pair-tag">Declared Regions</span>
                    <strong>{{ d.declaredRegions || 'Global / Any' }}</strong>
                  </div>
                  <div>
                    <span class="kf-pair-tag">Detected Request Region</span>
                    <strong [class.kf-val-red]="isRegionMismatch(d)">
                      {{ formatDetectedRegion(d.detectedRegion) }}
                    </strong>
                  </div>
                </div>
              </div>

              <div class="kf-compare-tile">
                <div class="kf-sub-label">Rate Limit Enforcement</div>
                <div class="kf-compare-pair">
                  <div>
                    <span class="kf-pair-tag">Provider-Approved Limit</span>
                    <strong>{{ d.originalRateLimitPerMinute }} req/min</strong>
                  </div>
                  <div>
                    <span class="kf-pair-tag">Current Access / Limit</span>
                    @if (d.status === 'SUSPENDED') {
                      <strong class="kf-val-red">Access Blocked — Key Suspended</strong>
                    } @else if (d.status === 'REVOKED') {
                      <strong class="kf-val-red">Access Blocked — Key Revoked</strong>
                    } @else if (d.status === 'EXPIRED') {
                      <strong class="kf-val-red">Access Blocked — Key Expired</strong>
                    } @else if (d.mitigationAction === 'THROTTLE') {
                      <strong class="kf-val-warn">{{ d.effectiveRateLimitPerMinute }} req/min (Throttled)</strong>
                    } @else {
                      <strong>{{ d.effectiveRateLimitPerMinute }} req/min</strong>
                    }
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- 3. Detected Behavioral Anomalies -->
          <section class="kf-section-card">
            <div class="kf-section-header">
              <h2>3. Detected Behavioral Anomalies</h2>
              <span class="kf-eval-time">
                Assessment time:
                {{ d.lastEvaluatedAt ? (d.lastEvaluatedAt | date: 'medium') : 'Pending first request' }}
              </span>
            </div>

            <div class="kf-decision-summary">
              <div class="kf-decision-row">
                <mat-icon>psychology</mat-icon>
                <div>
                  <div class="kf-decision-title">Decision Rationale</div>
                  <div class="kf-decision-text">{{ d.decisionExplanation }}</div>
                </div>
              </div>
              <div class="kf-impact-pill" [class]="actionClass(d.mitigationAction)">
                <strong>API Access Impact:</strong> {{ d.accessImpactSummary }}
              </div>
            </div>

            @if (d.detectedAnomalies.length === 0) {
              <div class="kf-clean-note">
                No behavioral anomalies were detected during the latest risk assessment.
              </div>
            } @else {
              <div class="kf-anomaly-grid">
                @for (a of d.detectedAnomalies; track a.code) {
                  <div class="kf-anomaly-card">
                    <div class="kf-anomaly-card-head">
                      <div class="kf-anomaly-title-wrap">
                        <mat-icon class="kf-anomaly-icon">warning_amber</mat-icon>
                        <h3>{{ a.title }}</h3>
                      </div>
                      @if (a.multiplier) {
                        <span class="kf-multiplier-badge">{{ a.multiplier }}&times; expected</span>
                      } @else {
                        <span class="kf-multiplier-badge">Policy Mismatch</span>
                      }
                    </div>

                    @if (a.expectedValue !== null && a.expectedValue !== undefined && a.observedValue !== null && a.observedValue !== undefined) {
                      <div class="kf-bar-compare">
                        <div class="kf-bar-row">
                          <div class="kf-bar-labels">
                            <span>Expected Baseline</span>
                            <strong>{{ a.expectedValue | number }} {{ a.unit }}</strong>
                          </div>
                          <div class="kf-bar-bg">
                            <div class="kf-bar-expected" [style.width.%]="expectedBarPercent(a)"></div>
                          </div>
                        </div>

                        <div class="kf-bar-row">
                          <div class="kf-bar-labels">
                            <span>Observed at Risk Assessment</span>
                            <strong class="kf-val-red">{{ a.observedValue | number }} {{ a.unit }}</strong>
                          </div>
                          <div class="kf-bar-bg">
                            <div class="kf-bar-observed" [style.width.%]="observedBarPercent(a)"></div>
                          </div>
                        </div>
                      </div>
                    }

                    <div class="kf-anomaly-body">
                      <p><strong>Why Flagged:</strong> {{ a.reason }}</p>
                      <p><strong>Resulting Impact:</strong> {{ a.impact }}</p>
                    </div>
                  </div>
                }
              </div>
            }
          </section>

          <!-- 4. Security Activity Timeline -->
          <section class="kf-section-card">
            <div class="kf-section-header">
              <div>
                <h2>4. Security Activity Timeline</h2>
                <p class="kf-section-sub">
                  Historical security enforcement decisions recorded over time (distinct from current live traffic above).
                </p>
              </div>
              <span class="kf-eval-time">
                Latest security event:
                {{ d.latestSecurityEventAt ? (d.latestSecurityEventAt | date: 'medium') : 'None recorded' }}
              </span>
            </div>

            @if (d.securityEvents.length === 0) {
              <div class="kf-clean-note">
                No historical security alerts, throttling events, or automated suspensions recorded for this key.
              </div>
            } @else {
              <div class="kf-timeline">
                @for (ev of d.securityEvents; track ev.id) {
                  <div class="kf-timeline-item">
                    <div class="kf-timeline-marker" [class]="severityClass(ev.severity)"></div>
                    <div class="kf-timeline-content">
                      <div class="kf-timeline-top">
                        <div class="kf-timeline-title-group">
                          <strong>{{ ev.title }}</strong>
                          <span class="kf-severity-pill kf-severity-sm" [class]="severityClass(ev.severity)">
                            {{ ev.severity }}
                          </span>
                          <code class="kf-event-code">{{ ev.eventCode }}</code>
                          @if (ev.riskScore !== null && ev.riskScore !== undefined) {
                            <span class="kf-score-tag">Risk Score: {{ ev.riskScore }}/100</span>
                          }
                        </div>
                        <span class="kf-timeline-time">{{ ev.occurredAt | date: 'medium' }}</span>
                      </div>
                      <p class="kf-timeline-desc">{{ ev.details }}</p>
                    </div>
                  </div>
                }
              </div>
            }
          </section>

          <!-- 5. Access & Key Configuration -->
          <section class="kf-section-card">
            <div class="kf-section-header">
              <h2>5. Access &amp; Key Configuration</h2>
              <span class="kf-status-badge" [class]="'kf-status-' + d.status.toLowerCase()">
                {{ formatStatusLabel(d.status) }}
              </span>
            </div>

            <div class="kf-config-grid">
              <div class="kf-detail-item">
                <span class="kf-detail-label">Key Status</span>
                <span class="kf-detail-val">{{ formatStatusLabel(d.status) }}</span>
              </div>
              <div class="kf-detail-item">
                <span class="kf-detail-label">Workspace</span>
                <span class="kf-detail-val">{{ d.organizationName || 'Personal Workspace' }}</span>
              </div>
              <div class="kf-detail-item">
                <span class="kf-detail-label">Project</span>
                <span class="kf-detail-val">{{ cleanProjectName(d.projectName, d.environment) }}</span>
              </div>
              <div class="kf-detail-item">
                <span class="kf-detail-label">Environment</span>
                <span class="kf-detail-val">{{ formatTitleCase(d.environment) }}</span>
              </div>
              <div class="kf-detail-item">
                <span class="kf-detail-label">Client Type</span>
                <span class="kf-detail-val">{{ formatClientType(d.clientType) }}</span>
              </div>
              <div class="kf-detail-item">
                <span class="kf-detail-label">Key Expiration</span>
                <span class="kf-detail-val">{{ d.expiresAt ? (d.expiresAt | date: 'mediumDate') : 'Never Expires' }}</span>
              </div>
              <div class="kf-detail-item">
                <span class="kf-detail-label">Last Request Timestamp</span>
                <span class="kf-detail-val">{{ d.lastUsedAt ? (d.lastUsedAt | date: 'medium') : 'No Requests Recorded' }}</span>
              </div>
              <div class="kf-detail-item">
                <span class="kf-detail-label">Access Restrictions</span>
                <span class="kf-detail-val">{{ d.restrictions || 'None Configured' }}</span>
              </div>
              <div class="kf-detail-item" style="grid-column: 1 / -1;">
                <span class="kf-detail-label">Authorized Endpoints</span>
                <span class="kf-detail-val">{{ formatAllowedEndpoints(d.allowedEndpoints) }}</span>
              </div>
            </div>

            <details class="kf-scopes-details">
              <summary>Technical Scopes ({{ d.scopes.length }})</summary>
              <div class="kf-scopes-body">
                @if (d.scopes.length === 0) {
                  <span class="kf-muted-text">Default service scopes applied.</span>
                } @else {
                  <div class="kf-scope-chips">
                    @for (sc of d.scopes; track sc) {
                      <code class="kf-scope-chip">{{ sc }}</code>
                    }
                  </div>
                }
              </div>
            </details>
          </section>

        </div>
      }
    </div>
  `,
  styles: [`
    .kf-page {
      padding: 24px 32px 48px;
      max-width: 1200px;
      margin: 0 auto;
    }

    .kf-page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      margin-bottom: 22px;
      flex-wrap: wrap;
    }

    .kf-header-left {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 12px;
    }

    .kf-back-btn, .kf-refresh-btn {
      border-color: #e4e4e7;
      color: #18181b;
    }

    .kf-eyebrow {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      color: #64748b;
      margin-bottom: 4px;
    }

    .kf-live-dot {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 1px 7px;
      border-radius: 999px;
      background: #f0fdf4;
      color: #15803d;
      font-size: 10.5px;
      font-weight: 600;
      letter-spacing: 0;
    }

    .kf-live-dot::before {
      content: '';
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #16a34a;
    }

    .kf-page-title {
      font-size: 22px;
      font-weight: 600;
      color: #18181b;
      margin: 0 0 4px 0;
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .kf-page-subtitle {
      margin: 0;
      font-size: 13.5px;
      color: #52525b;
    }

    .kf-code-pill {
      font-size: 12.5px;
      background: #fafafa;
      border: 1px solid #e4e4e7;
      padding: 2px 8px;
      border-radius: 4px;
      color: #27272a;
      font-weight: 500;
    }

    .kf-state-card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 48px 24px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      color: #71717a;
    }

    .kf-state-error mat-icon { color: #b91c1c; font-size: 28px; width: 28px; height: 28px; }

    .kf-sections-stack {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .kf-section-card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 20px 22px;
    }

    .kf-section-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 16px;
      padding-bottom: 10px;
      border-bottom: 1px solid #f4f4f5;
      flex-wrap: wrap;
    }

    .kf-section-header h2 {
      margin: 0;
      font-size: 15.5px;
      font-weight: 700;
      color: #18181b;
    }

    .kf-section-sub {
      margin: 3px 0 0 0;
      font-size: 12px;
      color: #71717a;
    }

    .kf-eval-time { font-size: 12px; color: #64748b; }

    .kf-sub-label {
      font-size: 12px;
      font-weight: 600;
      color: #64748b;
      margin-bottom: 6px;
    }

    .kf-risk-summary-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 16px;
      align-items: center;
      margin-bottom: 16px;
    }

    .kf-big-score {
      font-size: 30px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      line-height: 1.1;
    }

    .kf-score-denom { font-size: 14px; font-weight: 500; color: #71717a; }

    .kf-severity-pill, .kf-action-pill {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 6px;
      font-size: 12.5px;
      font-weight: 700;
      border: 1px solid transparent;
    }

    .kf-severity-sm {
      padding: 1px 7px;
      font-size: 11px;
    }

    .sev-normal { color: #166534; }
    .kf-severity-pill.sev-normal { background: #f0fdf4; border-color: #bbf7d0; }
    .kf-risk-bar-fill.sev-normal { background: #16a34a; }
    .kf-timeline-marker.sev-normal { background: #16a34a; }

    .sev-moderate { color: #b45309; }
    .kf-severity-pill.sev-moderate { background: #fffbeb; border-color: #fde68a; }
    .kf-risk-bar-fill.sev-moderate { background: #d97706; }
    .kf-timeline-marker.sev-moderate { background: #d97706; }

    .sev-high { color: #c2410c; }
    .kf-severity-pill.sev-high { background: #fff7ed; border-color: #fed7aa; }
    .kf-risk-bar-fill.sev-high { background: #ea580c; }
    .kf-timeline-marker.sev-high { background: #ea580c; }

    .sev-critical { color: #b91c1c; }
    .kf-severity-pill.sev-critical { background: #fef2f2; border-color: #fecaca; }
    .kf-risk-bar-fill.sev-critical { background: #dc2626; }
    .kf-timeline-marker.sev-critical { background: #dc2626; }

    .act-allow { background: #f0fdf4; color: #166534; border-color: #bbf7d0; }
    .act-alert { background: #fffbeb; color: #b45309; border-color: #fde68a; }
    .act-throttle { background: #fff7ed; color: #c2410c; border-color: #fed7aa; }
    .act-suspend { background: #fef2f2; color: #b91c1c; border-color: #fecaca; }

    .kf-risk-bar-wrap { display: flex; flex-direction: column; gap: 6px; }

    .kf-risk-bar-track {
      width: 100%;
      height: 8px;
      border-radius: 999px;
      background: #f1f5f9;
      overflow: hidden;
    }

    .kf-risk-bar-fill {
      height: 100%;
      border-radius: 999px;
      transition: width 0.25s ease;
    }

    .kf-risk-scale {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      font-size: 11px;
      font-weight: 600;
      color: #64748b;
      text-align: center;
    }

    .kf-compare-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 14px;
    }

    .kf-compare-tile {
      border: 1px solid #f1f5f9;
      background: #fafafa;
      border-radius: 6px;
      padding: 12px 14px;
    }

    .kf-compare-pair {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-top: 4px;
    }

    .kf-compare-triple {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-top: 4px;
    }

    .kf-compare-pair > div,
    .kf-compare-triple > div {
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 13px;
      color: #0f172a;
    }

    .kf-pair-tag { font-size: 11px; color: #64748b; }
    .kf-val-red { color: #b91c1c; }
    .kf-val-warn { color: #c2410c; }

    .kf-decision-summary {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-bottom: 14px;
    }

    .kf-decision-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 12px 14px;
    }

    .kf-decision-row mat-icon {
      font-size: 20px;
      width: 20px;
      height: 20px;
      color: #475569;
      flex-shrink: 0;
      margin-top: 1px;
    }

    .kf-decision-title {
      font-size: 12px;
      font-weight: 700;
      color: #18181b;
      margin-bottom: 2px;
    }

    .kf-decision-text {
      font-size: 13px;
      color: #334155;
      line-height: 1.45;
    }

    .kf-impact-pill {
      padding: 8px 12px;
      border-radius: 6px;
      font-size: 12.5px;
      border: 1px solid transparent;
    }

    .kf-clean-note {
      font-size: 12.5px;
      color: #64748b;
      background: #fafafa;
      border: 1px dashed #e4e4e7;
      border-radius: 6px;
      padding: 12px 14px;
    }

    .kf-anomaly-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
      gap: 12px;
    }

    .kf-anomaly-card {
      border: 1px solid #fecaca;
      background: #fffafa;
      border-radius: 8px;
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .kf-anomaly-card-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }

    .kf-anomaly-title-wrap {
      display: flex;
      align-items: center;
      gap: 7px;
    }

    .kf-anomaly-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      color: #b91c1c;
    }

    .kf-anomaly-card-head h3 {
      margin: 0;
      font-size: 14px;
      font-weight: 700;
      color: #991b1b;
    }

    .kf-multiplier-badge {
      font-size: 11.5px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 999px;
      background: #fee2e2;
      color: #b91c1c;
      white-space: nowrap;
    }

    .kf-bar-compare {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .kf-bar-row {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .kf-bar-labels {
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      color: #475569;
    }

    .kf-bar-bg {
      height: 7px;
      border-radius: 999px;
      background: #f1f5f9;
      overflow: hidden;
    }

    .kf-bar-expected {
      height: 100%;
      background: #94a3b8;
      border-radius: 999px;
    }

    .kf-bar-observed {
      height: 100%;
      background: #dc2626;
      border-radius: 999px;
    }

    .kf-anomaly-body {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12.5px;
      color: #3f3f46;
    }

    .kf-anomaly-body p {
      margin: 0;
      line-height: 1.45;
    }

    /* Security Activity Timeline */
    .kf-timeline {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding-left: 18px;
      border-left: 2px solid #e4e4e7;
      margin-left: 6px;
    }

    .kf-timeline-item {
      position: relative;
    }

    .kf-timeline-marker {
      position: absolute;
      left: -25px;
      top: 5px;
      width: 12px;
      height: 12px;
      border-radius: 50%;
      border: 2px solid #ffffff;
      box-shadow: 0 0 0 1px #e4e4e7;
    }

    .kf-timeline-content {
      background: #fafafa;
      border: 1px solid #e4e4e7;
      border-radius: 6px;
      padding: 10px 14px;
    }

    .kf-timeline-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .kf-timeline-title-group {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 13px;
      color: #18181b;
    }

    .kf-event-code {
      font-size: 11px;
      background: #ffffff;
      border: 1px solid #e4e4e7;
      padding: 1px 6px;
      border-radius: 4px;
      color: #52525b;
    }

    .kf-score-tag {
      font-size: 11.5px;
      font-weight: 600;
      color: #3f3f46;
      background: #f4f4f5;
      padding: 1px 7px;
      border-radius: 4px;
    }

    .kf-timeline-time {
      font-size: 11.5px;
      color: #71717a;
    }

    .kf-timeline-desc {
      margin: 5px 0 0 0;
      font-size: 12.5px;
      color: #52525b;
      line-height: 1.45;
    }

    /* Configuration */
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

    .kf-config-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 14px;
    }

    .kf-detail-item { display: flex; flex-direction: column; gap: 3px; }
    .kf-detail-label { font-size: 11.5px; color: #71717a; font-weight: 500; }
    .kf-detail-val { font-size: 13px; color: #18181b; word-break: break-word; }

    .kf-scopes-details {
      margin-top: 16px;
      padding-top: 12px;
      border-top: 1px solid #f4f4f5;
    }

    .kf-scopes-details summary {
      cursor: pointer;
      font-size: 12.5px;
      font-weight: 600;
      color: #3f3f46;
      user-select: none;
    }

    .kf-scopes-body { margin-top: 10px; }
    .kf-scope-chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .kf-scope-chip {
      font-size: 11.5px;
      padding: 2px 8px;
      border-radius: 4px;
      background: #f4f4f5;
      border: 1px solid #e4e4e7;
      color: #27272a;
    }
    .kf-muted-text { font-size: 12.5px; color: #71717a; }

    @media (max-width: 900px) {
      .kf-risk-summary-grid, .kf-compare-grid, .kf-compare-triple, .kf-config-grid { grid-template-columns: 1fr; }
    }
  `],
})
export class ProviderIssuedKeyInspectComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly marketplaceService = inject(MarketplaceService);
  private readonly sessionState = inject(SessionStateService);
  private readonly destroyRef = inject(DestroyRef);

  isAdmin(): boolean {
    return this.sessionState.currentUser()?.role === 'ADMIN';
  }

  apiKeyId = signal<string>('');
  inspectData = signal<ProviderIssuedKeyInspect | null>(null);
  inspectLoading = signal(true);
  inspectRefreshing = signal(false);
  inspectError = signal<string | null>(null);

  ngOnInit(): void {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const id = params.get('apiKeyId') || '';
        this.apiKeyId.set(id);
        this.inspectLoading.set(true);
        this.inspectError.set(null);
        this.refreshInspect(true);
      });

    interval(3000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.apiKeyId()) {
          this.refreshInspect(true);
        }
      });
  }

  refreshInspect(silent: boolean): void {
    const id = this.apiKeyId();
    if (!id) return;
    if (!silent) {
      this.inspectRefreshing.set(true);
    }

    this.marketplaceService.inspectProviderIssuedKey(id).subscribe({
      next: (data) => {
        if (this.apiKeyId() === id) {
          this.inspectData.set(data);
          this.inspectLoading.set(false);
          this.inspectRefreshing.set(false);
          this.inspectError.set(null);
        }
      },
      error: (err) => {
        this.inspectLoading.set(false);
        this.inspectRefreshing.set(false);
        if (!silent || !this.inspectData()) {
          this.inspectError.set(err?.error?.message || 'Unable to load behavioral risk inspection data.');
        }
      },
    });
  }

  formatSecurityActionLabel(action: string): string {
    switch (action) {
      case 'AUTO_SUSPEND': return 'Key Auto-Suspended';
      case 'THROTTLE': return 'Traffic Throttled';
      case 'ALERT_ONLY': return 'Alert Recorded';
      default: return 'Allow Normal Access';
    }
  }

  formatDetectedRegion(region?: string | null): string {
    if (!region || !region.trim() || region.toUpperCase() === 'UNKNOWN') {
      return 'Not Detected';
    }
    return region;
  }

  formatStatusLabel(status: string): string {
    return this.formatTitleCase(status);
  }

  formatClientType(clientType?: string | null): string {
    if (!clientType) return 'Server';
    if (clientType.toUpperCase() === 'CI_BATCH') return 'CI / Batch';
    return this.formatTitleCase(clientType);
  }

  formatTitleCase(raw?: string | null): string {
    if (!raw) return '—';
    return raw
      .toLowerCase()
      .split(/[_\s]+/)
      .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
      .join(' ');
  }

  cleanProjectName(projectName?: string | null, environment?: string | null): string {
    if (!projectName) return 'Default Project';
    if (!environment) return projectName;
    const suffix = ` (${environment})`;
    return projectName.endsWith(suffix)
      ? projectName.slice(0, projectName.length - suffix.length)
      : projectName;
  }

  expectedBarPercent(a: RiskAnomalyDetail): number {
    const exp = a.expectedValue ?? 0;
    const obs = a.observedValue ?? 0;
    const max = Math.max(exp, obs, 1);
    return Math.min(100, Math.max(4, Math.round((exp / max) * 100)));
  }

  observedBarPercent(a: RiskAnomalyDetail): number {
    const exp = a.expectedValue ?? 0;
    const obs = a.observedValue ?? 0;
    const max = Math.max(exp, obs, 1);
    return Math.min(100, Math.max(4, Math.round((obs / max) * 100)));
  }

  severityClass(severity: string): string {
    switch (severity) {
      case 'Critical': return 'sev-critical';
      case 'High': return 'sev-high';
      case 'Moderate': return 'sev-moderate';
      default: return 'sev-normal';
    }
  }

  actionClass(action: string): string {
    switch (action) {
      case 'AUTO_SUSPEND': return 'act-suspend';
      case 'THROTTLE': return 'act-throttle';
      case 'ALERT_ONLY': return 'act-alert';
      default: return 'act-allow';
    }
  }

  isDailyExceeded(d: ProviderIssuedKeyInspect): boolean {
    return !!d.expectedRequestsPerDay && d.actualDailyRequests > d.expectedRequestsPerDay * 2;
  }

  isAssessmentPeakExceeded(d: ProviderIssuedKeyInspect): boolean {
    return (
      !!d.expectedPeakPerMinute &&
      d.latestEvaluatedRpm !== null &&
      d.latestEvaluatedRpm !== undefined &&
      d.latestEvaluatedRpm > d.expectedPeakPerMinute * 1.5
    );
  }

  isRegionMismatch(d: ProviderIssuedKeyInspect): boolean {
    if (!d.detectedRegion || d.detectedRegion === 'UNKNOWN' || !d.declaredRegions) return false;
    const allowed = d.declaredRegions.split(',').map((r) => r.trim().toUpperCase());
    return !allowed.includes('GLOBAL') && !allowed.includes(d.detectedRegion.toUpperCase());
  }

  formatAllowedEndpoints(raw?: string | null): string {
    if (!raw) return 'All Service Endpoints';
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed
          .map((e: any) => `${e.endpoint} [${Array.isArray(e.methods) ? e.methods.join(', ') : '*'}]`)
          .join(' · ');
      }
    } catch {
      // fall back to raw string
    }
    return raw;
  }
}
