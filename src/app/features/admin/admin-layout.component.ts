import { Component } from '@angular/core';

@Component({
  selector: 'app-admin-layout',
  template: `
    <app-page-header title="Administration" subtitle="Access control, the immutable audit trail and demo environment settings."></app-page-header>
    <nav class="tabs" aria-label="Administration sections">
      <a class="tabs__tab" routerLink="./" routerLinkActive="tabs__tab--active" [routerLinkActiveOptions]="{ exact: true }"><app-icon name="users" [size]="14"></app-icon> Users &amp; roles</a>
      <a class="tabs__tab" routerLink="audit" routerLinkActive="tabs__tab--active"><app-icon name="list" [size]="14"></app-icon> Audit trail</a>
      <a class="tabs__tab" routerLink="system" routerLinkActive="tabs__tab--active"><app-icon name="database" [size]="14"></app-icon> System &amp; mock API</a>
    </nav>
    <router-outlet></router-outlet>
  `,
})
export class AdminLayoutComponent {}
