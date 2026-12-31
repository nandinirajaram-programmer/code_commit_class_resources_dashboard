import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Resource } from './resource';
import { ResourceApiService } from './resource-api.service';

@Component({
  selector: 'app-student-dashboard',
  imports: [FormsModule],
  templateUrl: './student-dashboard.html',
  styleUrl: './student-dashboard.css',
})
export class StudentDashboard implements OnInit {
  private readonly resourceApi = inject(ResourceApiService);

  resources: Resource[] = [];
  searchTerm = '';
  isLoading = true;
  loadError = false;
  downloadError = '';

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
    this.loadResources();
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

  async downloadResource(resource: Resource): Promise<void> {
    this.downloadError = '';
    try {
      const result = await firstValueFrom(this.resourceApi.getDownloadUrl(resource.key));
      window.location.assign(result.url);
    } catch {
      this.downloadError = `Unable to download "${resource.title || resource.filename}".`;
    }
  }
}
