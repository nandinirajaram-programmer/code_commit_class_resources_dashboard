import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Resource } from './resource';
import { ResourceApiService } from './resource-api.service';
import { StudentDashboard } from './student-dashboard';

describe('StudentDashboard', () => {
  it('filters resources by title, filename, category, or class date', async () => {
    await TestBed.configureTestingModule({
      imports: [StudentDashboard],
      providers: [
        {
          provide: ResourceApiService,
          useValue: { getResources: () => of([]) },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(StudentDashboard);
    const component = fixture.componentInstance;
    component.resources = [
      {
        key: 'a',
        filename: 'algebra.pdf',
        title: 'Algebra',
        category: 'Assignment',
        class_date: '2026-12-27',
      },
      { key: 'b', filename: 'notes.pdf', title: 'Lecture notes', category: 'PPT' },
    ] satisfies Resource[];

    component.searchTerm = 'ppt';
    expect(component.filteredResources.map((resource) => resource.key)).toEqual(['b']);

    component.searchTerm = '2026-12-27';
    expect(component.filteredResources.map((resource) => resource.key)).toEqual(['a']);
  });
});
