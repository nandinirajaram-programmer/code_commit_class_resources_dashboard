import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { zipSync } from 'fflate';
import { firstValueFrom } from 'rxjs';
import { CognitoAuthService } from './cognito-auth.service';
import { Resource } from './resource';
import { ResourceApiService } from './resource-api.service';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const CONTENT_TYPES_BY_EXTENSION: Record<string, string> = {
  '.csv': 'text/csv',
  '.pdf': 'application/pdf',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.ipynb': 'application/json',
  '.zip': 'application/zip',
};

@Component({
  selector: 'app-teacher-dashboard',
  imports: [FormsModule],
  templateUrl: './teacher-dashboard.html',
  styleUrl: './teacher-dashboard.css',
})
export class TeacherDashboard implements OnInit {
  private readonly resourceApi = inject(ResourceApiService);
  private readonly cognitoAuth = inject(CognitoAuthService);
  @ViewChild('fileInput') private fileInput?: ElementRef<HTMLInputElement>;

  resources: Resource[] = [];
  title = '';
  description = '';
  category = '';
  classDate = '';
  selectedFiles: File[] = [];
  message = '';
  messageIsError = false;
  isLoading = true;
  isUploading = false;
  loadError = false;
  isAuthReady = false;
  isAuthenticated = false;

  ngOnInit(): void {
    void this.initialize();
  }

  private async initialize(): Promise<void> {
    try {
      this.isAuthenticated = await this.cognitoAuth.completeSignIn('teacher');
    } catch (error) {
      this.message = this.errorMessage(error, 'Unable to complete sign-in.');
      this.messageIsError = true;
    } finally {
      this.isAuthReady = true;
      if (this.isAuthenticated) {
        this.loadResources();
      }
    }
  }

  async signIn(): Promise<void> {
    try {
      await this.cognitoAuth.beginSignIn('teacher');
    } catch (error) {
      this.message = this.errorMessage(error, 'Unable to start sign-in.');
      this.messageIsError = true;
    }
  }

  signOut(): void {
    this.cognitoAuth.signOut();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectedFiles = Array.from(input.files ?? []);
  }

  async uploadResource(): Promise<void> {
    const title = this.title.trim();
    if (!title || !this.category || !this.classDate || !this.selectedFiles.length) {
      this.message = 'Enter a title, choose a category and class date, and select files.';
      this.messageIsError = true;
      return;
    }

    const accessToken = this.cognitoAuth.getAccessToken();
    if (!accessToken) {
      this.isAuthenticated = false;
      this.message = 'Your sign-in has expired. Sign in again to upload.';
      this.messageIsError = true;
      return;
    }

    this.isUploading = true;
    this.message = '';

    try {
      const file = await this.prepareUploadFile(title);
      if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
        throw new Error('The selected file or ZIP must be no larger than 25 MiB.');
      }
      const extension = this.fileExtension(file.name);
      const contentType = CONTENT_TYPES_BY_EXTENSION[extension];
      if (!contentType) {
        throw new Error('Choose a CSV, PDF, PowerPoint, notebook, or ZIP file.');
      }
      const uploadFile =
        file.type === contentType
          ? file
          : new File([file], file.name, { type: contentType, lastModified: file.lastModified });

      await firstValueFrom(
        this.resourceApi.uploadResource(
          title,
          this.description.trim(),
          this.category,
          this.classDate,
          uploadFile,
          accessToken,
        ),
      );
      this.message = 'Resource uploaded successfully.';
      this.messageIsError = false;
      this.resetForm();
      this.loadResources();
    } catch (error) {
      this.message = this.errorMessage(error, 'Unable to upload the resource.');
      this.messageIsError = true;
    } finally {
      this.isUploading = false;
    }
  }

  deleteResource(resource: Resource): void {
    if (!resource.key) {
      this.message = 'This resource cannot be deleted because it has no key.';
      this.messageIsError = true;
      return;
    }

    const accessToken = this.cognitoAuth.getAccessToken();
    if (!accessToken) {
      this.isAuthenticated = false;
      this.message = 'Sign in again before deleting a resource.';
      this.messageIsError = true;
      return;
    }

    if (!window.confirm('Delete this uploaded resource?')) {
      return;
    }

    this.resourceApi.deleteResource(resource.key, accessToken).subscribe({
      next: () => {
        this.message = 'Resource deleted successfully.';
        this.messageIsError = false;
        this.loadResources();
      },
      error: () => {
        this.message = 'Unable to delete the resource.';
        this.messageIsError = true;
      },
    });
  }

  loadResources(): void {
    const accessToken = this.cognitoAuth.getAccessToken();
    if (!accessToken) {
      this.isAuthenticated = false;
      this.loadError = true;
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

  private resetForm(): void {
    this.title = '';
    this.description = '';
    this.category = '';
    this.classDate = '';
    this.selectedFiles = [];
    if (this.fileInput) {
      this.fileInput.nativeElement.value = '';
    }
  }

  private async prepareUploadFile(title: string): Promise<File> {
    if (this.selectedFiles.length === 1) {
      return this.selectedFiles[0];
    }

    const entries: Record<string, Uint8Array> = Object.create(null) as Record<
      string,
      Uint8Array
    >;
    for (const file of this.selectedFiles) {
      if (Object.hasOwn(entries, file.name)) {
        throw new Error(`More than one selected file is named "${file.name}". Rename one and retry.`);
      }
      entries[file.name] = new Uint8Array(await file.arrayBuffer());
    }

    const archive = zipSync(entries);
    const archiveBuffer = new ArrayBuffer(archive.byteLength);
    new Uint8Array(archiveBuffer).set(archive);
    const zipBaseName =
      title.replace(/[^A-Za-z0-9._ -]/g, '_').trim().replace(/^[. ]+|[. ]+$/g, '') ||
      'class-resources';
    const zipName = `${zipBaseName}.zip`;
    return new File([archiveBuffer], zipName, { type: 'application/zip' });
  }

  private fileExtension(filename: string): string {
    return filename.slice(filename.lastIndexOf('.')).toLowerCase();
  }

  private errorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      const message = error.error?.message;
      if (typeof message === 'string') {
        return message;
      }
      if (error.status === 0) {
        return 'Could not reach the API or S3. Check connectivity and upload CORS settings.';
      }
      return `${fallback} (HTTP ${error.status}).`;
    }
    return error instanceof Error ? error.message : fallback;
  }
}
