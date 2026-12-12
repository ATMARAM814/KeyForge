import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MarketplaceService } from '../../../core/services/marketplace.service';
import { DeclaredEndpointPermission, ServiceInvocationResponse, ServiceListing } from '../../../core/models/marketplace.model';

@Component({
  selector: 'kf-playground',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatSelectModule,
    MatInputModule,
    MatFormFieldModule,
    MatProgressSpinnerModule,
    MatSnackBarModule,
  ],
  template: `
    <div class="kf-playground-page">
      <!-- Top Sub-Header -->
      <div class="kf-playground-header">
        <a routerLink="/marketplace" class="kf-back-link">
          <mat-icon>arrow_back</mat-icon>
          <span>Back to Marketplace</span>
        </a>
        <h1 class="kf-playground-title">API Testing Console</h1>
        <p class="kf-playground-desc">
          Execute real-time requests against published AI models and APIs using your provisioned API credentials.
        </p>
      </div>

      <div class="kf-ide-shell">
        <!-- Top Horizontal Request Editor -->
        <mat-card class="kf-panel kf-panel--request">
          <div class="kf-panel-title">
            <mat-icon>tune</mat-icon>
            <span>Request Editor</span>
            @if (currentService()) {
              <div class="kf-service-inline-pill">
                <span class="kf-pill-badge">{{ currentService()?.category }}</span>
                <code>{{ currentService()?.endpointUrl }}</code>
              </div>
            }
          </div>

          <div class="kf-ide-top-row">
            <mat-form-field appearance="outline" class="kf-ide-service-field">
              <mat-label>Target Service / AI Model</mat-label>
              <mat-select [(ngModel)]="selectedServiceId" (selectionChange)="onServiceChange()">
                @for (svc of services(); track svc.id) {
                  <mat-option [value]="svc.id">
                    {{ svc.name }} ({{ svc.category }}){{ svc.status === 'DEPRECATED' ? ' — Deprecated' : '' }}
                  </mat-option>
                }
              </mat-select>
            </mat-form-field>

            <mat-form-field appearance="outline" class="kf-method-field">
              <mat-label>Method</mat-label>
              <mat-select [(ngModel)]="selectedMethod">
                <mat-option value="POST">POST</mat-option>
                <mat-option value="GET">GET</mat-option>
                <mat-option value="PUT">PUT</mat-option>
                <mat-option value="DELETE">DELETE</mat-option>
              </mat-select>
            </mat-form-field>

            <mat-form-field appearance="outline" class="kf-ide-endpoint-field">
              <mat-label>Endpoint Route (Owner Defined)</mat-label>
              <mat-select [(ngModel)]="selectedEndpoint" (selectionChange)="onEndpointSelect($event.value)">
                @for (ep of availableEndpoints; track ep.endpoint) {
                  <mat-option [value]="ep.endpoint">
                    {{ ep.endpoint }}
                  </mat-option>
                }
              </mat-select>
            </mat-form-field>
          </div>

          <div class="kf-ide-key-row">
            <mat-form-field appearance="outline" class="kf-ide-key-field">
              <mat-label>API Key (Header: X-API-Key)</mat-label>
              <input
                matInput
                [(ngModel)]="apiKey"
                type="password"
                placeholder="kf_live_..."
                autocomplete="off"
              />
            </mat-form-field>

            <button
              mat-flat-button
              color="primary"
              class="kf-execute-btn"
              [disabled]="loading() || !selectedServiceId || !apiKey"
              (click)="executeCall()"
            >
              @if (loading()) {
                <mat-spinner diameter="18"></mat-spinner>
                <span>Calling API...</span>
              } @else {
                <ng-container>
                  <mat-icon>play_arrow</mat-icon>
                  <span>Send Request</span>
                </ng-container>
              }
            </button>
          </div>

          <mat-form-field appearance="outline" class="kf-full-width kf-payload-field">
            <mat-label>Request Payload (JSON)</mat-label>
            <textarea
              matInput
              rows="5"
              [(ngModel)]="payloadText"
              placeholder="{ 'prompt': '...' }"
              class="kf-code-font"
            ></textarea>
          </mat-form-field>

          @if (currentService()?.sampleResponse || currentService()?.sampleErrorResponse) {
            <div class="kf-docs-examples">
              <button type="button" class="kf-docs-toggle" (click)="showSampleDocs.set(!showSampleDocs())">
                <mat-icon>{{ showSampleDocs() ? 'expand_less' : 'expand_more' }}</mat-icon>
                <span>Provider Documentation Examples (Success & Error Formats)</span>
              </button>

              @if (showSampleDocs()) {
                <div class="kf-docs-grid">
                  @if (currentService()?.sampleResponse) {
                    <div class="kf-doc-card">
                      <div class="kf-doc-card__head kf-doc-head--ok">Sample Success Response (Provider Docs)</div>
                      <pre class="kf-doc-pre"><code>{{ currentService()?.sampleResponse }}</code></pre>
                    </div>
                  }
                  @if (currentService()?.sampleErrorResponse) {
                    <div class="kf-doc-card">
                      <div class="kf-doc-card__head kf-doc-head--err">
                        Sample Error Response (HTTP {{ currentService()?.sampleErrorStatusCode || 400 }} — Provider Docs)
                      </div>
                      <pre class="kf-doc-pre"><code>{{ currentService()?.sampleErrorResponse }}</code></pre>
                    </div>
                  }
                </div>
              }
            </div>
          }
        </mat-card>

        <!-- Bottom Integrated Terminal Output -->
        <div class="kf-terminal-panel">
          <div class="kf-terminal-bar">
            <div class="kf-terminal-tabs">
              <mat-icon class="kf-terminal-icon">terminal</mat-icon>
              <span class="kf-terminal-title">CONSOLE OUTPUT</span>
              @if (response()) {
                <span class="kf-term-badge" [class.kf-term-badge--ok]="isSuccessStatus(response()?.statusCode)" [class.kf-term-badge--err]="isErrorStatus(response()?.statusCode)">
                  {{ getStatusLabel(response()?.statusCode) }}
                </span>
                @if (isErrorStatus(response()?.statusCode)) {
                  <span class="kf-term-badge kf-term-badge--err">Blocked by KeyForge</span>
                } @else {
                  <span class="kf-term-badge">SIMULATED GATEWAY</span>
                }
                <span class="kf-term-meta">{{ response()?.latencyMs }} ms</span>
                @if (response()?.metrics?.['tokensUsed']) {
                  <span class="kf-term-meta">{{ response()?.metrics?.['tokensUsed'] }} tokens</span>
                }
                @if (isSuspendedError(response())) {
                  <span class="kf-term-badge kf-term-badge--err">Access Blocked</span>
                } @else if (isThrottledResponse(response())) {
                  <span class="kf-term-badge kf-term-badge--warn">
                    Effective Limit: {{ response()?.metrics?.['rateLimitLimit'] }} req/min
                  </span>
                } @else if (response()?.metrics?.['rateLimitLimit'] !== undefined && response()?.metrics?.['rateLimitLimit'] !== null) {
                  <span class="kf-term-meta">Quota: {{ response()?.metrics?.['rateLimitRemaining'] ?? 0 }} / {{ response()?.metrics?.['rateLimitLimit'] }}</span>
                }
                @if (response()?.metrics?.['error']) {
                  <span class="kf-term-badge kf-term-badge--err">{{ response()?.metrics?.['error'] }}</span>
                }
              }
            </div>

            @if (response()) {
              <button mat-icon-button class="kf-term-copy-btn" (click)="copyResponse()" aria-label="Copy response">
                <mat-icon>content_copy</mat-icon>
              </button>
            }
          </div>

          <div class="kf-terminal-body">
            @if (loading()) {
              <div class="kf-term-state">
                <mat-spinner diameter="20"></mat-spinner>
                <span>Executing {{ selectedMethod }} {{ selectedEndpoint }} ...</span>
              </div>
            } @else if (response()) {
              @if (getSecurityReasonBanner(response()); as reason) {
                <div class="kf-term-notice" [class.kf-term-notice--err]="isErrorStatus(response()?.statusCode)">
                  <mat-icon>{{ isErrorStatus(response()?.statusCode) ? 'gpp_bad' : 'info' }}</mat-icon>
                  <span>{{ reason }}</span>
                </div>
              }
              <pre class="kf-code-block"><code>{{ formattedResponse() }}</code></pre>
            } @else {
              <div class="kf-term-idle">
                <code>$ console ready — select a service, endpoint route, method, and X-API-Key, then click Send Request.</code>
              </div>
            }
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .kf-playground-page {
      padding: 24px 32px;
      max-width: 1200px;
      margin: 0 auto;
      overflow-x: hidden;
    }

    .kf-playground-header {
      margin-bottom: 20px;
    }

    .kf-back-link {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: #52525b;
      text-decoration: none;
      font-size: 13px;
      font-weight: 500;
      margin-bottom: 10px;
    }

    .kf-back-link:hover {
      color: #18181b;
    }

    .kf-back-link mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
    }

    .kf-playground-title {
      font-size: 22px;
      font-weight: 600;
      color: #18181b;
      letter-spacing: -0.02em;
      margin: 0 0 4px 0;
    }

    .kf-playground-desc {
      font-size: 13.5px;
      color: #71717a;
      margin: 0;
    }

    .kf-ide-shell {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
      max-width: 100%;
    }

    .kf-panel {
      padding: 18px 20px;
      border-radius: 8px;
      background: #ffffff;
      border: 1px solid #e4e4e7;
    }

    .kf-panel-title {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 14px;
      font-weight: 600;
      color: #18181b;
      margin-bottom: 16px;
      padding-bottom: 10px;
      border-bottom: 1px solid #f4f4f5;
    }

    .kf-panel-title mat-icon {
      color: #52525b;
      font-size: 18px;
      width: 18px;
      height: 18px;
    }

    .kf-service-inline-pill {
      margin-left: auto;
      display: flex;
      align-items: center;
      gap: 8px;
      background: #fafafa;
      border: 1px solid #e4e4e7;
      padding: 3px 9px;
      border-radius: 6px;
      font-weight: 400;
    }

    .kf-service-inline-pill code {
      font-size: 12px;
      color: #52525b;
    }

    .kf-full-width {
      width: 100%;
    }

    .kf-ide-top-row {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: flex-start;
    }

    .kf-ide-service-field {
      flex: 2;
      min-width: 240px;
    }

    .kf-method-field {
      width: 120px;
      flex-shrink: 0;
    }

    .kf-ide-endpoint-field {
      flex: 2;
      min-width: 240px;
    }

    .kf-ide-key-row {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: flex-start;
    }

    .kf-ide-key-field {
      flex: 1;
      min-width: 260px;
    }

    .kf-pill-badge {
      font-size: 11px;
      font-weight: 600;
      color: #3f3f46;
      background: #f4f4f5;
      padding: 2px 6px;
      border-radius: 4px;
    }

    .kf-code-font {
      font-family: 'JetBrains Mono', monospace;
      font-size: 12.5px;
      line-height: 1.5;
    }

    .kf-execute-btn {
      height: 52px;
      padding: 0 20px;
      font-size: 13.5px;
      font-weight: 500;
      background: #18181b !important;
      color: #ffffff !important;
      border-radius: 6px !important;
      flex-shrink: 0;
    }

    /* Integrated IDE Terminal Panel */
    .kf-terminal-panel {
      width: 100%;
      max-width: 100%;
      min-width: 0;
      border: 1px solid #27272a;
      border-radius: 8px;
      overflow: hidden;
      background: #09090b;
    }

    .kf-terminal-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 8px 14px;
      background: #18181b;
      border-bottom: 1px solid #27272a;
      min-height: 40px;
      gap: 12px;
    }

    .kf-terminal-tabs {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }

    .kf-terminal-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
      color: #a1a1aa;
    }

    .kf-terminal-title {
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.06em;
      color: #e4e4e7;
    }

    .kf-term-badge {
      font-size: 11.5px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 4px;
      background: #27272a;
      color: #e4e4e7;
      font-family: 'JetBrains Mono', monospace;
    }

    .kf-term-badge--ok {
      background: rgba(16, 185, 129, 0.16);
      color: #34d399;
    }

    .kf-term-badge--err {
      background: rgba(239, 68, 68, 0.18);
      color: #f87171;
    }

    .kf-term-badge--warn {
      background: rgba(245, 158, 11, 0.18);
      color: #fbbf24;
    }

    .kf-term-notice {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 14px;
      background: rgba(245, 158, 11, 0.12);
      border-bottom: 1px solid #27272a;
      color: #fcd34d;
      font-size: 12.5px;
    }

    .kf-term-notice--err {
      background: rgba(239, 68, 68, 0.12);
      color: #fca5a5;
    }

    .kf-term-notice mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
      flex-shrink: 0;
    }

    .kf-term-meta {
      font-size: 12px;
      color: #a1a1aa;
      font-family: 'JetBrains Mono', monospace;
    }

    .kf-term-copy-btn {
      color: #a1a1aa !important;
      width: 30px !important;
      height: 30px !important;
    }

    .kf-terminal-body {
      width: 100%;
      max-width: 100%;
      min-height: 180px;
      max-height: 340px;
      overflow-x: hidden;
      overflow-y: auto;
      background: #09090b;
    }

    .kf-code-block {
      margin: 0;
      padding: 16px;
      max-width: 100%;
      color: #e4e4e7;
      font-family: 'JetBrains Mono', 'Roboto Mono', monospace;
      font-size: 12.5px;
      line-height: 1.55;
      white-space: pre-wrap;
      word-break: break-word;
      overflow-wrap: anywhere;
    }

    .kf-code-block code {
      white-space: pre-wrap;
      word-break: break-word;
      overflow-wrap: anywhere;
    }

    .kf-term-state {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 24px 18px;
      color: #a1a1aa;
      font-family: 'JetBrains Mono', monospace;
      font-size: 12.5px;
    }

    .kf-term-idle {
      padding: 20px 18px;
      color: #71717a;
      font-family: 'JetBrains Mono', monospace;
      font-size: 12.5px;
      white-space: pre-wrap;
      word-break: break-word;
    }

    .kf-docs-examples {
      margin-top: 8px;
      border-top: 1px solid #f4f4f5;
      padding-top: 10px;
    }

    .kf-docs-toggle {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: none;
      border: none;
      padding: 0;
      font-size: 12.5px;
      font-weight: 500;
      color: #3f3f46;
      cursor: pointer;
    }

    .kf-docs-toggle mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
    }

    .kf-docs-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 12px;
      margin-top: 10px;
    }

    .kf-doc-card {
      border: 1px solid #e4e4e7;
      border-radius: 6px;
      background: #fafafa;
      overflow: hidden;
    }

    .kf-doc-card__head {
      padding: 6px 10px;
      font-size: 11.5px;
      font-weight: 600;
      border-bottom: 1px solid #e4e4e7;
    }

    .kf-doc-head--ok {
      color: #166534;
      background: #f0fdf4;
    }

    .kf-doc-head--err {
      color: #991b1b;
      background: #fef2f2;
    }

    .kf-doc-pre {
      margin: 0;
      padding: 10px;
      font-size: 11.5px;
      line-height: 1.45;
      white-space: pre-wrap;
      word-break: break-word;
      max-height: 180px;
      overflow-y: auto;
    }
  `],
})
export class PlaygroundComponent implements OnInit {
  private readonly marketplaceService = inject(MarketplaceService);
  private readonly route = inject(ActivatedRoute);
  private readonly snackBar = inject(MatSnackBar);

  services = signal<ServiceListing[]>([]);
  currentService = signal<ServiceListing | null>(null);
  response = signal<ServiceInvocationResponse | null>(null);
  loading = signal(false);
  showSampleDocs = signal(false);

  selectedServiceId: string | null = null;
  selectedEndpoint = '/chat/completions';
  selectedMethod = 'POST';
  apiKey = '';
  payloadText = '{}';

  ngOnInit(): void {
    const queryKey = this.route.snapshot.queryParamMap.get('key') || this.route.snapshot.queryParamMap.get('apiKey');
    if (queryKey) {
      this.apiKey = queryKey;
    }

    this.marketplaceService.getPlayableServices().subscribe({
      next: (data) => {
        this.services.set(data);
        const queryId = this.route.snapshot.queryParamMap.get('serviceId');
        if (queryId) {
          this.selectedServiceId = queryId;
        } else if (data.length > 0) {
          this.selectedServiceId = data[0].id;
        }
        this.onServiceChange();
      },
    });
  }

  get availableEndpoints(): DeclaredEndpointPermission[] {
    const svc = this.currentService();
    if (!svc) return [];
    if (svc.declaredEndpoints && svc.declaredEndpoints.length > 0) {
      return svc.declaredEndpoints;
    }
    if (svc.endpointUrl) {
      try {
        const path = new URL(svc.endpointUrl).pathname || '/';
        return [{ endpoint: path, methods: ['POST', 'GET'] }];
      } catch {
        return [{ endpoint: svc.endpointUrl, methods: ['POST', 'GET'] }];
      }
    }
    return [];
  }

  onEndpointSelect(endpointPath: string): void {
    const found = this.availableEndpoints.find((ep) => ep.endpoint === endpointPath);
    if (found) {
      this.selectRoute(found);
    } else {
      this.selectedEndpoint = endpointPath;
    }
  }

  selectRoute(ep: DeclaredEndpointPermission): void {
    this.selectedEndpoint = ep.endpoint;
    if (ep.methods && ep.methods.length > 0) {
      this.selectedMethod = ep.methods.includes('POST') ? 'POST' : ep.methods[0];
    } else {
      this.selectedMethod = 'POST';
    }

    const customSample = this.currentService()?.samplePayload?.trim();
    if (ep.endpoint.includes('models')) {
      this.payloadText = '';
      this.selectedMethod = 'GET';
    } else if (customSample) {
      this.payloadText = customSample;
    } else if (ep.endpoint.includes('embeddings')) {
      this.payloadText = JSON.stringify({ input: 'Sample text to generate vector embeddings' }, null, 2);
    } else if (ep.endpoint.includes('chat') || ep.endpoint.includes('completions') || ep.endpoint.includes('messages')) {
      this.payloadText = JSON.stringify({
        model: this.currentService()?.name || 'mistral-7b',
        messages: [{ role: 'user', content: 'Hello world' }]
      }, null, 2);
    } else {
      this.payloadText = '{\n  "prompt": "Hello world"\n}';
    }
  }

  onServiceChange(): void {
    const svc = this.services().find((s) => s.id === this.selectedServiceId) ?? null;
    this.currentService.set(svc);
    const endpoints = this.availableEndpoints;
    if (endpoints.length > 0) {
      this.selectRoute(endpoints[0]);
    } else if (svc?.endpointUrl) {
      this.selectedEndpoint = svc.endpointUrl;
      this.selectedMethod = 'POST';
      this.payloadText = svc.samplePayload || '{\n  "prompt": "Hello world"\n}';
    }
    this.response.set(null);
  }

  executeCall(): void {
    if (!this.selectedServiceId || !this.apiKey) {
      this.snackBar.open('Please select a service and provide an API key.', 'Dismiss', { duration: 3000 });
      return;
    }

    this.loading.set(true);
    this.response.set(null);
    const startTime = performance.now();

    this.marketplaceService
      .invokeService(
        this.selectedServiceId,
        this.apiKey.trim(),
        this.payloadText,
        this.selectedEndpoint.trim(),
        this.selectedMethod
      )
      .subscribe({
        next: (res) => {
          this.response.set(res);
          this.loading.set(false);
        },
        error: (err) => {
          this.loading.set(false);
          const latencyMs = Math.round(performance.now() - startTime);
          const statusCode = err.status || 500;
          const errorData = (err.error && typeof err.error === 'object')
            ? err.error
            : {
                timestamp: new Date().toISOString(),
                status: statusCode,
                error: 'INVOCATION_FAILED',
                message: err.message || 'API invocation failed.',
                path: this.selectedEndpoint.trim(),
              };

          const errorCode = errorData.error || 'GATEWAY_POLICY_VIOLATION';
          const suspended = errorCode === 'KEY_SUSPENDED' || errorCode === 'KEY_AUTO_SUSPENDED';
          const effectiveLimit = suspended
            ? undefined
            : (errorData.effectiveRateLimit ?? (errorCode === 'THROTTLED_HIGH_RISK' ? 10 : undefined));

          const simulatedErrorResponse: ServiceInvocationResponse = {
            statusCode: statusCode,
            latencyMs: latencyMs,
            serviceName: this.currentService()?.name || 'Gateway',
            category: this.currentService()?.category || 'SERVICE',
            timestamp: errorData.timestamp || new Date().toISOString(),
            responseData: errorData,
            metrics: {
              tokensUsed: 0,
              rateLimitRemaining: 0,
              rateLimitLimit: effectiveLimit,
              serviceTier: this.currentService()?.pricingTier || 'Standard',
              accessStatus: suspended ? 'SUSPENDED' : (errorCode === 'THROTTLED_HIGH_RISK' ? 'THROTTLED' : 'BLOCKED'),
              securityMessage: errorData.message || 'Request blocked by KeyForge security policy.',
              error: errorCode,
            },
          };
          this.response.set(simulatedErrorResponse);

          const msg = errorData.message ?? 'API invocation failed. Ensure your API key is valid.';
          this.snackBar.open(msg, 'Dismiss', { duration: 4000 });
        },
      });
  }

  isSuspendedError(res: ServiceInvocationResponse | null): boolean {
    const err = res?.metrics?.['error'];
    return err === 'KEY_SUSPENDED' || err === 'KEY_AUTO_SUSPENDED' || res?.metrics?.['accessStatus'] === 'SUSPENDED';
  }

  isThrottledResponse(res: ServiceInvocationResponse | null): boolean {
    return (
      res?.metrics?.['error'] === 'THROTTLED_HIGH_RISK' ||
      res?.metrics?.['accessStatus'] === 'THROTTLED'
    );
  }

  getSecurityReasonBanner(res: ServiceInvocationResponse | null): string | null {
    if (!res) return null;
    if (res.metrics?.['securityMessage']) {
      return res.metrics['securityMessage'];
    }
    if (this.isErrorStatus(res.statusCode)) {
      return res.responseData?.message || 'Request blocked by KeyForge gateway policy.';
    }
    return null;
  }

  isSuccessStatus(code?: number): boolean {
    return !!code && code >= 200 && code < 300;
  }

  isErrorStatus(code?: number): boolean {
    return !code || code >= 400;
  }

  getStatusIcon(code?: number): string {
    if (!code) return 'help_outline';
    if (code >= 200 && code < 300) return 'check_circle';
    if (code === 403) return 'shield';
    if (code === 404) return 'search_off';
    if (code === 405) return 'do_not_disturb';
    if (code === 429) return 'speed';
    return 'cancel';
  }

  getStatusLabel(code?: number): string {
    if (!code) return 'UNKNOWN';
    switch (code) {
      case 200: return '200 OK';
      case 201: return '201 Created';
      case 400: return '400 Bad Request';
      case 401: return '401 Unauthorized';
      case 403: return '403 Forbidden';
      case 404: return '404 Not Found';
      case 405: return '405 Method Not Offered';
      case 409: return '409 Conflict';
      case 429: return '429 Rate Limit Exceeded';
      case 500: return '500 Gateway Error';
      default: return `${code} Error`;
    }
  }

  copyResponse(): void {
    const res = this.response();
    if (!res) return;
    navigator.clipboard.writeText(JSON.stringify(res.responseData, null, 2)).then(() => {
      this.snackBar.open('Response copied to clipboard', undefined, { duration: 2000 });
    });
  }

  formattedResponse(): string {
    const res = this.response();
    if (!res) return '';
    return JSON.stringify(res.responseData, null, 2);
  }
}
