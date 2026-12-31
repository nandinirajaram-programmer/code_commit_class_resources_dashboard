import { Component, inject } from '@angular/core';
import { CognitoAuthService, type UserRole } from './cognito-auth.service';

@Component({
  selector: 'app-master-page',
  templateUrl: './master-page.html',
  styleUrl: './master-page.css',
})
export class MasterPage {
  private readonly cognitoAuth = inject(CognitoAuthService);

  loginError = '';
  isSigningIn = false;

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
}
