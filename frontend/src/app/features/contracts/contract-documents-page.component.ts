import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ContractsSubnavComponent } from './components/contracts-subnav.component';

/**
 * Where generated contract documents (PDF and DOCX) will be listed, searched and downloaded. Documents are produced
 * from the agreement templates, which are set up in a later release, so nothing is listed yet.
 */
@Component({
  selector: 'crm-contract-documents-page',
  standalone: true,
  imports: [RouterModule, ContractsSubnavComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../campaigns/ui/campaign-theme.css'],
  template: `
    <div class="page">
      <h1 class="title">Documents</h1>
      <p class="subtitle">Contract documents, with their stage shown as a watermark until both sides have signed.</p>
      <ctr-subnav />
      <div class="cmp-card empty">
        <div class="cmp-empty">
          <h3 class="cmp-empty-title">No documents yet</h3>
          <p class="cmp-empty-text">Documents are generated from agreement templates for orders and NDAs. Once templates are added, each contract's document appears here to view, download and send.</p>
          <a class="cmp-btn" routerLink="/contracts/orders">Go to orders</a>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .page { padding: 18px 22px 60px; max-width: 1200px; margin: 0 auto; }
    .title { margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    .subtitle { margin: 3px 0 12px; color: var(--c-muted); }
    .empty { padding: 28px; }
  `]
})
export class ContractDocumentsPageComponent {}
