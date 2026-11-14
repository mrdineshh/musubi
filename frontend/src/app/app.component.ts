import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { MailtoGuardService } from './core/services/mailto-guard.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<router-outlet></router-outlet>`,
})
export class AppComponent {
  constructor() {
    // mailto: links must never open the computer's mail program (Outlook) from inside the CRM.
    inject(MailtoGuardService).start();
  }
}
