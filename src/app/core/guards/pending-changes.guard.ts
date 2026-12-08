import { Injectable } from '@angular/core';
import { CanDeactivate } from '@angular/router';
import { Observable, of } from 'rxjs';
import { map } from 'rxjs/operators';
import { ConfirmService } from '../services/confirm.service';

export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

@Injectable({ providedIn: 'root' })
export class PendingChangesGuard implements CanDeactivate<HasUnsavedChanges> {
  constructor(private confirm: ConfirmService) {}

  canDeactivate(component: HasUnsavedChanges): Observable<boolean> {
    if (!component.hasUnsavedChanges()) return of(true);
    return this.confirm
      .ask({ title: 'Discard unsaved changes?', message: 'You have edits that have not been saved. Leaving this page will discard them.', confirmLabel: 'Discard changes', danger: true })
      .pipe(map(r => r.confirmed));
  }
}
