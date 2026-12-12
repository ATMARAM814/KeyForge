import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AdminOverview,
  AdminUsageLogItem,
  PlatformUsageSummary,
  UserSummary,
} from '../models/admin.model';
import { ProviderIssuedKey, ServiceListing } from '../models/marketplace.model';

@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/admin`;

  getOverview(): Observable<AdminOverview> {
    return this.http.get<AdminOverview>(`${this.baseUrl}/overview`);
  }

  getPlatformUsageSummary(): Observable<PlatformUsageSummary> {
    return this.http.get<PlatformUsageSummary>(`${this.baseUrl}/platform-usage-summary`);
  }

  getUsers(): Observable<UserSummary[]> {
    return this.http.get<UserSummary[]>(`${this.baseUrl}/users`);
  }

  getServices(): Observable<ServiceListing[]> {
    return this.http.get<ServiceListing[]>(`${this.baseUrl}/services`);
  }

  getKeys(): Observable<ProviderIssuedKey[]> {
    return this.http.get<ProviderIssuedKey[]>(`${this.baseUrl}/keys`);
  }

  revokeKey(apiKeyId: string): Observable<ProviderIssuedKey> {
    return this.http.post<ProviderIssuedKey>(`${this.baseUrl}/keys/${apiKeyId}/revoke`, {});
  }

  getUsageLogs(limit = 150): Observable<AdminUsageLogItem[]> {
    const params = new HttpParams().set('limit', limit);
    return this.http.get<AdminUsageLogItem[]>(`${this.baseUrl}/usage-logs`, { params });
  }
}
