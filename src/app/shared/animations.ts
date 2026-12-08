import { animate, style, transition, trigger } from '@angular/animations';

export const fade = trigger('fade', [
  transition(':enter', [style({ opacity: 0 }), animate('150ms ease-out', style({ opacity: 1 }))]),
  transition(':leave', [animate('120ms ease-in', style({ opacity: 0 }))]),
]);

export const slideIn = trigger('slideIn', [
  transition(':enter', [style({ opacity: 0, transform: 'translateX(24px)' }), animate('200ms cubic-bezier(.2,.8,.2,1)', style({ opacity: 1, transform: 'none' }))]),
  transition(':leave', [animate('150ms ease-in', style({ opacity: 0, transform: 'translateX(24px)' }))]),
]);
