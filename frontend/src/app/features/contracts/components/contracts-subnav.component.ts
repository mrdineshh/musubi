import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { RbacService } from '../../../core/auth/rbac.service';
import { CONTRACT_NAV, ContractNavItem } from '../contracts-nav';

/** The bar at the top of every contracts page: the the sections of Contracts, always reachable. */
@Component({
  selector: 'ctr-subnav',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="subnav" aria-label="Contracts sections">
      <ng-container *ngFor="let it of items(); let i = index">
        <span class="sep" *ngIf="i > 0 && items()[i - 1].group !== it.group" aria-hidden="true"></span>
        <a class="sn" [routerLink]="it.link" [queryParams]="it.query"
           routerLinkActive="sn--on" [routerLinkActiveOptions]="{ exact: !!it.exact || !!it.query }" [id]="'subnav-' + it.id">
          {{ it.label }}
        </a>
      </ng-container>
    </nav>
  `,
  styles: [`
    :host { display: block; position: sticky; top: 0; z-index: 20; background: var(--bg-base); }
    .subnav { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-bottom: 14px; padding-bottom: 10px; border-bottom: 1px solid var(--border); }
    .sn { padding: 6px 12px; border-radius: 9px; font-size: 12.5px; font-weight: 700; color: var(--text-secondary); text-decoration: none; transition: background .15s, color .15s; }
    .sn:hover { background: var(--primary-50); color: var(--brand-text); }
    .sn--on { background: var(--primary-50); color: var(--brand-text); box-shadow: inset 0 -2px 0 var(--primary); }
    .sep { width: 1px; height: 18px; background: var(--border); margin: 0 6px; }
  `]
})
export class ContractsSubnavComponent {
  private rbac = inject(RbacService);

  items(): ContractNavItem[] {
    return CONTRACT_NAV.filter(i => !i.permission || this.rbac.can(i.permission));
  }
}
