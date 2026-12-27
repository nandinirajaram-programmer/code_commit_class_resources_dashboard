import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Resource } from './resource';

@Injectable({ providedIn: 'root' })
export class ResourceApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'http://127.0.0.1:8000';

  getResources(): Observable<Resource[]> {
    return this.http.get<Resource[]>(`${this.apiUrl}/resources`);
  }

  uploadResource(formData: FormData): Observable<unknown> {
    return this.http.post(`${this.apiUrl}/upload`, formData);
  }

  deleteResource(key: string): Observable<void> {
    return this.http.delete<void>(
      `${this.apiUrl}/resources/${encodeURIComponent(key)}`,
    );
  }
}
