import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CreateServiceListingRequest,
  OpenApiImportResponse,
  ProviderIssuedKey,
  ProviderIssuedKeyInspect,
  ServiceCategory,
  ServiceInvocationResponse,
  ServiceListing,
  ServiceStatus,
  SubscribeServiceRequest,
  TestConnectionRequest,
  TestConnectionResponse,
} from '../models/marketplace.model';
import { ApiKey, ApiKeyCreatedResponse } from '../models/api-key.model';

@Injectable({
  providedIn: 'root',
})
export class MarketplaceService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/marketplace/services`;

  listServices(category?: ServiceCategory, search?: string): Observable<ServiceListing[]> {
    let params = new HttpParams();
    if (category) {
      params = params.set('category', category);
    }
    if (search && search.trim()) {
      params = params.set('search', search.trim());
    }
    return this.http.get<ServiceListing[]>(this.baseUrl, { params });
  }

  getMyServices(): Observable<ServiceListing[]> {
    return this.http.get<ServiceListing[]>(`${this.baseUrl}/mine`);
  }

  getPlayableServices(): Observable<ServiceListing[]> {
    return this.http.get<ServiceListing[]>(`${this.baseUrl}/console`);
  }

  getServiceById(id: string): Observable<ServiceListing> {
    return this.http.get<ServiceListing>(`${this.baseUrl}/${id}`);
  }

  createService(payload: CreateServiceListingRequest): Observable<ServiceListing> {
    return this.http.post<ServiceListing>(this.baseUrl, payload);
  }

  updateService(id: string, payload: CreateServiceListingRequest): Observable<ServiceListing> {
    return this.http.put<ServiceListing>(`${this.baseUrl}/${id}`, payload);
  }

  updateServiceStatus(id: string, status: ServiceStatus): Observable<ServiceListing> {
    return this.http.patch<ServiceListing>(`${this.baseUrl}/${id}/status`, { status });
  }

  importOpenApi(file: File): Observable<OpenApiImportResponse> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<OpenApiImportResponse>(`${this.baseUrl}/import-openapi`, formData);
  }

  testConnection(payload: TestConnectionRequest): Observable<TestConnectionResponse> {
    return this.http.post<TestConnectionResponse>(`${this.baseUrl}/test-connection`, payload);
  }

  deleteService(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  subscribe(serviceId: string, request?: SubscribeServiceRequest): Observable<ApiKeyCreatedResponse> {
    return this.http.post<ApiKeyCreatedResponse>(`${this.baseUrl}/${serviceId}/subscribe`, request || {});
  }

  invokeService(
    serviceId: string,
    apiKey: string,
    payload: any,
    endpoint?: string,
    method = 'POST'
  ): Observable<ServiceInvocationResponse> {
    const payloadStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
    return this.http.post<ServiceInvocationResponse>(
      `${this.baseUrl}/${serviceId}/invoke`,
      { payload: payloadStr, endpoint, method },
      { headers: { 'X-API-Key': apiKey } }
    );
  }

  getMySubscribedKeys(): Observable<ApiKey[]> {
    return this.http.get<ApiKey[]>(`${environment.apiBaseUrl}/marketplace/subscriptions/my-keys`);
  }

  getProviderRateLimitRequests(): Observable<ApiKey[]> {
    return this.http.get<ApiKey[]>(`${environment.apiBaseUrl}/marketplace/provider/rate-limit-requests`);
  }

  getProviderIssuedKeys(): Observable<ProviderIssuedKey[]> {
    return this.http.get<ProviderIssuedKey[]>(`${environment.apiBaseUrl}/marketplace/provider/issued-keys`);
  }

  inspectProviderIssuedKey(apiKeyId: string): Observable<ProviderIssuedKeyInspect> {
    return this.http.get<ProviderIssuedKeyInspect>(
      `${environment.apiBaseUrl}/marketplace/provider/issued-keys/${apiKeyId}/inspect`
    );
  }

  approveRateLimitRequest(keyId: string): Observable<ApiKey> {
    return this.http.post<ApiKey>(`${environment.apiBaseUrl}/marketplace/provider/rate-limit-requests/${keyId}/approve`, {});
  }

  rejectRateLimitRequest(keyId: string): Observable<ApiKey> {
    return this.http.post<ApiKey>(`${environment.apiBaseUrl}/marketplace/provider/rate-limit-requests/${keyId}/reject`, {});
  }
}
