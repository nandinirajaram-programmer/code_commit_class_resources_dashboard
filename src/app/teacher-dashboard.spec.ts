import { TestBed } from '@angular/core/testing';
import { unzipSync } from 'fflate';
import { of } from 'rxjs';
import { CognitoAuthService } from './cognito-auth.service';
import { ResourceApiService } from './resource-api.service';
import { TeacherDashboard } from './teacher-dashboard';

describe('TeacherDashboard', () => {
  it('zips multiple selected files before starting the upload', async () => {
    const uploadResource = jasmine.createSpy().and.returnValue(of({}));
    await TestBed.configureTestingModule({
      imports: [TeacherDashboard],
      providers: [
        {
          provide: CognitoAuthService,
          useValue: {
            completeSignIn: async () => undefined,
            getAccessToken: () => 'teacher-token',
          },
        },
        {
          provide: ResourceApiService,
          useValue: {
            getResources: () => of([]),
            uploadResource,
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(TeacherDashboard);
    fixture.detectChanges();
    await fixture.whenStable();

    const component = fixture.componentInstance;
    component.title = 'Class 1 project data';
    component.description = 'Project data for the class';
    component.category = 'Project';
    component.classDate = '2026-12-12';
    component.selectedFiles = [
      new File(['first row'], 'first.csv', { type: 'text/csv' }),
      new File(['second row'], 'second.csv', { type: 'text/csv' }),
    ];

    await component.uploadResource();

    expect(uploadResource).toHaveBeenCalled();
    expect(uploadResource.calls.mostRecent().args[1]).toBe('Project data for the class');
    const uploadedFile = uploadResource.calls.mostRecent().args[4] as File;
    expect(uploadedFile.name).toBe('Class 1 project data.zip');
    expect(uploadedFile.type).toBe('application/zip');

    const zippedFiles = unzipSync(new Uint8Array(await uploadedFile.arrayBuffer()));
    expect(Object.keys(zippedFiles).sort()).toEqual(['first.csv', 'second.csv']);
    expect(new TextDecoder().decode(zippedFiles['first.csv'])).toBe('first row');
    expect(new TextDecoder().decode(zippedFiles['second.csv'])).toBe('second row');
  });
});
