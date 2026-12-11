import { Component, Inject, Optional, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MarketplaceService } from '../../../core/services/marketplace.service';
import {
  CreateServiceListingRequest,
  DeclaredEndpointPermission,
  EndpointOperationConfig,
  ServiceCategory,
  ServiceListing,
  ServiceStatus,
  TestConnectionResponse,
  TestEndpointResponse,
  UpstreamAuthType,
} from '../../../core/models/marketplace.model';
import { httpUrlValidator, optionalJsonValidator } from '../../../shared/utils/format.utils';

export interface PublishServiceDialogData {
  service?: ServiceListing;
}

@Component({
  selector: 'kf-publish-service-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
  ],
  template: `
    <div class="kf-dialog-header-row">
      <h2 mat-dialog-title class="kf-dialog-title">
        <span class="material-icons-outlined">{{ isEditMode ? 'edit' : 'cloud_upload' }}</span>
        {{ isEditMode ? 'Edit Service / AI Model' : 'Publish New Service / AI Model' }}
      </h2>

      <div class="kf-openapi-wrap">
        <input
          #openApiInput
          type="file"
          accept=".json,.yaml,.yml"
          style="display: none;"
          (change)="onOpenApiFileSelected($event, openApiInput)"
        />
        <button
          mat-stroked-button
          type="button"
          class="kf-btn-openapi"
          [disabled]="importingSpec()"
          (click)="openApiInput.click()"
        >
          @if (importingSpec()) {
            <mat-spinner diameter="16"></mat-spinner>
            <span>Importing...</span>
          } @else {
            <mat-icon>upload_file</mat-icon>
            <span>Import OpenAPI</span>
          }
        </button>
      </div>
    </div>

    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content class="kf-dialog-content">
        <mat-form-field appearance="outline" class="kf-full-width">
          <mat-label>Service / Model Name</mat-label>
          <input matInput formControlName="name" placeholder="e.g. Mistral 7B Instruct, Audio Transcriber" />
          @if (form.controls.name.hasError('required') && form.controls.name.touched) {
            <mat-error>Name is required</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline" class="kf-full-width">
          <mat-label>Category</mat-label>
          <mat-select formControlName="category" (selectionChange)="onCategoryChange($event.value)">
            <mat-option value="AI_LLM">AI & Large Language Model (LLM)</mat-option>
            <mat-option value="SPEECH">Speech & Audio Processing</mat-option>
            <mat-option value="COMPUTER_VISION">Computer Vision & OCR</mat-option>
            <mat-option value="NLP">Natural Language Processing (NLP)</mat-option>
            <mat-option value="REST_API">REST API / Microservice</mat-option>
            <mat-option value="UTILITY">Utility & Data Tool</mat-option>
          </mat-select>
        </mat-form-field>

        <!-- Base Endpoint URL + Test Connection -->
        <div class="kf-endpoint-check-box">
          <div class="kf-url-test-row">
            <mat-form-field appearance="outline" class="kf-url-field">
              <mat-label>Base Endpoint URL</mat-label>
              <input matInput formControlName="endpointUrl" placeholder="https://api.yourdomain.com/api" />
              @if (form.controls.endpointUrl.hasError('required') && form.controls.endpointUrl.touched) {
                <mat-error>Endpoint URL is required</mat-error>
              }
              @if (form.controls.endpointUrl.hasError('invalidUrl') && form.controls.endpointUrl.touched) {
                <mat-error>Enter a valid URL starting with http:// or https://</mat-error>
              }
            </mat-form-field>

            <button
              mat-stroked-button
              type="button"
              class="kf-test-conn-btn"
              [disabled]="testingConnection() || !form.controls.endpointUrl.value"
              (click)="runConnectionTest()"
            >
              @if (testingConnection()) {
                <mat-spinner diameter="16"></mat-spinner>
                <span>Testing...</span>
              } @else {
                <mat-icon>wifi_tethering</mat-icon>
                <span>Test Connection</span>
              }
            </button>
          </div>

          <div class="kf-form-row">
            <mat-form-field appearance="outline" class="kf-half-width">
              <mat-label>Health Check Path (Optional)</mat-label>
              <input matInput formControlName="healthCheckPath" placeholder="/health" />
              <mat-hint>Relative route tested with Base URL (e.g. /health)</mat-hint>
            </mat-form-field>

            <mat-form-field appearance="outline" style="width: 150px;">
              <mat-label>Probe Method</mat-label>
              <mat-select [(ngModel)]="probeMethod" [ngModelOptions]="{standalone: true}">
                <mat-option value="GET">GET</mat-option>
                <mat-option value="HEAD">HEAD</mat-option>
              </mat-select>
            </mat-form-field>
          </div>

          @if (connectionResult()) {
            <div
              class="kf-conn-result"
              [class.kf-conn-result--ok]="connectionResult()!.connected"
              [class.kf-conn-result--err]="!connectionResult()!.connected"
            >
              <div class="kf-conn-result__top">
                <strong>{{ connectionResult()!.connected ? 'Connected' : 'Connection Failed' }}</strong>
                <div class="kf-conn-meta">
                  @if (connectionResult()!.statusCode) {
                    <span>HTTP {{ connectionResult()!.statusCode }}</span>
                  }
                  <span>{{ connectionResult()!.latencyMs }} ms</span>
                </div>
              </div>
              <div class="kf-conn-msg">{{ connectionResult()!.message }}</div>
              <div class="kf-conn-url"><code>{{ connectionResult()!.testedUrl }}</code></div>
            </div>
          }
        </div>

        <!-- Upstream Authentication -->
        <div class="kf-policy-section">
          <div class="kf-section-header">
            <span class="material-icons-outlined">lock</span>
            <strong>Upstream Authentication</strong>
          </div>
          <p class="kf-section-sub">
            Credentials used by KeyForge during upstream connectivity tests (AES-256-GCM encrypted at rest, never shown to developers).
          </p>

          <mat-form-field appearance="outline" class="kf-full-width">
            <mat-label>Authentication Type</mat-label>
            <mat-select formControlName="upstreamAuthType" (selectionChange)="onUpstreamAuthChange($event.value)">
              <mat-option value="NONE">No Authentication</mat-option>
              <mat-option value="API_KEY">API Key (Header Name + Secret)</mat-option>
              <mat-option value="BEARER_TOKEN">Bearer Token</mat-option>
            </mat-select>
          </mat-form-field>

          @if (form.controls.upstreamAuthType.value === 'API_KEY') {
            <div class="kf-form-row">
              <mat-form-field appearance="outline" class="kf-half-width">
                <mat-label>Header Name</mat-label>
                <input matInput formControlName="upstreamHeaderName" placeholder="X-API-Key" />
                @if (form.controls.upstreamHeaderName.hasError('required') && form.controls.upstreamHeaderName.touched) {
                  <mat-error>Header name is required</mat-error>
                }
              </mat-form-field>

              <mat-form-field appearance="outline" class="kf-half-width">
                <mat-label>API Key Secret</mat-label>
                <input
                  matInput
                  type="password"
                  formControlName="upstreamSecret"
                  [placeholder]="hasExistingCredentials ? 'Leave blank to keep stored secret' : 'Enter upstream API key'"
                  autocomplete="off"
                />
                @if (form.controls.upstreamSecret.hasError('required') && form.controls.upstreamSecret.touched) {
                  <mat-error>Secret is required</mat-error>
                }
              </mat-form-field>
            </div>
          }

          @if (form.controls.upstreamAuthType.value === 'BEARER_TOKEN') {
            <mat-form-field appearance="outline" class="kf-full-width">
              <mat-label>Bearer Token</mat-label>
              <input
                matInput
                type="password"
                formControlName="upstreamSecret"
                [placeholder]="hasExistingCredentials ? 'Leave blank to keep stored token' : 'Enter upstream bearer token'"
                autocomplete="off"
              />
              @if (form.controls.upstreamSecret.hasError('required') && form.controls.upstreamSecret.touched) {
                <mat-error>Bearer token is required</mat-error>
              }
            </mat-form-field>
          }
        </div>

        <mat-form-field appearance="outline" class="kf-full-width">
          <mat-label>Description & Capabilities</mat-label>
          <textarea
            matInput
            rows="3"
            formControlName="description"
            placeholder="Describe what your AI model or API does, its inputs, and expected outcomes..."
          ></textarea>
        </mat-form-field>

        <!-- Provider Declared Endpoints & Capabilities -->
        <div class="kf-policy-section">
          <div class="kf-section-header">
            <span class="material-icons-outlined">alt_route</span>
            <strong>Declared Service Endpoints, Operation Samples & Testing</strong>
          </div>
          <p class="kf-section-sub">
            Configure request/response examples and run live tests per endpoint and HTTP method.
          </p>

          <label class="kf-check-label kf-sandbox-toggle">
            <input type="checkbox" formControlName="isSandbox" />
            <span>Designate as Test / Sandbox service (enables confirmed POST / PUT / DELETE endpoint testing)</span>
          </label>

          <div class="kf-endpoints-list">
            @for (ep of declaredEndpoints; track ep.endpoint; let i = $index) {
              <div class="kf-endpoint-group">
                <div class="kf-endpoint-group__head">
                  <code class="kf-ep-path">{{ ep.endpoint }}</code>
                  <button mat-icon-button type="button" color="warn" (click)="removeEndpoint(i)" aria-label="Remove endpoint path">
                    <mat-icon>delete_outline</mat-icon>
                  </button>
                </div>

                @for (method of ep.methods; track method) {
                  <div class="kf-op-block">
                    <div class="kf-op-row">
                      <span class="kf-ep-method-badge">{{ method }}</span>
                      <code class="kf-op-route">{{ ep.endpoint }}</code>

                      @if (hasOperationSamples(ep, method)) {
                        <span class="kf-op-configured-dot">Configured</span>
                      }

                      <div class="kf-op-actions">
                        <button
                          mat-stroked-button
                          type="button"
                          class="kf-op-btn"
                          (click)="toggleOperationEditor(ep.endpoint, method)"
                        >
                          {{ isOperationExpanded(ep.endpoint, method) ? 'Hide Examples' : 'Examples' }}
                        </button>

                        <button
                          mat-stroked-button
                          type="button"
                          class="kf-op-btn"
                          [disabled]="testingOperationKey() === getOpKey(ep.endpoint, method) || !form.controls.endpointUrl.value"
                          (click)="runEndpointTest(ep, method)"
                        >
                          @if (testingOperationKey() === getOpKey(ep.endpoint, method)) {
                            <mat-spinner diameter="14"></mat-spinner>
                            <span>Testing...</span>
                          } @else {
                            <span>Test Endpoint</span>
                          }
                        </button>

                        <button
                          mat-icon-button
                          type="button"
                          class="kf-op-remove-btn"
                          (click)="removeOperation(i, method)"
                          aria-label="Remove method"
                        >
                          <mat-icon>close</mat-icon>
                        </button>
                      </div>
                    </div>

                    @if (isOperationExpanded(ep.endpoint, method)) {
                      <div class="kf-op-editor">
                        <div class="kf-op-field">
                          <label class="kf-op-label">
                            Sample Request Payload (JSON)
                            @if (method === 'GET' || method === 'DELETE') {
                              <span class="kf-op-opt">(Optional for {{ method }})</span>
                            }
                          </label>
                          <textarea
                            rows="3"
                            class="kf-op-textarea kf-code-font"
                            [ngModel]="getOperationConfig(ep, method).samplePayload || ''"
                            (ngModelChange)="updateOperationField(ep, method, 'samplePayload', $event)"
                            [ngModelOptions]="{standalone: true}"
                            placeholder='{"title": "Sample request"}'
                          ></textarea>
                          @if (!isValidOptionalJson(getOperationConfig(ep, method).samplePayload)) {
                            <span class="kf-op-err">Invalid JSON format</span>
                          }
                        </div>

                        <div class="kf-op-split">
                          <div class="kf-op-status-col">
                            <label class="kf-op-label">Success HTTP Status</label>
                            <input
                              type="number"
                              min="200"
                              max="299"
                              class="kf-small-input"
                              [ngModel]="getOperationConfig(ep, method).successStatusCode ?? (method === 'POST' ? 201 : 200)"
                              (ngModelChange)="updateOperationField(ep, method, 'successStatusCode', $event)"
                              [ngModelOptions]="{standalone: true}"
                            />
                          </div>
                          <div class="kf-op-json-col">
                            <label class="kf-op-label">Sample Success Response (JSON)</label>
                            <textarea
                              rows="3"
                              class="kf-op-textarea kf-code-font"
                              [ngModel]="getOperationConfig(ep, method).sampleResponse || ''"
                              (ngModelChange)="updateOperationField(ep, method, 'sampleResponse', $event)"
                              [ngModelOptions]="{standalone: true}"
                              placeholder='{"id": 1, "status": "ok"}'
                            ></textarea>
                            @if (!isValidOptionalJson(getOperationConfig(ep, method).sampleResponse)) {
                              <span class="kf-op-err">Invalid JSON format</span>
                            }
                          </div>
                        </div>

                        <div class="kf-op-split">
                          <div class="kf-op-status-col">
                            <label class="kf-op-label">Error HTTP Status</label>
                            <input
                              type="number"
                              min="400"
                              max="599"
                              class="kf-small-input"
                              [ngModel]="getOperationConfig(ep, method).errorStatusCode ?? 400"
                              (ngModelChange)="updateOperationField(ep, method, 'errorStatusCode', $event)"
                              [ngModelOptions]="{standalone: true}"
                            />
                          </div>
                          <div class="kf-op-json-col">
                            <label class="kf-op-label">Sample Error Response (JSON)</label>
                            <textarea
                              rows="2"
                              class="kf-op-textarea kf-code-font"
                              [ngModel]="getOperationConfig(ep, method).sampleErrorResponse || ''"
                              (ngModelChange)="updateOperationField(ep, method, 'sampleErrorResponse', $event)"
                              [ngModelOptions]="{standalone: true}"
                              placeholder='{"error": "bad_request", "message": "Validation failed"}'
                            ></textarea>
                            @if (!isValidOptionalJson(getOperationConfig(ep, method).sampleErrorResponse)) {
                              <span class="kf-op-err">Invalid JSON format</span>
                            }
                          </div>
                        </div>
                      </div>
                    }

                    @if (endpointTestResults()[getOpKey(ep.endpoint, method)]; as res) {
                      <div
                        class="kf-conn-result kf-op-test-res"
                        [class.kf-conn-result--ok]="res.success"
                        [class.kf-conn-result--err]="!res.success"
                      >
                        <div class="kf-conn-result__top">
                          <strong>{{ res.success ? 'Success' : 'Failed' }} · {{ res.method }}</strong>
                          <div class="kf-conn-meta">
                            @if (res.statusCode) {
                              <span>HTTP {{ res.statusCode }}</span>
                            }
                            <span>{{ res.latencyMs }} ms</span>
                          </div>
                        </div>
                        <div class="kf-conn-msg">{{ res.message }}</div>
                        <div class="kf-conn-url"><code>{{ res.testedUrl }}</code></div>
                        @if (res.responseBody) {
                          <pre class="kf-op-res-body"><code>{{ res.responseBody }}</code></pre>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
            }
          </div>

          <div class="kf-add-ep-row">
            <input
              type="text"
              class="kf-small-input"
              [(ngModel)]="newEndpointPath"
              [ngModelOptions]="{standalone: true}"
              placeholder="/posts"
            />
            <select class="kf-small-select" [(ngModel)]="newEndpointMethod" [ngModelOptions]="{standalone: true}">
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="DELETE">DELETE</option>
              <option value="GET,POST">GET & POST</option>
            </select>
            <button mat-stroked-button type="button" (click)="addEndpoint()">
              <mat-icon>add</mat-icon>
              <span>Add Endpoint</span>
            </button>
          </div>
        </div>

        <div class="kf-form-row">
          <mat-form-field appearance="outline" class="kf-half-width">
            <mat-label>Default Rate Limit (req/min)</mat-label>
            <input matInput type="number" formControlName="rateLimitPerMinute" />
          </mat-form-field>

          <mat-form-field appearance="outline" class="kf-half-width">
            <mat-label>Pricing Tier</mat-label>
            <mat-select formControlName="pricingTier" (selectionChange)="onPricingTierChange($event.value)">
              <mat-option value="Free / Community">Free / Community</mat-option>
              <mat-option value="Pro / Usage-Based">Pro / Usage-Based</mat-option>
              <mat-option value="Enterprise">Enterprise</mat-option>
            </mat-select>
          </mat-form-field>
        </div>

        @if (isPaidTier()) {
          <div class="kf-policy-section">
            <div class="kf-section-header">
              <span class="material-icons-outlined">payments</span>
              <strong>Paid Tier Billing Rate</strong>
            </div>
            <p class="kf-section-sub">Specify the standard charge and billing unit for this service.</p>

            <div class="kf-form-row">
              <mat-form-field appearance="outline" class="kf-half-width">
                <mat-label>Price (USD)</mat-label>
                <span matTextPrefix>$&nbsp;</span>
                <input
                  matInput
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  formControlName="pricePerUnitUsd"
                  placeholder="0.002"
                />
                @if (form.controls.pricePerUnitUsd.hasError('required') && form.controls.pricePerUnitUsd.touched) {
                  <mat-error>Charge amount is required for paid tiers</mat-error>
                }
                @if (form.controls.pricePerUnitUsd.hasError('min') && form.controls.pricePerUnitUsd.touched) {
                  <mat-error>Amount must be greater than $0</mat-error>
                }
              </mat-form-field>

              <mat-form-field appearance="outline" class="kf-half-width">
                <mat-label>Billing Unit</mat-label>
                <mat-select formControlName="billingUnit">
                  <mat-option value="PER_REQUEST">Per Request</mat-option>
                  <mat-option value="PER_1K_REQUESTS">Per 1K Requests</mat-option>
                  <mat-option value="PER_1K_TOKENS">Per 1K Tokens</mat-option>
                  <mat-option value="MONTHLY">Per Month (Flat)</mat-option>
                </mat-select>
              </mat-form-field>
            </div>
          </div>
        }

        <!-- Sample Payloads & Responses -->
        <div class="kf-policy-section">
          <div class="kf-section-header">
            <span class="material-icons-outlined">data_object</span>
            <strong>Sample Request & Response Examples (JSON)</strong>
          </div>
          <p class="kf-section-sub">
            Displayed to developers on service documentation and the API Testing Console.
          </p>

          <mat-form-field appearance="outline" class="kf-full-width">
            <mat-label>Sample Request Payload (JSON)</mat-label>
            <textarea
              matInput
              rows="3"
              formControlName="samplePayload"
              placeholder='{"prompt": "Generate summary..."}'
              class="kf-code-font"
            ></textarea>
            @if (form.controls.samplePayload.hasError('invalidJson') && form.controls.samplePayload.touched) {
              <mat-error>Must be valid JSON</mat-error>
            }
          </mat-form-field>

          <mat-form-field appearance="outline" class="kf-full-width">
            <mat-label>Sample Success Response (JSON)</mat-label>
            <textarea
              matInput
              rows="3"
              formControlName="sampleResponse"
              placeholder='{"id": "resp_123", "status": "ok", "output": "..."}'
              class="kf-code-font"
            ></textarea>
            @if (form.controls.sampleResponse.hasError('invalidJson') && form.controls.sampleResponse.touched) {
              <mat-error>Must be valid JSON</mat-error>
            }
          </mat-form-field>

          <div class="kf-form-row">
            <mat-form-field appearance="outline" style="width: 170px;">
              <mat-label>Error HTTP Status</mat-label>
              <input matInput type="number" min="400" max="599" formControlName="sampleErrorStatusCode" placeholder="400" />
              @if ((form.controls.sampleErrorStatusCode.hasError('min') || form.controls.sampleErrorStatusCode.hasError('max')) && form.controls.sampleErrorStatusCode.touched) {
                <mat-error>Enter 400–599</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline" style="flex: 1;">
              <mat-label>Sample Error Response (JSON)</mat-label>
              <textarea
                matInput
                rows="2"
                formControlName="sampleErrorResponse"
                placeholder='{"error": "invalid_input", "message": "Prompt is missing"}'
                class="kf-code-font"
              ></textarea>
              @if (form.controls.sampleErrorResponse.hasError('invalidJson') && form.controls.sampleErrorResponse.touched) {
                <mat-error>Must be valid JSON</mat-error>
              }
            </mat-form-field>
          </div>
        </div>

        <div class="kf-policy-section">
          <div class="kf-section-header">
            <span class="material-icons-outlined">gavel</span>
            <strong>Provider Security Policy Ceiling</strong>
          </div>
          <p class="kf-section-sub">Defines the maximum limits developers can request for this service.</p>

          <div class="kf-form-row">
            <mat-form-field appearance="outline" class="kf-half-width">
              <mat-label>Max Rate Limit Ceiling (req/min)</mat-label>
              <input matInput type="number" formControlName="maxRateLimit" />
            </mat-form-field>

            <mat-form-field appearance="outline" class="kf-half-width">
              <mat-label>Maximum Expiry Window (Days)</mat-label>
              <input matInput type="number" formControlName="maxExpiryDays" />
            </mat-form-field>
          </div>

          <div class="kf-checkboxes-row">
            <label class="kf-check-label">
              <input type="checkbox" formControlName="allowNeverExpires" />
              <span>Allow Non-Expiring Keys ("Never")</span>
            </label>

            <label class="kf-check-label">
              <input type="checkbox" formControlName="requireIpAllowlistForProduction" />
              <span>Mandate Specific IP Allowlist for Production</span>
            </label>
          </div>
        </div>

        <mat-form-field appearance="outline" class="kf-full-width">
          <mat-label>Documentation / Markdown Notes</mat-label>
          <textarea
            matInput
            rows="2"
            formControlName="documentation"
            placeholder="Additional usage details or headers requirements..."
          ></textarea>
        </mat-form-field>
      </mat-dialog-content>

      <mat-dialog-actions align="end" class="kf-dialog-actions">
        <button mat-button type="button" mat-dialog-close>Cancel</button>

        @if (!isEditMode || existingStatus === 'DRAFT') {
          <button
            mat-stroked-button
            type="button"
            [disabled]="form.invalid || loading()"
            (click)="submitWithStatus('DRAFT')"
          >
            Save as Draft
          </button>
          <button
            mat-flat-button
            color="primary"
            type="button"
            [disabled]="form.invalid || loading()"
            (click)="submitWithStatus('PUBLISHED')"
          >
            @if (loading()) {
              <mat-spinner diameter="18"></mat-spinner>
            } @else {
              Publish Service
            }
          </button>
        } @else {
          <button
            mat-flat-button
            color="primary"
            type="submit"
            [disabled]="form.invalid || loading()"
          >
            @if (loading()) {
              <mat-spinner diameter="18"></mat-spinner>
            } @else {
              Save Changes
            }
          </button>
        }
      </mat-dialog-actions>
    </form>
  `,
  styles: [`
    .kf-dialog-header-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 16px 24px 0 24px;
      gap: 12px;
      flex-wrap: wrap;
    }

    .kf-dialog-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 19px;
      margin: 0 !important;
      padding: 0 !important;
      color: #18181b;
    }

    .kf-dialog-title span {
      color: #18181b;
    }

    .kf-btn-openapi {
      height: 34px;
      font-size: 12.5px;
    }

    .kf-dialog-content {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 560px;
      max-width: 680px;
      padding-top: 14px !important;
    }

    .kf-full-width {
      width: 100%;
    }

    .kf-form-row {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
    }

    .kf-half-width {
      flex: 1;
      min-width: 180px;
    }

    .kf-endpoint-check-box {
      background: #fafafa;
      border: 1px solid #e4e4e7;
      border-radius: 6px;
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .kf-url-test-row {
      display: flex;
      gap: 10px;
      align-items: flex-start;
    }

    .kf-url-field {
      flex: 1;
    }

    .kf-test-conn-btn {
      height: 52px;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .kf-conn-result {
      border-radius: 6px;
      padding: 10px 12px;
      font-size: 12.5px;
      border: 1px solid;
    }

    .kf-conn-result--ok {
      background: #f0fdf4;
      border-color: #bbf7d0;
      color: #166534;
    }

    .kf-conn-result--err {
      background: #fef2f2;
      border-color: #fecaca;
      color: #991b1b;
    }

    .kf-conn-result__top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 4px;
    }

    .kf-conn-meta {
      display: flex;
      gap: 10px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11.5px;
    }

    .kf-conn-msg {
      margin-bottom: 3px;
    }

    .kf-conn-url code {
      font-size: 11px;
      opacity: 0.85;
      word-break: break-all;
    }

    .kf-code-font {
      font-family: 'JetBrains Mono', monospace;
      font-size: 12.5px;
    }

    .kf-policy-section {
      background: #fafafa;
      border: 1px solid #e4e4e7;
      border-radius: 6px;
      padding: 14px;
    }

    .kf-section-header {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13.5px;
      color: #18181b;
      margin-bottom: 4px;
    }

    .kf-section-header span {
      font-size: 18px;
      color: #52525b;
    }

    .kf-section-sub {
      font-size: 12px;
      color: #71717a;
      margin: 0 0 10px 0;
    }

    .kf-endpoints-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-bottom: 10px;
    }

    .kf-endpoint-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: #ffffff;
      border: 1px solid #e4e4e7;
      padding: 4px 10px;
      border-radius: 6px;
    }

    .kf-ep-method-badge {
      font-size: 11px;
      font-weight: 600;
      color: #18181b;
      background: #f4f4f5;
      padding: 2px 6px;
      border-radius: 4px;
    }

    .kf-ep-path {
      font-size: 12.5px;
      color: #0f172a;
      flex: 1;
      margin-left: 10px;
    }

    .kf-add-ep-row {
      display: flex;
      gap: 8px;
      align-items: center;
    }

    .kf-small-input {
      flex: 1;
      height: 34px;
      padding: 0 8px;
      font-size: 12.5px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
    }

    .kf-small-select {
      height: 34px;
      padding: 0 8px;
      font-size: 12.5px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      background: #fff;
    }

    .kf-checkboxes-row {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-top: 6px;
    }

    .kf-check-label {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: #334155;
      cursor: pointer;
    }

    .kf-dialog-actions {
      padding: 12px 24px;
      gap: 8px;
    }

    .kf-sandbox-toggle {
      margin-bottom: 10px;
      font-size: 12.5px;
    }

    .kf-endpoint-group {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 6px;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .kf-endpoint-group__head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid #f4f4f5;
      padding-bottom: 4px;
    }

    .kf-op-block {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-left: 4px;
    }

    .kf-op-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .kf-op-route {
      font-size: 12px;
      color: #52525b;
      flex: 1;
      min-width: 100px;
    }

    .kf-op-configured-dot {
      font-size: 10.5px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 4px;
      background: #f0fdf4;
      color: #166534;
      border: 1px solid #bbf7d0;
    }

    .kf-op-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .kf-op-btn {
      height: 28px !important;
      font-size: 11.5px !important;
      padding: 0 10px !important;
      min-width: auto !important;
    }

    .kf-op-remove-btn {
      width: 28px !important;
      height: 28px !important;
      color: #71717a;
    }

    .kf-op-editor {
      background: #fafafa;
      border: 1px solid #e4e4e7;
      border-radius: 6px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .kf-op-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .kf-op-label {
      font-size: 11.5px;
      font-weight: 600;
      color: #3f3f46;
    }

    .kf-op-opt {
      font-weight: 400;
      color: #71717a;
    }

    .kf-op-textarea {
      width: 100%;
      padding: 7px 9px;
      border: 1px solid #d4d4d8;
      border-radius: 6px;
      background: #ffffff;
      font-size: 12px;
      line-height: 1.45;
      resize: vertical;
    }

    .kf-op-split {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
    }

    .kf-op-status-col {
      width: 130px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .kf-op-json-col {
      flex: 1;
      min-width: 220px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .kf-op-err {
      font-size: 11px;
      color: #dc2626;
      font-weight: 500;
    }

    .kf-op-test-res {
      margin-top: 2px;
    }

    .kf-op-res-body {
      margin: 6px 0 0 0;
      padding: 8px;
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 4px;
      font-size: 11px;
      line-height: 1.45;
      max-height: 150px;
      overflow-y: auto;
      white-space: pre-wrap;
      word-break: break-word;
      color: #18181b;
    }
  `],
})
export class PublishServiceDialogComponent {
  private readonly fb = inject(FormBuilder);
  private readonly dialogRef = inject(MatDialogRef<PublishServiceDialogComponent>);
  private readonly marketplaceService = inject(MarketplaceService);
  private readonly snackBar = inject(MatSnackBar);

  readonly isEditMode: boolean;
  readonly existingServiceId?: string;
  readonly existingStatus: ServiceStatus;
  readonly hasExistingCredentials: boolean;

  loading = signal(false);
  importingSpec = signal(false);
  testingConnection = signal(false);
  connectionResult = signal<TestConnectionResponse | null>(null);
  testingOperationKey = signal<string | null>(null);
  endpointTestResults = signal<Record<string, TestEndpointResponse>>({});
  expandedOperations = signal<Record<string, boolean>>({});

  newEndpointPath = '';
  newEndpointMethod = 'POST';
  probeMethod: 'GET' | 'HEAD' = 'GET';

  declaredEndpoints: DeclaredEndpointPermission[] = [
    { endpoint: '/chat/completions', methods: ['POST'] },
    { endpoint: '/embeddings', methods: ['POST'] },
    { endpoint: '/models', methods: ['GET'] },
  ];

  form = this.fb.nonNullable.group({
    name: ['', [Validators.required]],
    category: ['AI_LLM' as ServiceCategory, [Validators.required]],
    endpointUrl: ['', [Validators.required, httpUrlValidator]],
    healthCheckPath: [''],
    upstreamAuthType: ['NONE' as UpstreamAuthType, [Validators.required]],
    upstreamHeaderName: ['X-API-Key'],
    upstreamSecret: [''],
    description: ['', [Validators.required]],
    rateLimitPerMinute: [60],
    pricingTier: ['Free / Community', [Validators.required]],
    billingUnit: ['PER_REQUEST'],
    pricePerUnitUsd: [null as number | null],
    defaultRateLimit: [60],
    maxRateLimit: [500],
    maxExpiryDays: [365],
    allowNeverExpires: [false],
    requireIpAllowlistForProduction: [false],
    allowedScopes: ['READ_ANALYTICS,READ_PROJECTS,WRITE_PROJECTS'],
    samplePayload: ['{\n  "prompt": "Hello world"\n}', [optionalJsonValidator]],
    sampleResponse: ['', [optionalJsonValidator]],
    sampleErrorStatusCode: [400 as number | null, [Validators.min(400), Validators.max(599)]],
    sampleErrorResponse: ['', [optionalJsonValidator]],
    documentation: [''],
    isSandbox: [false],
  });

  constructor(@Optional() @Inject(MAT_DIALOG_DATA) data?: PublishServiceDialogData) {
    const svc = data?.service;
    this.isEditMode = !!svc;
    this.existingServiceId = svc?.id;
    this.existingStatus = svc?.status ?? 'PUBLISHED';
    this.hasExistingCredentials = !!svc?.hasUpstreamCredentials;

    if (svc) {
      this.form.patchValue({
        name: svc.name,
        category: svc.category,
        endpointUrl: svc.endpointUrl,
        healthCheckPath: svc.healthCheckPath || '',
        upstreamAuthType: svc.upstreamAuthType || 'NONE',
        upstreamHeaderName: svc.upstreamHeaderName || 'X-API-Key',
        upstreamSecret: '',
        description: svc.description,
        rateLimitPerMinute: svc.rateLimitPerMinute,
        pricingTier: (svc.pricingTier || 'Free / Community').trim(),
        billingUnit: svc.billingUnit || 'PER_REQUEST',
        pricePerUnitUsd: svc.pricePerUnitUsd ?? null,
        defaultRateLimit: svc.defaultRateLimit || svc.rateLimitPerMinute,
        maxRateLimit: svc.maxRateLimit || 500,
        maxExpiryDays: svc.maxExpiryDays ?? 365,
        allowNeverExpires: !!svc.allowNeverExpires,
        requireIpAllowlistForProduction: !!svc.requireIpAllowlistForProduction,
        allowedScopes: svc.allowedScopes || 'READ_ANALYTICS,READ_PROJECTS,WRITE_PROJECTS',
        samplePayload: svc.samplePayload || '',
        sampleResponse: svc.sampleResponse || '',
        sampleErrorStatusCode: svc.sampleErrorStatusCode ?? 400,
        sampleErrorResponse: svc.sampleErrorResponse || '',
        documentation: svc.documentation || '',
        isSandbox: !!svc.isSandbox,
      });

      if (svc.declaredEndpoints && svc.declaredEndpoints.length > 0) {
        this.declaredEndpoints = svc.declaredEndpoints.map((ep) => ({
          endpoint: ep.endpoint,
          methods: [...(ep.methods || [])],
          operationConfigs: ep.operationConfigs ? this.cloneOperationConfigs(ep.operationConfigs) : undefined,
        }));
      }

      this.onPricingTierChange((svc.pricingTier || 'Free / Community').trim());
      this.onUpstreamAuthChange(svc.upstreamAuthType || 'NONE');
    }
  }

  isPaidTier(): boolean {
    return this.form.controls.pricingTier.value !== 'Free / Community';
  }

  onPricingTierChange(tier: string): void {
    const priceCtrl = this.form.controls.pricePerUnitUsd;
    const unitCtrl = this.form.controls.billingUnit;
    if (tier !== 'Free / Community') {
      priceCtrl.setValidators([Validators.required, Validators.min(0.00001)]);
      unitCtrl.setValidators([Validators.required]);
      if (!unitCtrl.value) {
        unitCtrl.setValue('PER_REQUEST');
      }
    } else {
      priceCtrl.clearValidators();
      unitCtrl.clearValidators();
      priceCtrl.setValue(null);
    }
    priceCtrl.updateValueAndValidity();
    unitCtrl.updateValueAndValidity();
  }

  onUpstreamAuthChange(authType: UpstreamAuthType): void {
    const headerCtrl = this.form.controls.upstreamHeaderName;
    const secretCtrl = this.form.controls.upstreamSecret;

    headerCtrl.clearValidators();
    secretCtrl.clearValidators();

    if (authType === 'API_KEY') {
      headerCtrl.setValidators([Validators.required]);
      if (!headerCtrl.value) {
        headerCtrl.setValue('X-API-Key');
      }
      if (!this.hasExistingCredentials) {
        secretCtrl.setValidators([Validators.required]);
      }
    } else if (authType === 'BEARER_TOKEN') {
      if (!this.hasExistingCredentials) {
        secretCtrl.setValidators([Validators.required]);
      }
    } else {
      secretCtrl.setValue('');
    }

    headerCtrl.updateValueAndValidity();
    secretCtrl.updateValueAndValidity();
  }

  onOpenApiFileSelected(event: Event, inputEl: HTMLInputElement): void {
    const files = (event.target as HTMLInputElement).files;
    if (!files || files.length === 0) return;
    const file = files[0];
    inputEl.value = '';

    this.importingSpec.set(true);
    this.marketplaceService.importOpenApi(file).subscribe({
      next: (imported) => {
        this.importingSpec.set(false);
        this.form.patchValue({
          name: imported.name || this.form.controls.name.value,
          description: imported.description || this.form.controls.description.value,
          endpointUrl: imported.endpointUrl || this.form.controls.endpointUrl.value,
          samplePayload: imported.samplePayload || this.form.controls.samplePayload.value,
          sampleResponse: imported.sampleResponse || this.form.controls.sampleResponse.value,
        });
        if (imported.declaredEndpoints && imported.declaredEndpoints.length > 0) {
          this.declaredEndpoints = imported.declaredEndpoints.map((ep) => ({
            endpoint: ep.endpoint,
            methods: [...(ep.methods || [])],
            operationConfigs: ep.operationConfigs ? this.cloneOperationConfigs(ep.operationConfigs) : undefined,
          }));
        }
        this.snackBar.open(
          `Imported OpenAPI spec (${this.declaredEndpoints.length} route${this.declaredEndpoints.length === 1 ? '' : 's'}). Review and save below.`,
          'Dismiss',
          { duration: 4000 }
        );
      },
      error: (err) => {
        this.importingSpec.set(false);
        this.snackBar.open(err.error?.message || 'Failed to parse OpenAPI file.', 'Dismiss', { duration: 4000 });
      },
    });
  }

  runConnectionTest(): void {
    const endpointCtrl = this.form.controls.endpointUrl;
    if (endpointCtrl.invalid || !endpointCtrl.value.trim()) {
      endpointCtrl.markAsTouched();
      return;
    }

    this.testingConnection.set(true);
    this.connectionResult.set(null);

    const raw = this.form.getRawValue();
    this.marketplaceService
      .testConnection({
        serviceId: this.existingServiceId,
        endpointUrl: raw.endpointUrl.trim(),
        healthCheckPath: raw.healthCheckPath.trim() || undefined,
        method: this.probeMethod,
        upstreamAuthType: raw.upstreamAuthType,
        upstreamHeaderName: raw.upstreamAuthType === 'API_KEY' ? raw.upstreamHeaderName.trim() : undefined,
        upstreamSecret: raw.upstreamSecret.trim() || undefined,
      })
      .subscribe({
        next: (res) => {
          this.testingConnection.set(false);
          this.connectionResult.set(res);
        },
        error: (err) => {
          this.testingConnection.set(false);
          this.connectionResult.set({
            connected: false,
            latencyMs: 0,
            testedUrl: raw.endpointUrl.trim(),
            message: err.error?.message || 'Connection test blocked or failed.',
          });
        },
      });
  }

  onCategoryChange(cat: ServiceCategory): void {
    if (this.isEditMode) return;
    switch (cat) {
      case 'AI_LLM':
        this.declaredEndpoints = [
          { endpoint: '/chat/completions', methods: ['POST'] },
          { endpoint: '/embeddings', methods: ['POST'] },
          { endpoint: '/models', methods: ['GET'] },
        ];
        break;
      case 'SPEECH':
        this.declaredEndpoints = [
          { endpoint: '/audio/transcriptions', methods: ['POST'] },
          { endpoint: '/audio/speech', methods: ['POST'] },
        ];
        break;
      case 'COMPUTER_VISION':
        this.declaredEndpoints = [
          { endpoint: '/vision/detect', methods: ['POST'] },
          { endpoint: '/vision/ocr', methods: ['POST'] },
        ];
        break;
      case 'NLP':
        this.declaredEndpoints = [
          { endpoint: '/nlp/sentiment', methods: ['POST'] },
          { endpoint: '/nlp/entities', methods: ['POST'] },
        ];
        break;
      default:
        this.declaredEndpoints = [
          { endpoint: '/resources', methods: ['GET', 'POST'] },
          { endpoint: '/health', methods: ['GET'] },
        ];
        break;
    }
  }

  addEndpoint(): void {
    if (!this.newEndpointPath.trim()) return;
    let path = this.newEndpointPath.trim();
    if (!path.startsWith('/')) path = '/' + path;
    const methods = (this.newEndpointMethod.includes(',')
      ? this.newEndpointMethod.split(',')
      : [this.newEndpointMethod]
    ).map((m) => m.trim().toUpperCase());

    const existing = this.declaredEndpoints.find((e) => e.endpoint.toLowerCase() === path.toLowerCase());
    if (existing) {
      for (const m of methods) {
        if (!existing.methods.includes(m)) {
          existing.methods.push(m);
        }
      }
    } else {
      this.declaredEndpoints.push({
        endpoint: path,
        methods,
      });
    }
    this.newEndpointPath = '';
  }

  removeEndpoint(index: number): void {
    this.declaredEndpoints.splice(index, 1);
  }

  removeOperation(epIndex: number, method: string): void {
    const ep = this.declaredEndpoints[epIndex];
    if (!ep) return;
    ep.methods = ep.methods.filter((m) => m !== method);
    if (ep.operationConfigs) {
      delete ep.operationConfigs[method];
    }
    if (ep.methods.length === 0) {
      this.declaredEndpoints.splice(epIndex, 1);
    }
  }

  getOpKey(endpoint: string, method: string): string {
    return `${endpoint}::${method.toUpperCase()}`;
  }

  isOperationExpanded(endpoint: string, method: string): boolean {
    return !!this.expandedOperations()[this.getOpKey(endpoint, method)];
  }

  toggleOperationEditor(endpoint: string, method: string): void {
    const key = this.getOpKey(endpoint, method);
    this.expandedOperations.update((map) => ({ ...map, [key]: !map[key] }));
  }

  getOperationConfig(ep: DeclaredEndpointPermission, method: string): EndpointOperationConfig {
    return ep.operationConfigs?.[method.toUpperCase()] ?? {};
  }

  hasOperationSamples(ep: DeclaredEndpointPermission, method: string): boolean {
    const cfg = ep.operationConfigs?.[method.toUpperCase()];
    if (!cfg) return false;
    return !!(cfg.samplePayload?.trim() || cfg.sampleResponse?.trim() || cfg.sampleErrorResponse?.trim());
  }

  updateOperationField(
    ep: DeclaredEndpointPermission,
    method: string,
    field: keyof EndpointOperationConfig,
    value: any
  ): void {
    if (!ep.operationConfigs) {
      ep.operationConfigs = {};
    }
    const key = method.toUpperCase();
    const current = ep.operationConfigs[key] ? { ...ep.operationConfigs[key] } : {};
    if (field === 'successStatusCode' || field === 'errorStatusCode') {
      const parsed = value === '' || value === null || value === undefined ? undefined : Number(value);
      current[field] = Number.isNaN(parsed as number) ? undefined : parsed;
    } else {
      current[field] = value;
    }
    ep.operationConfigs[key] = current;
  }

  isValidOptionalJson(raw?: string): boolean {
    if (!raw || !raw.trim()) return true;
    try {
      JSON.parse(raw.trim());
      return true;
    } catch {
      return false;
    }
  }

  runEndpointTest(ep: DeclaredEndpointPermission, method: string): void {
    const endpointCtrl = this.form.controls.endpointUrl;
    if (endpointCtrl.invalid || !endpointCtrl.value.trim()) {
      endpointCtrl.markAsTouched();
      this.snackBar.open('Enter a valid Base Endpoint URL before testing endpoints.', 'Dismiss', { duration: 3000 });
      return;
    }

    const upperMethod = method.toUpperCase();
    const isMutating = upperMethod === 'POST' || upperMethod === 'PUT' || upperMethod === 'DELETE';
    const raw = this.form.getRawValue();

    if (isMutating && !raw.isSandbox) {
      this.snackBar.open(
        `${upperMethod} testing is restricted to Test / Sandbox services. Check the Sandbox designation above first.`,
        'Dismiss',
        { duration: 4000 }
      );
      return;
    }

    let confirmMutation = false;
    if (isMutating) {
      const confirmed = window.confirm(
        `Confirm Live ${upperMethod} Request\n\nTarget: ${ep.endpoint}\n\nThis will send a real ${upperMethod} HTTP request to your upstream server, which may modify upstream data. Continue?`
      );
      if (!confirmed) {
        return;
      }
      confirmMutation = true;
    }

    const opConfig = this.getOperationConfig(ep, upperMethod);
    const opKey = this.getOpKey(ep.endpoint, upperMethod);
    this.testingOperationKey.set(opKey);

    this.marketplaceService
      .testEndpoint({
        serviceId: this.existingServiceId,
        endpointUrl: raw.endpointUrl.trim(),
        endpointPath: ep.endpoint,
        method: upperMethod,
        samplePayload: (upperMethod === 'POST' || upperMethod === 'PUT') ? (opConfig.samplePayload?.trim() || undefined) : undefined,
        upstreamAuthType: raw.upstreamAuthType,
        upstreamHeaderName: raw.upstreamAuthType === 'API_KEY' ? raw.upstreamHeaderName.trim() : undefined,
        upstreamSecret: raw.upstreamSecret.trim() || undefined,
        isSandbox: raw.isSandbox,
        confirmMutation,
      })
      .subscribe({
        next: (res) => {
          this.testingOperationKey.set(null);
          this.endpointTestResults.update((m) => ({ ...m, [opKey]: res }));
        },
        error: (err) => {
          this.testingOperationKey.set(null);
          this.endpointTestResults.update((m) => ({
            ...m,
            [opKey]: {
              success: false,
              latencyMs: 0,
              method: upperMethod,
              testedUrl: `${raw.endpointUrl.trim()}${ep.endpoint}`,
              responseBody: '',
              truncated: false,
              message: err.error?.message || 'Endpoint test failed or was blocked.',
            },
          }));
        },
      });
  }

  private cloneOperationConfigs(
    configs: Record<string, EndpointOperationConfig>
  ): Record<string, EndpointOperationConfig> {
    const out: Record<string, EndpointOperationConfig> = {};
    for (const [k, v] of Object.entries(configs)) {
      out[k] = { ...v };
    }
    return out;
  }

  private validateOperationConfigs(): string | null {
    for (const ep of this.declaredEndpoints) {
      if (!ep.operationConfigs) continue;
      for (const method of ep.methods) {
        const cfg = ep.operationConfigs[method.toUpperCase()];
        if (!cfg) continue;
        if (!this.isValidOptionalJson(cfg.samplePayload)) {
          return `${method} ${ep.endpoint}: Sample Request Payload is not valid JSON.`;
        }
        if (!this.isValidOptionalJson(cfg.sampleResponse)) {
          return `${method} ${ep.endpoint}: Sample Success Response is not valid JSON.`;
        }
        if (!this.isValidOptionalJson(cfg.sampleErrorResponse)) {
          return `${method} ${ep.endpoint}: Sample Error Response is not valid JSON.`;
        }
        if (cfg.successStatusCode != null && (cfg.successStatusCode < 200 || cfg.successStatusCode > 299)) {
          return `${method} ${ep.endpoint}: Success HTTP status code must be 200–299.`;
        }
        if (cfg.errorStatusCode != null && (cfg.errorStatusCode < 400 || cfg.errorStatusCode > 599)) {
          return `${method} ${ep.endpoint}: Error HTTP status code must be 400–599.`;
        }
      }
    }
    return null;
  }

  submit(): void {
    this.submitWithStatus(this.existingStatus);
  }

  submitWithStatus(targetStatus: ServiceStatus): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const opError = this.validateOperationConfigs();
    if (opError) {
      this.snackBar.open(opError, 'Dismiss', { duration: 4500 });
      return;
    }

    this.loading.set(true);
    const raw = this.form.getRawValue();
    const payload: CreateServiceListingRequest = {
      name: raw.name.trim(),
      category: raw.category,
      description: raw.description.trim(),
      endpointUrl: raw.endpointUrl.trim(),
      healthCheckPath: raw.healthCheckPath.trim() || undefined,
      documentation: raw.documentation.trim() || undefined,
      samplePayload: raw.samplePayload.trim() || undefined,
      sampleResponse: raw.sampleResponse.trim() || undefined,
      sampleErrorResponse: raw.sampleErrorResponse.trim() || undefined,
      sampleErrorStatusCode: raw.sampleErrorResponse.trim() ? (raw.sampleErrorStatusCode ?? 400) : undefined,
      rateLimitPerMinute: raw.rateLimitPerMinute,
      defaultRateLimit: raw.rateLimitPerMinute,
      maxRateLimit: raw.maxRateLimit,
      maxExpiryDays: raw.maxExpiryDays,
      allowNeverExpires: raw.allowNeverExpires,
      requireIpAllowlistForProduction: raw.requireIpAllowlistForProduction,
      allowedScopes: raw.allowedScopes,
      pricingTier: raw.pricingTier,
      billingUnit: raw.pricingTier !== 'Free / Community' ? raw.billingUnit : undefined,
      pricePerUnitUsd: raw.pricingTier !== 'Free / Community' && raw.pricePerUnitUsd !== null ? raw.pricePerUnitUsd : undefined,
      declaredEndpoints: this.declaredEndpoints,
      upstreamAuthType: raw.upstreamAuthType,
      upstreamHeaderName: raw.upstreamAuthType === 'API_KEY' ? raw.upstreamHeaderName.trim() : undefined,
      upstreamSecret: raw.upstreamSecret.trim() || undefined,
      status: targetStatus,
      isSandbox: raw.isSandbox,
    };

    const obs$ = this.existingServiceId
      ? this.marketplaceService.updateService(this.existingServiceId, payload)
      : this.marketplaceService.createService(payload);

    obs$.subscribe({
      next: (saved) => {
        this.loading.set(false);
        const verb = this.existingServiceId
          ? 'Updated'
          : targetStatus === 'DRAFT'
            ? 'Saved draft'
            : 'Published';
        this.snackBar.open(`${verb} '${saved.name}' successfully!`, 'Dismiss', { duration: 3000 });
        this.dialogRef.close(saved);
      },
      error: (err) => {
        this.loading.set(false);
        this.snackBar.open(err.error?.message || 'Failed to save service. Please check your inputs.', 'Dismiss', { duration: 4000 });
      },
    });
  }
}
