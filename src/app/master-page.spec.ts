import { TestBed } from '@angular/core/testing';
import { CognitoAuthService } from './cognito-auth.service';
import { MasterPage } from './master-page';

describe('MasterPage', () => {
  it('starts student sign-in from the student login button', async () => {
    const beginSignIn = jasmine.createSpy().and.returnValue(Promise.resolve());
    await TestBed.configureTestingModule({
      imports: [MasterPage],
      providers: [
        {
          provide: CognitoAuthService,
          useValue: { beginSignIn },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(MasterPage);
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>;

    buttons[0].click();
    await fixture.whenStable();
    expect(beginSignIn).toHaveBeenCalledOnceWith('student');
  });

  it('starts teacher sign-in from the teacher login button', async () => {
    const beginSignIn = jasmine.createSpy().and.returnValue(Promise.resolve());
    await TestBed.configureTestingModule({
      imports: [MasterPage],
      providers: [
        {
          provide: CognitoAuthService,
          useValue: { beginSignIn },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(MasterPage);
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>;
    buttons[1].click();
    await fixture.whenStable();
    expect(beginSignIn).toHaveBeenCalledOnceWith('teacher');
  });
});
