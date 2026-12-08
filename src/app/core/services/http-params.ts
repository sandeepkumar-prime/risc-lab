import { HttpParams } from '@angular/common/http';

export function toParams(query: Record<string, unknown> | undefined): HttpParams {
  let params = new HttpParams();
  Object.entries(query ?? {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    params = params.set(key, Array.isArray(value) ? value.join(',') : String(value));
  });
  return params;
}
