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
    :host { display: block; position: sticky; top: 0; z-index: 20; margin-bottom: 14px; }
    .subnav { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 4px; padding: 4px; max-width: 100%; border-radius: 999px;
      background: color-mix(in srgb, var(--bg-surface) 82%, transparent); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
      border: 1px solid var(--border); box-shadow: var(--shadow-sm); }
    .sn { padding: 7px 16px; border-radius: 999px; font-size: 12.5px; font-weight: 700; color: var(--text-secondary); text-decoration: none; white-space: nowrap;
      transition: background .2s, color .2s, transform .2s var(--ease-spring, ease), box-shadow .2s; }
    .sn:hover { background: var(--bg-surface-hover); color: var(--text-primary); }
    .sn--on, .sn--on:hover { background: var(--gradient-primary); color: var(--text-on-primary); font-weight: 800;
      box-shadow: inset 0 1px 2px rgba(255, 255, 255, 0.2), inset 0 -3px 6px color-mix(in srgb, var(--accent) 12%, transparent), 0 8px 16px -10px var(--accent); }
    .sep { width: 1px; height: 18px; background: var(--border-dark); margin: 0 6px; }
  `]
})
export class ContractsSubnavComponent {
  private rbac = inject(RbacService);

  items(): ContractNavItem[] {
    return CONTRACT_NAV.filter(i => !i.permission || this.rbac.can(i.permission));
  }
}
