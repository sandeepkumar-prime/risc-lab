import { AfterViewInit, Directive, ElementRef, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output, TemplateRef, ViewContainerRef } from '@angular/core';
import { Subscription } from 'rxjs';
import { Role } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';

/** Structural directive: `*appHasRole="['admin', 'compliance_officer']"`. */
@Directive({ selector: '[appHasRole]' })
export class HasRoleDirective implements OnInit, OnDestroy {
  @Input('appHasRole') roles: Role[] = [];
  @Input('appHasRoleElse') elseTemplate?: TemplateRef<unknown>;
  private sub?: Subscription;

  constructor(private tpl: TemplateRef<unknown>, private vcr: ViewContainerRef, private auth: AuthService) {}

  ngOnInit(): void {
    this.sub = this.auth.user$.subscribe(user => {
      this.vcr.clear();
      if (user && this.roles.includes(user.role)) this.vcr.createEmbeddedView(this.tpl);
      else if (this.elseTemplate) this.vcr.createEmbeddedView(this.elseTemplate);
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}

@Directive({ selector: '[appClickOutside]' })
export class ClickOutsideDirective {
  @Output() appClickOutside = new EventEmitter<void>();

  constructor(private el: ElementRef<HTMLElement>) {}

  @HostListener('document:click', ['$event.target'])
  onClick(target: EventTarget | null): void {
    if (target instanceof Node && !this.el.nativeElement.contains(target)) this.appClickOutside.emit();
  }
}

@Directive({ selector: '[appAutofocus]' })
export class AutofocusDirective implements AfterViewInit {
  constructor(private el: ElementRef<HTMLElement>) {}

  ngAfterViewInit(): void {
    setTimeout(() => this.el.nativeElement.focus(), 0);
  }
}

export const SHARED_DIRECTIVES = [HasRoleDirective, ClickOutsideDirective, AutofocusDirective];
