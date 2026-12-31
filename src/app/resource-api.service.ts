import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, switchMap } from 'rxjs';
import { Resource } from './resource';

interface UploadInstructions {
  url: string;
  fields: Record<string, string>;
}

interface CreateUploadResponse {
  resourceId: string;
  upload: UploadInstructions;
}

@Injectable({ providedIn: 'root' })
export class ResourceApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'https://01vbe2pmx9.execute-api.ap-south-1.amazonaws.com/prod';

  getResources(accessToken: string): Observable<Resource[]> {
    return this.http.get<Resource[]>(`${this.apiUrl}/resources`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  }

  getDownloadUrl(
    key: string,
    accessToken: string,
  ): Observable<{ url: string; expiresIn: number }> {
    return this.http.get<{ url: string; expiresIn: number }>(
      `${this.apiUrl}/resources/${encodeURIComponent(key)}/download-url`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
  }

  uploadResource(
    title: string,
    description: string,
    category: string,
    classDate: string,
    file: File,
    accessToken: string,
  ): Observable<Resource> {
    return this.http
      .post<CreateUploadResponse>(
        `${this.apiUrl}/uploads`,
        {
          title,
          description,
          category,
          classDate,
          filename: file.name,
          contentType: file.type,
          fileSize: file.size,
        },
        { headers: { Authorization: `Bearer ${accessToken}` } },
      )
      .pipe(
        switchMap(({ resourceId, upload }) => {
          const formData = new FormData();
          for (const [key, value] of Object.entries(upload.fields)) {
            formData.append(key, value);
          }
          formData.append('file', file, file.name);
          return this.http
            .post(upload.url, formData, { responseType: 'text' })
            .pipe(
              switchMap(() =>
                this.http.post<Resource>(
                  `${this.apiUrl}/resources/${encodeURIComponent(resourceId)}/complete`,
                  {},
                  { headers: { Authorization: `Bearer ${accessToken}` } },
                ),
              ),
            );
        }),
      );
  }

  deleteResource(key: string, accessToken: string): Observable<void> {
    return this.http.delete<void>(
      `${this.apiUrl}/resources/${encodeURIComponent(key)}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
  }
}
