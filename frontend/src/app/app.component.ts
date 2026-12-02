import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { MailtoGuardService } from './core/services/mailto-guard.service';
import { SignInTransitionComponent } from './shared/components/signin-transition/signin-transition.component';
import { ClientIssueService } from './core/services/issue-capture';
import { SeoService } from './core/services/seo.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, SignInTransitionComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<router-outlet></router-outlet><crm-signin-transition></crm-signin-transition>`,
})
export class AppComponent {
  constructor() {
    // mailto: links must never open the computer's mail program (Outlook) from inside the CRM.
    inject(MailtoGuardService).start();
    inject(ClientIssueService).start();
    inject(SeoService).start();
  }
}
