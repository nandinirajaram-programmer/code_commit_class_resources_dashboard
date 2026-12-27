import { Component, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Resource } from './resource';
import { ResourceApiService } from './resource-api.service';

@Component({
  selector: 'app-teacher-dashboard',
  imports: [FormsModule],
  templateUrl: './teacher-dashboard.html',
  styleUrl: './teacher-dashboard.css',
})
export class TeacherDashboard implements OnInit {
  private readonly resourceApi = inject(ResourceApiService);
  @ViewChild('fileInput') private fileInput?: ElementRef<HTMLInputElement>;

  resources: Resource[] = [];
  title = '';
  category = '';
  selectedFile: File | null = null;
  message = '';
  messageIsError = false;
  isLoading = true;
  isUploading = false;
  loadError = false;

  ngOnInit(): void {
    this.loadResources();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectedFile = input.files?.[0] ?? null;
  }

  uploadResource(): void {
    const title = this.title.trim();
    if (!title || !this.category || !this.selectedFile) {
      this.message = 'Enter a title, choose a category, and select a file.';
      this.messageIsError = true;
      return;
    }

    const formData = new FormData();
    formData.append('title', title);
    formData.append('category', this.category);
    formData.append('file', this.selectedFile);

    this.isUploading = true;
    this.message = '';

    this.resourceApi.uploadResource(formData).subscribe({
      next: () => {
        this.message = 'Resource uploaded successfully.';
        this.messageIsError = false;
        this.resetForm();
        this.isUploading = false;
        this.loadResources();
      },
      error: () => {
        this.message = 'Unable to upload the resource.';
        this.messageIsError = true;
        this.isUploading = false;
      },
    });
  }

  deleteResource(resource: Resource): void {
    if (!resource.key) {
      this.message = 'This resource cannot be deleted because it has no key.';
      this.messageIsError = true;
      return;
    }

    if (!window.confirm('Delete this uploaded resource?')) {
      return;
    }

    this.resourceApi.deleteResource(resource.key).subscribe({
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
    this.isLoading = true;
    this.loadError = false;

    this.resourceApi.getResources().subscribe({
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
    this.category = '';
    this.selectedFile = null;
    if (this.fileInput) {
      this.fileInput.nativeElement.value = '';
    }
  }
}
