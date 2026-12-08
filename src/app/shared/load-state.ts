import { Observable, of, OperatorFunction } from 'rxjs';
import { catchError, map, startWith } from 'rxjs/operators';
import { errorMessage } from '../core/interceptors/error.interceptor';

export interface LoadState<T> {
  loading: boolean;
  data?: T;
  error?: string;
}

/** Wraps a request so templates can render loading / error / data from a single async pipe. */
export function withLoadState<T>(): OperatorFunction<T, LoadState<T>> {
  return (source: Observable<T>) =>
    source.pipe(
      map(data => ({ loading: false, data })),
      startWith({ loading: true } as LoadState<T>),
      catchError(err => of({ loading: false, error: errorMessage(err) } as LoadState<T>)),
    );
}
