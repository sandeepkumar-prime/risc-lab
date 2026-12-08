import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, Subject } from 'rxjs';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  /** When set, the dialog asks for a free-text comment and returns it. */
  commentLabel?: string;
  commentRequired?: boolean;
}

export interface ConfirmResult {
  confirmed: boolean;
  comment: string;
}

interface PendingConfirm {
  options: ConfirmOptions;
  result: Subject<ConfirmResult>;
}

@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private pendingSubject = new BehaviorSubject<PendingConfirm | null>(null);
  readonly pending$ = this.pendingSubject.asObservable();

  ask(options: ConfirmOptions): Observable<ConfirmResult> {
    this.pendingSubject.value?.result.next({ confirmed: false, comment: '' });
    const result = new Subject<ConfirmResult>();
    this.pendingSubject.next({ options, result });
    return result.asObservable();
  }

  resolve(confirmed: boolean, comment = ''): void {
    const pending = this.pendingSubject.value;
    if (!pending) return;
    this.pendingSubject.next(null);
    pending.result.next({ confirmed, comment });
    pending.result.complete();
  }
}
