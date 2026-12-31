import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { CognitoAuthService } from './cognito-auth.service';
import { Resource } from './resource';
import { ResourceApiService } from './resource-api.service';
import { StudentDashboard } from './student-dashboard';

describe('StudentDashboard', () => {
  it('signs the student out through Cognito', async () => {
    const signOut = jasmine.createSpy();
    await TestBed.configureTestingModule({
      imports: [StudentDashboard],
      providers: [
        {
          provide: CognitoAuthService,
          useValue: { signOut },
        },
        {
          provide: ResourceApiService,
          useValue: { getResources: () => of([]) },
        },
      ],
    }).compileComponents();

    const component = TestBed.createComponent(StudentDashboard).componentInstance;
    component.signOut();

    expect(signOut).toHaveBeenCalled();
  });

  it('does not load resources until a student is authenticated', async () => {
    const getResources = jasmine.createSpy().and.returnValue(of([]));
    await TestBed.configureTestingModule({
      imports: [StudentDashboard],
      providers: [
        {
          provide: CognitoAuthService,
          useValue: { completeSignIn: async () => false },
        },
        {
          provide: ResourceApiService,
          useValue: { getResources },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(StudentDashboard);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance.isAuthenticated).toBeFalse();
    expect(getResources).not.toHaveBeenCalled();
  });

  it('filters resources by title, filename, category, or class date', async () => {
    await TestBed.configureTestingModule({
      imports: [StudentDashboard],
      providers: [
        {
          provide: CognitoAuthService,
          useValue: { completeSignIn: async () => true },
        },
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
