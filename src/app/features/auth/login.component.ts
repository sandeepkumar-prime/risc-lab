import { Component, OnInit } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { DEMO_PASSWORD } from '../../core/mock/seed';
import { Role } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { ROLE_LABEL } from '../../core/utils/workflow';

interface DemoAccount {
  name: string;
  email: string;
  role: Role;
  blurb: string;
}

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
})
export class LoginComponent implements OnInit {
  readonly roleLabel = ROLE_LABEL;
  readonly demoAccounts: DemoAccount[] = [
    { name: 'Priya Sharma', email: 'priya.sharma@riskguard.demo', role: 'analyst', blurb: 'Triage alerts, screen names, escalate to cases' },
    { name: 'Mei Lin', email: 'mei.lin@riskguard.demo', role: 'investigator', blurb: 'Work cases, gather evidence, draft SARs' },
    { name: 'Sarah Whitfield', email: 'sarah.whitfield@riskguard.demo', role: 'compliance_officer', blurb: 'Approve & file SARs, tune detection rules' },
    { name: 'Arjun Mehta', email: 'arjun.mehta@riskguard.demo', role: 'admin', blurb: 'Manage users, audit trail and mock backend' },
  ];

  form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });
  submitting = false;
  error = '';
  expired = false;
  private returnUrl = '/dashboard';

  constructor(private fb: FormBuilder, private auth: AuthService, private router: Router, private route: ActivatedRoute) {}

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    this.returnUrl = params.get('returnUrl') || '/dashboard';
    this.expired = params.has('expired');
    if (this.auth.isAuthenticated) this.router.navigateByUrl(this.returnUrl);
  }

  useDemo(account: DemoAccount): void {
    this.form.setValue({ email: account.email, password: DEMO_PASSWORD });
    this.submit();
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting = true;
    this.error = '';
    const { email, password } = this.form.getRawValue();
    this.auth.login(email, password).subscribe({
      next: () => this.router.navigateByUrl(this.returnUrl),
      error: err => {
        this.error = errorMessage(err);
        this.submitting = false;
      },
    });
  }
}
