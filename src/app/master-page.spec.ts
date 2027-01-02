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

  it('sends a reset code and updates the password with the entered verification code', async () => {
    const requestPasswordReset = jasmine.createSpy().and.resolveTo();
    const confirmPasswordReset = jasmine.createSpy().and.resolveTo();
    await TestBed.configureTestingModule({
      imports: [MasterPage],
      providers: [
        {
          provide: CognitoAuthService,
          useValue: { requestPasswordReset, confirmPasswordReset },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(MasterPage);
    const component = fixture.componentInstance;
    component.showPasswordReset();
    component.resetUsername = ' student@example.com ';
    await component.sendPasswordResetCode();
    expect(requestPasswordReset).toHaveBeenCalledOnceWith('student@example.com');
    expect(component.resetCodeSent).toBeTrue();

    component.resetCode = '123456';
    component.newPassword = 'new-password';
    component.confirmPassword = 'new-password';
    await component.updatePassword();

    expect(confirmPasswordReset).toHaveBeenCalledOnceWith(
      'student@example.com',
      '123456',
      'new-password',
    );
    expect(component.passwordResetComplete).toBeTrue();
  });

  it('does not submit mismatched password confirmation', async () => {
    const confirmPasswordReset = jasmine.createSpy().and.resolveTo();
    await TestBed.configureTestingModule({
      imports: [MasterPage],
      providers: [
        {
          provide: CognitoAuthService,
          useValue: { confirmPasswordReset },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(MasterPage);
    const component = fixture.componentInstance;
    component.newPassword = 'first-password';
    component.confirmPassword = 'different-password';
    await component.updatePassword();

    expect(confirmPasswordReset).not.toHaveBeenCalled();
    expect(component.resetError).toBe('The passwords do not match.');
  });
});
