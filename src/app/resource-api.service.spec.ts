import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { ResourceApiService } from './resource-api.service';

describe('ResourceApiService', () => {
  let service: ResourceApiService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ResourceApiService,
      ],
    });
    service = TestBed.inject(ResourceApiService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  it('requests resources with the authenticated user token', async () => {
    const resultPromise = firstValueFrom(service.getResources('student-token'));
    const request = httpTesting.expectOne(
      'https://01vbe2pmx9.execute-api.ap-south-1.amazonaws.com/prod/resources',
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer student-token');
    request.flush([]);

    await expectAsync(resultPromise).toBeResolvedTo([]);
  });

  it('requests a presigned download URL for a resource', async () => {
    const resultPromise = firstValueFrom(
      service.getDownloadUrl('resource 123', 'student-token'),
    );

    const request = httpTesting.expectOne(
      'https://01vbe2pmx9.execute-api.ap-south-1.amazonaws.com/prod/resources/resource%20123/download-url',
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer student-token');
    request.flush({
      url: 'https://bucket.s3.amazonaws.com/resource',
      expiresIn: 300,
    });

    await expectAsync(resultPromise).toBeResolvedTo({
      url: 'https://bucket.s3.amazonaws.com/resource',
      expiresIn: 300,
    });
  });

  it('creates metadata, posts the file to S3, then completes the upload', async () => {
    const file = new File(['csv-data'], 'students.csv', { type: 'text/csv' });
    const resultPromise = firstValueFrom(
      service.uploadResource(
        'Class data',
        'Student data from the lesson',
        'Project',
        '2026-12-12',
        file,
        'teacher-token',
      ),
    );

    const createRequest = httpTesting.expectOne(
      'https://01vbe2pmx9.execute-api.ap-south-1.amazonaws.com/prod/uploads',
    );
    expect(createRequest.request.method).toBe('POST');
    expect(createRequest.request.headers.get('Authorization')).toBe('Bearer teacher-token');
    expect(createRequest.request.body).toEqual({
      title: 'Class data',
      description: 'Student data from the lesson',
      category: 'Project',
      classDate: '2026-12-12',
      filename: 'students.csv',
      contentType: 'text/csv',
      fileSize: file.size,
    });
    createRequest.flush({
      resourceId: 'resource-123',
      upload: {
        url: 'https://bucket.s3.amazonaws.com/',
        fields: { key: 'resources/class/resource-123', 'Content-Type': 'text/csv' },
      },
    });

    const s3Request = httpTesting.expectOne('https://bucket.s3.amazonaws.com/');
    expect(s3Request.request.method).toBe('POST');
    const formData = s3Request.request.body as FormData;
    expect(formData.get('key')).toBe('resources/class/resource-123');
    expect(formData.get('Content-Type')).toBe('text/csv');
    expect((formData.get('file') as File).name).toBe('students.csv');
    s3Request.flush('', { status: 204, statusText: 'No Content' });

    const completeRequest = httpTesting.expectOne(
      'https://01vbe2pmx9.execute-api.ap-south-1.amazonaws.com/prod/resources/resource-123/complete',
    );
    expect(completeRequest.request.method).toBe('POST');
    expect(completeRequest.request.headers.get('Authorization')).toBe('Bearer teacher-token');
    completeRequest.flush({
      key: 'resource-123',
      filename: 'students.csv',
      title: 'Class data',
      description: 'Student data from the lesson',
      category: 'Project',
      class_date: '2026-12-12',
      uploaded_date: '2026-12-30',
    });

    await expectAsync(resultPromise).toBeResolvedTo(
      jasmine.objectContaining({
        key: 'resource-123',
        class_date: '2026-12-12',
        description: 'Student data from the lesson',
      }),
    );
  });
});
