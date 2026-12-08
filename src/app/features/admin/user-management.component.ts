import { Component, OnInit } from '@angular/core';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { Role, User } from '../../core/models';
import { AdminService } from '../../core/services/compliance.service';
import { AuthService } from '../../core/services/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { ROLE_LABEL } from '../../core/utils/workflow';

const PERMISSIONS: { label: string; roles: Role[] }[] = [
  { label: 'Triage and close alerts', roles: ['analyst', 'investigator', 'compliance_officer', 'admin'] },
  { label: 'Screen names, onboard customers', roles: ['analyst', 'investigator', 'compliance_officer', 'admin'] },
  { label: 'Investigate cases, freeze accounts', roles: ['investigator', 'compliance_officer', 'admin'] },
  { label: 'Draft SARs', roles: ['investigator', 'compliance_officer', 'admin'] },
  { label: 'Approve and file SARs', roles: ['compliance_officer', 'admin'] },
  { label: 'Tune detection rules, override risk', roles: ['compliance_officer', 'admin'] },
  { label: 'Manage users', roles: ['admin'] },
];

@Component({
  selector: 'app-user-management',
  template: `
    <div class="banner banner--info" *ngIf="!isAdmin"><app-icon name="lock" [size]="16"></app-icon> You can view access assignments. Only administrators can change roles or deactivate users.</div>
    <div class="grid grid--2-1">
      <section class="card card--flush">
        <app-error-state *ngIf="error" [message]="error" (retry)="load()"></app-error-state>
        <app-skeleton *ngIf="!users && !error" [rows]="8" class="pad"></app-skeleton>
        <div class="table-wrap" *ngIf="users">
          <table class="table">
            <thead><tr><th>User</th><th>Role</th><th class="hide-sm">Team</th><th class="hide-md">Last sign-in</th><th>Active</th></tr></thead>
            <tbody>
              <tr *ngFor="let u of users" [class.is-muted]="!u.active">
                <td>
                  <div class="cell-entity">
                    <app-avatar [name]="u.name" [size]="32"></app-avatar>
                    <div><strong>{{ u.name }}</strong> <span class="chip chip--sm" *ngIf="u.id === me">You</span><div class="muted small">{{ u.email }}</div></div>
                  </div>
                </td>
                <td>
                  <select class="input input--sm" *ngIf="isAdmin; else roleBadge" [ngModel]="u.role" (ngModelChange)="changeRole(u, $event)" [disabled]="u.id === me || busyId === u.id" [attr.aria-label]="'Role for ' + u.name">
                    <option *ngFor="let r of roles" [value]="r">{{ roleLabel[r] }}</option>
                  </select>
                  <ng-template #roleBadge><app-badge [value]="u.role" kind="role" [dot]="false"></app-badge></ng-template>
                </td>
                <td class="hide-sm">{{ u.team }}</td>
                <td class="hide-md">{{ u.lastLogin | relativeTime }}</td>
                <td>
                  <label class="switch" [class.is-disabled]="!isAdmin || u.id === me">
                    <input type="checkbox" [checked]="u.active" [disabled]="!isAdmin || u.id === me || busyId === u.id" (change)="toggleActive(u, $event)" [attr.aria-label]="'Active ' + u.name" />
                    <span class="switch__track"></span>
                  </label>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="card">
        <h2 class="card__title">Permission matrix</h2>
        <div class="table-wrap">
          <table class="table table--compact matrix">
            <thead><tr><th>Capability</th><th *ngFor="let r of roles" class="center" [title]="roleLabel[r]">{{ roleShort[r] }}</th></tr></thead>
            <tbody>
              <tr *ngFor="let p of permissions">
                <td>{{ p.label }}</td>
                <td *ngFor="let r of roles" class="center"><app-icon *ngIf="p.roles.includes(r)" name="check" [size]="14" class="text-success"></app-icon></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="muted small">AN = Analyst · IN = Investigator · CO = Compliance officer · AD = Admin. Enforced by route guards, the <code>*appHasRole</code> directive and the API.</p>
      </section>
    </div>
  `,
})
export class UserManagementComponent implements OnInit {
  readonly roles = Object.keys(ROLE_LABEL) as Role[];
  readonly roleLabel = ROLE_LABEL;
  readonly roleShort: Record<Role, string> = { analyst: 'AN', investigator: 'IN', compliance_officer: 'CO', admin: 'AD' };
  readonly permissions = PERMISSIONS;
  users: User[] | null = null;
  error = '';
  busyId = '';

  constructor(private admin: AdminService, private auth: AuthService, private confirm: ConfirmService, private toast: ToastService) {}

  ngOnInit(): void {
    this.load();
  }

  get isAdmin(): boolean {
    return this.auth.hasRole('admin');
  }

  get me(): string | undefined {
    return this.auth.user?.id;
  }

  load(): void {
    this.error = '';
    this.admin.users().subscribe({ next: u => (this.users = u), error: err => (this.error = errorMessage(err)) });
  }

  changeRole(user: User, role: Role): void {
    this.apply(user, { role }, `${user.name} is now ${ROLE_LABEL[role]}.`);
  }

  toggleActive(user: User, ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const active = input.checked;
    if (active) return this.apply(user, { active }, `${user.name} can sign in again.`);
    this.confirm
      .ask({ title: `Deactivate ${user.name}?`, message: 'They will be signed out and unable to access RiskGuard. Assigned alerts and cases stay with them until reassigned.', confirmLabel: 'Deactivate', danger: true })
      .subscribe(r => (r.confirmed ? this.apply(user, { active }, `${user.name} has been deactivated.`) : (input.checked = true)));
  }

  private apply(user: User, patch: Partial<Pick<User, 'role' | 'active'>>, message: string): void {
    this.busyId = user.id;
    this.admin.updateUser(user.id, patch).subscribe({
      next: saved => {
        this.users = this.users!.map(u => (u.id === saved.id ? saved : u));
        this.busyId = '';
        this.toast.success('User updated', message);
      },
      error: () => {
        this.busyId = '';
        this.users = [...this.users!];
      },
    });
  }
}
