import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CognitoAuthService, type UserRole } from './cognito-auth.service';

@Component({
  selector: 'app-master-page',
  imports: [FormsModule],
  templateUrl: './master-page.html',
  styleUrl: './master-page.css',
})
export class MasterPage {
  private readonly cognitoAuth = inject(CognitoAuthService);

  loginError = '';
  isSigningIn = false;
  isResettingPassword = false;
  isSendingResetRequest = false;
  resetCodeSent = false;
  passwordResetComplete = false;
  resetUsername = '';
  resetCode = '';
  newPassword = '';
  confirmPassword = '';
  resetError = '';
  resetMessage = '';

  async loginAs(role: UserRole): Promise<void> {
    this.loginError = '';
    this.isSigningIn = true;
    try {
      await this.cognitoAuth.beginSignIn(role);
    } catch (error) {
      this.loginError = error instanceof Error ? error.message : 'Unable to start sign-in.';
      this.isSigningIn = false;
    }
  }

  showPasswordReset(): void {
    this.isResettingPassword = true;
    this.resetCodeSent = false;
    this.passwordResetComplete = false;
    this.resetUsername = '';
    this.resetCode = '';
    this.newPassword = '';
    this.confirmPassword = '';
    this.resetError = '';
    this.resetMessage = '';
  }

  cancelPasswordReset(): void {
    this.isResettingPassword = false;
    this.resetError = '';
    this.resetMessage = '';
  }

  async sendPasswordResetCode(): Promise<void> {
    this.resetError = '';
    this.resetMessage = '';
    this.isSendingResetRequest = true;
    try {
      await this.cognitoAuth.requestPasswordReset(this.resetUsername.trim());
      this.resetCodeSent = true;
      this.resetMessage = 'If the account can be recovered, a verification code will be sent.';
    } catch (error) {
      this.resetError =
        error instanceof Error ? error.message : 'Unable to send a password reset code.';
    } finally {
      this.isSendingResetRequest = false;
    }
  }

  async updatePassword(): Promise<void> {
    this.resetError = '';
    this.resetMessage = '';
    if (this.newPassword !== this.confirmPassword) {
      this.resetError = 'The passwords do not match.';
      return;
    }

    this.isSendingResetRequest = true;
    try {
      await this.cognitoAuth.confirmPasswordReset(
        this.resetUsername.trim(),
        this.resetCode.trim(),
        this.newPassword,
      );
      this.passwordResetComplete = true;
      this.resetMessage = 'Your password has been updated. You can now sign in.';
      this.newPassword = '';
      this.confirmPassword = '';
    } catch (error) {
      this.resetError = error instanceof Error ? error.message : 'Unable to update your password.';
    } finally {
      this.isSendingResetRequest = false;
    }
  }
}
