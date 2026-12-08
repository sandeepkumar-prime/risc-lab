import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { debounceTime, distinctUntilChanged, map } from 'rxjs/operators';

@Injectable({ providedIn: 'root' })
export class LoadingService {
  private active = new BehaviorSubject(0);
  /** Debounced so fast requests do not flash the progress bar. */
  readonly loading$ = this.active.pipe(
    map(n => n > 0),
    distinctUntilChanged(),
    debounceTime(120),
  );

  start(): void {
    this.active.next(this.active.value + 1);
  }

  stop(): void {
    this.active.next(Math.max(0, this.active.value - 1));
  }
}
