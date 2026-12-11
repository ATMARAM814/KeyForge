import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../../core/services/auth.service';
import { UserRole } from '../../../core/models/user.model';
import { ApiErrorResponse } from '../../../core/models/api-error.model';
import { httpUrlValidator } from '../../../shared/utils/format.utils';

@Component({
  selector: 'kf-register',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
  ],
  template: `
    <div class="kf-auth-page">
      <mat-card class="kf-auth-card">
        <div class="kf-auth-card__brand">KeyForge Hub</div>
        <h1>Create your account</h1>
        <p class="kf-auth-card__subtitle">Select your account type to configure your specialized workspace</p>

        <!-- Role Selector Switch -->
        <div class="kf-role-selector">
          <button
            type="button"
            class="kf-role-tab"
            [class.kf-role-tab--active]="selectedRole === 'DEVELOPER'"
            (click)="selectRole('DEVELOPER')"
          >
            <mat-icon>terminal</mat-icon>
            <div>
              <strong>Developer</strong>
              <span>Consume & Integrate APIs</span>
            </div>
          </button>

          <button
            type="button"
            class="kf-role-tab"
            [class.kf-role-tab--active]="selectedRole === 'PROVIDER'"
            (click)="selectRole('PROVIDER')"
          >
            <mat-icon>storefront</mat-icon>
            <div>
              <strong>Provider</strong>
              <span>Publish & Monetize Models</span>
            </div>
          </button>
        </div>

        <form [formGroup]="form" (ngSubmit)="submit()">
          @if (selectedRole === 'DEVELOPER') {
            <!-- DEVELOPER SPECIFIC FIELDS -->
            <div class="kf-role-section-title">
              <mat-icon class="kf-section-icon">code</mat-icon> Developer Profile
            </div>

            <mat-form-field appearance="outline" class="kf-full-width">
              <mat-label>Developer Full Name</mat-label>
              <input matInput formControlName="fullName" placeholder="e.g. Alex Rivera" autocomplete="name" />
              @if (form.controls.fullName.hasError('required') && form.controls.fullName.touched) {
                <mat-error>Full name is required</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline" class="kf-full-width">
              <mat-label>Developer Email</mat-label>
              <input matInput type="email" formControlName="email" placeholder="alex@developer.dev" autocomplete="email" />
              @if (form.controls.email.hasError('required') && form.controls.email.touched) {
                <mat-error>Email is required</mat-error>
              }
              @if (form.controls.email.hasError('email') && form.controls.email.touched) {
                <mat-error>Enter a valid email</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline" class="kf-full-width">
              <mat-label>Password</mat-label>
              <input matInput type="password" formControlName="password" autocomplete="new-password" />
              @if (form.controls.password.hasError('required') && form.controls.password.touched) {
                <mat-error>Password is required</mat-error>
              }
              @if (form.controls.password.hasError('minlength') && form.controls.password.touched) {
                <mat-error>Password must be at least 8 characters</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline" class="kf-full-width">
              <mat-label>Tech Stack(s)</mat-label>
              <mat-select formControlName="techStacks" multiple>
                <mat-option value="Python / AI & ML (LangChain, PyTorch)">Python / AI & ML (LangChain, PyTorch)</mat-option>
                <mat-option value="TypeScript / Node.js (Next.js, NestJS)">TypeScript / Node.js (Next.js, NestJS)</mat-option>
                <mat-option value="Java / Spring Boot">Java / Spring Boot</mat-option>
                <mat-option value="Go / Cloud Native">Go / Cloud Native</mat-option>
                <mat-option value="Rust / Systems">Rust / Systems</mat-option>
                <mat-option value="React / Angular / Vue">React / Angular / Vue</mat-option>
                <mat-option value="C# / .NET Enterprise">C# / .NET Enterprise</mat-option>
                <mat-option value="Mobile (Flutter, React Native, Swift, Kotlin)">Mobile (Flutter, React Native, Swift, Kotlin)</mat-option>
                <mat-option value="PHP / Laravel">PHP / Laravel</mat-option>
                <mat-option value="Ruby on Rails">Ruby on Rails</mat-option>
              </mat-select>
              <mat-hint>Select one or more technologies you build with</mat-hint>
            </mat-form-field>

            <mat-form-field appearance="outline" class="kf-full-width">
              <mat-label>GitHub / Portfolio URL (Optional)</mat-label>
              <input matInput formControlName="githubUrl" placeholder="https://github.com/your-username" />
            </mat-form-field>
          } @else {
            <!-- PROVIDER IDENTITY ONLY -->
            <div class="kf-role-section-title kf-role-section-title--prov">
              <mat-icon class="kf-section-icon">domain</mat-icon> Provider Identity
            </div>

            <mat-form-field appearance="outline" class="kf-full-width">
              <mat-label>Organization / Brand Name</mat-label>
              <input matInput formControlName="organizationName" placeholder="e.g. Nexus AI Labs" />
              @if (form.controls.organizationName.hasError('required') && form.controls.organizationName.touched) {
                <mat-error>Organization name is required</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline" class="kf-full-width">
              <mat-label>Representative / Full Name</mat-label>
              <input matInput formControlName="fullName" placeholder="e.g. Dr. Jordan Vance" autocomplete="name" />
              @if (form.controls.fullName.hasError('required') && form.controls.fullName.touched) {
                <mat-error>Full name is required</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline" class="kf-full-width">
              <mat-label>Work Email</mat-label>
              <input matInput type="email" formControlName="email" placeholder="contact@nexus-ai.com" autocomplete="email" />
              @if (form.controls.email.hasError('required') && form.controls.email.touched) {
                <mat-error>Email is required</mat-error>
              }
              @if (form.controls.email.hasError('email') && form.controls.email.touched) {
                <mat-error>Enter a valid email</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline" class="kf-full-width">
              <mat-label>Password</mat-label>
              <input matInput type="password" formControlName="password" autocomplete="new-password" />
              @if (form.controls.password.hasError('required') && form.controls.password.touched) {
                <mat-error>Password is required</mat-error>
              }
              @if (form.controls.password.hasError('minlength') && form.controls.password.touched) {
                <mat-error>Password must be at least 8 characters</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline" class="kf-full-width">
              <mat-label>Support Email (Optional)</mat-label>
              <input matInput type="email" formControlName="supportEmail" placeholder="support@nexus-ai.com" />
              @if (form.controls.supportEmail.hasError('email') && form.controls.supportEmail.touched) {
                <mat-error>Enter a valid support email</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline" class="kf-full-width">
              <mat-label>Website URL (Optional)</mat-label>
              <input matInput formControlName="websiteUrl" placeholder="https://nexus-ai.com" />
              @if (form.controls.websiteUrl.hasError('invalidUrl') && form.controls.websiteUrl.touched) {
                <mat-error>Enter a valid URL starting with http:// or https://</mat-error>
              }
            </mat-form-field>
          }

          @if (errorMessage()) {
            <div class="kf-auth-card__error">{{ errorMessage() }}</div>
          }

          <button
            mat-flat-button
            color="primary"
            type="submit"
            class="kf-full-width kf-auth-card__submit"
            [class.kf-auth-card__submit--prov]="selectedRole === 'PROVIDER'"
            [disabled]="form.invalid || loading()"
          >
            @if (loading()) {
              <mat-spinner diameter="20"></mat-spinner>
            } @else {
              <span>{{ selectedRole === 'DEVELOPER' ? 'Register Developer Account' : 'Register Provider Account' }}</span>
            }
          </button>
        </form>

        <p class="kf-auth-card__footer">
          Already have an account? <a routerLink="/login">Sign in</a>
        </p>
      </mat-card>
    </div>
  `,
  styles: [`
    .kf-auth-page {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #f8fafc;
      padding: 36px 16px;
    }

    .kf-auth-card {
      width: 100%;
      max-width: 520px;
      padding: 32px 28px;
      background: #ffffff !important;
      color: #18181b !important;
      border: 1px solid #e4e4e7 !important;
      border-radius: 8px !important;
      box-shadow: none !important;
    }

    .kf-auth-card__brand {
      font-weight: 700;
      font-size: 16px;
      color: #18181b;
      margin-bottom: 16px;
      letter-spacing: -0.02em;
    }

    h1 {
      font-size: 20px;
      font-weight: 600;
      margin: 0 0 4px 0;
      color: #18181b;
      letter-spacing: -0.02em;
    }

    .kf-auth-card__subtitle {
      color: #71717a;
      margin: 0 0 20px 0;
      font-size: 13.5px;
      line-height: 1.4;
    }

    .kf-role-selector {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-bottom: 20px;
    }

    .kf-role-tab {
      background: #fafafa;
      border: 1px solid #e4e4e7;
      border-radius: 6px;
      padding: 10px 12px;
      display: flex;
      align-items: center;
      gap: 10px;
      cursor: pointer;
      color: #71717a;
      text-align: left;
    }

    .kf-role-tab mat-icon {
      font-size: 20px;
      width: 20px;
      height: 20px;
    }

    .kf-role-tab strong {
      display: block;
      font-size: 13.5px;
      color: #18181b;
    }

    .kf-role-tab span {
      display: block;
      font-size: 11px;
      margin-top: 2px;
    }

    .kf-role-tab:hover {
      background: #f4f4f5;
    }

    .kf-role-tab--active {
      border-color: #18181b;
      background: #ffffff;
      color: #18181b;
    }

    .kf-role-tab--active strong {
      color: #18181b;
    }

    .kf-role-section-title {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #52525b;
      margin: 16px 0 12px 0;
      padding-bottom: 6px;
      border-bottom: 1px solid #f4f4f5;
    }

    .kf-role-section-title--prov {
      color: #18181b;
      border-bottom-color: #f4f4f5;
    }

    .kf-section-icon {
      font-size: 15px;
      width: 15px;
      height: 15px;
    }

    .kf-full-width {
      width: 100%;
      margin-bottom: 8px;
    }

    .kf-auth-card__submit {
      margin-top: 12px;
      height: 40px;
      background: #18181b !important;
      color: #ffffff !important;
      font-weight: 500;
      font-size: 14px;
      border-radius: 6px;
    }

    .kf-auth-card__submit--prov {
      background: #18181b !important;
    }

    .kf-auth-card__error {
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #991b1b;
      padding: 9px 12px;
      border-radius: 6px;
      font-size: 13px;
      margin-bottom: 14px;
    }

    .kf-auth-card__footer {
      text-align: center;
      margin-top: 20px;
      font-size: 13px;
      color: #71717a;
    }

    .kf-auth-card__footer a {
      color: #18181b;
      text-decoration: underline;
      font-weight: 600;
    }
  `],
})
export class RegisterComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  selectedRole: UserRole = 'DEVELOPER';
  loading = signal(false);
  errorMessage = signal<string | null>(null);

  form = this.fb.nonNullable.group({
    fullName: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    // Developer fields
    techStacks: this.fb.nonNullable.control<string[]>(['Python / AI & ML (LangChain, PyTorch)']),
    githubUrl: [''],
    // Provider identity fields
    organizationName: [''],
    websiteUrl: ['', [httpUrlValidator]],
    supportEmail: ['', [Validators.email]],
  });

  selectRole(role: UserRole): void {
    this.selectedRole = role;
    this.errorMessage.set(null);

    if (role === 'PROVIDER') {
      this.form.controls.organizationName.setValidators([Validators.required]);
    } else {
      this.form.controls.organizationName.clearValidators();
    }
    this.form.controls.organizationName.updateValueAndValidity();
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    const values = this.form.getRawValue();

    this.authService
      .register({
        fullName: values.fullName,
        email: values.email,
        password: values.password,
        role: this.selectedRole,
        primaryStack: this.selectedRole === 'DEVELOPER' && values.techStacks?.length ? values.techStacks.join(', ') : undefined,
        githubUrl: this.selectedRole === 'DEVELOPER' ? values.githubUrl : undefined,
        organizationName: this.selectedRole === 'PROVIDER' ? values.organizationName : undefined,
        websiteUrl: this.selectedRole === 'PROVIDER' && values.websiteUrl.trim() ? values.websiteUrl.trim() : undefined,
        supportEmail: this.selectedRole === 'PROVIDER' && values.supportEmail.trim() ? values.supportEmail.trim() : undefined,
      })
      .subscribe({
        next: (res) => {
          this.loading.set(false);
          if (res.role === 'PROVIDER') {
            this.router.navigate(['/provider/services']);
          } else {
            this.router.navigate(['/marketplace']);
          }
        },
        error: (err: HttpErrorResponse) => {
          this.loading.set(false);
          const body = err.error as ApiErrorResponse | undefined;
          this.errorMessage.set(body?.message ?? 'Unable to create account. Please try again.');
        },
      });
  }
}
