import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { CognitoAuthService } from './cognito-auth.service';
import { Resource } from './resource';
import { ResourceApiService } from './resource-api.service';

@Component({
  selector: 'app-student-dashboard',
  imports: [FormsModule],
  templateUrl: './student-dashboard.html',
  styleUrl: './student-dashboard.css',
})
export class StudentDashboard implements OnInit {
  private readonly cognitoAuth = inject(CognitoAuthService);
  private readonly resourceApi = inject(ResourceApiService);

  resources: Resource[] = [];
  searchTerm = '';
  isLoading = true;
  loadError = false;
  downloadError = '';
  authError = '';
  isAuthReady = false;
  isAuthenticated = false;

  get filteredResources(): Resource[] {
    const query = this.searchTerm.trim().toLowerCase();
    if (!query) {
      return this.resources;
    }

    return this.resources.filter((resource) =>
      [
        resource.title,
        resource.description,
        resource.filename,
        resource.category,
        resource.class_date,
        resource.uploaded_date,
      ]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLowerCase().includes(query)),
    );
  }

  ngOnInit(): void {
    void this.initialize();
  }

  private async initialize(): Promise<void> {
    try {
      this.isAuthenticated = await this.cognitoAuth.completeSignIn('student');
      if (this.isAuthenticated) {
        this.loadResources();
      }
    } catch (error) {
      this.authError = error instanceof Error ? error.message : 'Unable to sign in.';
    } finally {
      this.isAuthReady = true;
    }
  }

  returnToLogin(): void {
    window.location.assign('/');
  }

  signOut(): void {
    this.cognitoAuth.signOut();
  }

  loadResources(): void {
    const accessToken = this.cognitoAuth.getAccessToken();
    if (!accessToken) {
      this.isAuthenticated = false;
      this.authError = 'Your student session expired. Sign in again to continue.';
      this.isLoading = false;
      return;
    }

    this.isLoading = true;
    this.loadError = false;

    this.resourceApi.getResources(accessToken).subscribe({
      next: (resources) => {
        this.resources = resources;
        this.isLoading = false;
      },
      error: () => {
        this.loadError = true;
        this.isLoading = false;
      },
    });
  }

  async downloadResource(resource: Resource): Promise<void> {
    this.downloadError = '';
    const accessToken = this.cognitoAuth.getAccessToken();
    if (!accessToken) {
      this.isAuthenticated = false;
      this.authError = 'Your student session expired. Sign in again to continue.';
      return;
    }

    try {
      const result = await firstValueFrom(
        this.resourceApi.getDownloadUrl(resource.key, accessToken),
      );
      window.location.assign(result.url);
    } catch {
      this.downloadError = `Unable to download "${resource.title || resource.filename}".`;
    }
  }
}
