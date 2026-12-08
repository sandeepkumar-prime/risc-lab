import { Component } from '@angular/core';

@Component({
  selector: 'app-not-found',
  template: `
    <app-empty-state icon="search" title="Page not found" message="The page you are looking for does not exist or you do not have access to it.">
      <a class="btn btn--primary" routerLink="/dashboard">Back to dashboard</a>
    </app-empty-state>
  `,
})
export class NotFoundComponent {}
