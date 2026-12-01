import { Component, Input, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { JourneyContext } from './journey-context';
import { stepAt } from './journey-live';
import { JourneyCardComponent } from './journey-card.component';
import { NodeType, TreeNode } from './journey-tree';

/**
 * A vertical run of steps. A condition ends its run and fans out into a Yes run and a No run, each of which is
 * another instance of this component, so the journey grows into a tree.
 *
 * The connector in front of every step (and after the last) is a drop zone: it opens up while something is being
 * dragged and takes the drop. Each connector also has a "+" that opens a small menu to add a step there.
 */
@Component({
  selector: 'crm-journey-chain',
  standalone: true,
  imports: [CommonModule, JourneyCardComponent],
  styleUrls: ['../ui/campaign-theme.css'],
  template: `
    <div class="chain">
      <ng-container *ngFor="let n of nodes; let i = index; trackBy: trackId">
        <ng-container *ngTemplateOutlet="slot; context: { i: i }"></ng-container>

        <div class="node" [class.node--source]="isSource(n)">
          <crm-journey-card [node]="n"></crm-journey-card>

          <ng-container *ngIf="n.type === 'CONDITION'">
            <div class="fork-stem" [class.fork-stem--done]="travelled(n.yes[0]) || travelled(n.no[0])" aria-hidden="true"></div>
            <div class="fork">
              <div class="branch branch--yes" [class.branch--done]="travelled(n.yes[0])">
                <span class="tag tag--yes">Yes</span>
                <crm-journey-chain [nodes]="n.yes" [keyPrefix]="n.id + ':yes'"></crm-journey-chain>
              </div>
              <div class="branch branch--no" [class.branch--done]="travelled(n.no[0])">
                <span class="tag tag--no">No</span>
                <crm-journey-chain [nodes]="n.no" [keyPrefix]="n.id + ':no'"></crm-journey-chain>
              </div>
            </div>
          </ng-container>
        </div>
      </ng-container>

      <ng-container *ngIf="!endsWithCondition()">
        <ng-container *ngTemplateOutlet="slot; context: { i: nodes.length }"></ng-container>
        <div class="end-cap"><span class="end-dot"></span>Journey ends</div>
      </ng-container>
    </div>

    <ng-template #slot let-i="i">
      <div class="slot" [class.slot--empty]="nodes.length === 0 && ctx.editable()"
           [class.slot--armed]="armed()" [class.slot--over]="overKey === slotKey(i)" [class.slot--done]="travelled(nodes[i])"
           (dragover)="onOver($event, i)" (dragleave)="onLeave(i)" (drop)="onDrop($event, i)">
        <span class="line"></span>
        <span class="drop-pill">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
          Drop here
        </span>
        <ng-container *ngIf="ctx.editable()">
          <button type="button" class="add" (click)="toggleMenu($event, slotKey(i))" [attr.aria-label]="'Add a step'" title="Add a step here">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
          </button>
          <span class="add-label" *ngIf="nodes.length === 0">{{ keyPrefix === 'root' ? 'Add your first step' : 'Add a step' }}</span>
          <div class="menu" *ngIf="ctx.menuAt() === slotKey(i)" (click)="$event.stopPropagation()">
            <button type="button" class="menu-item menu-item--send" (click)="add('SEND_EMAIL', i)">
              <span class="m-ico"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg></span>
              <span><b>Send email</b><small>Email the contact</small></span>
            </button>
            <button type="button" class="menu-item menu-item--wait" (click)="add('WAIT', i)">
              <span class="m-ico"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>
              <span><b>Wait</b><small>Pause before the next step</small></span>
            </button>
            <button type="button" class="menu-item menu-item--cond" (click)="add('CONDITION', i)">
              <span class="m-ico"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v6a4 4 0 0 0 4 4h4a4 4 0 0 1 4 4v4"/><circle cx="6" cy="3" r="1.5"/></svg></span>
              <span><b>Condition</b><small>Branch on what they did</small></span>
            </button>
          </div>
        </ng-container>
        <svg class="arrow" width="12" height="8" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </div>
    </ng-template>
  `,
  styles: [`
    :host { display: block; --line: var(--border-dark); }
    .chain { display: flex; flex-direction: column; align-items: center; }
    .node { display: flex; flex-direction: column; align-items: center; transition: opacity 0.2s; }
    .node--source { opacity: 0.45; }

    /* Connector / drop zone */
    .slot {
      position: relative; width: 100%; height: 38px; display: flex; flex-direction: column; align-items: center; justify-content: center;
      color: var(--line); transition: height 0.22s var(--c-ease);
    }
    .line { position: absolute; top: 0; bottom: 6px; left: 50%; width: 2px; margin-left: -1px; background: var(--line); border-radius: 2px; }
    .arrow { position: absolute; bottom: 0; left: 50%; margin-left: -6px; }
    .drop-pill {
      position: relative; z-index: 1; display: none; align-items: center; gap: 6px; height: 28px; padding: 0 12px; border-radius: 999px;
      border: 2px dashed var(--primary); color: var(--c-brand-2); background: var(--bg-surface-subtle); font-size: 11.5px; font-weight: 700; white-space: nowrap;
    }
    .slot--armed { height: 64px; }
    .slot--armed .drop-pill { display: inline-flex; animation: cmpPop 0.25s var(--c-spring) both; }
    .slot--armed .add, .slot--armed .add-label { display: none; }
    .slot--over .drop-pill { border-style: solid; border-color: var(--c-brand-3); background: var(--primary-50); color: var(--c-brand); transform: scale(1.06); }
    .slot--over .line { background: var(--c-brand-3); }
    /* the way people have gone */
    .slot--done { color: var(--primary); }
    .slot--done .line { background: var(--primary); width: 3px; margin-left: -1.5px; }

    .add {
      position: relative; z-index: 1; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px;
      border-radius: 50%; border: 2px solid var(--line); background: var(--bg-surface); color: var(--c-brand-2); cursor: pointer; padding: 0;
      opacity: 0; transform: scale(0.7); transition: opacity 0.18s, transform 0.2s var(--c-spring), background 0.15s, border-color 0.15s, color 0.15s;
    }
    .slot:hover .add, .add:focus-visible, .slot--empty .add { opacity: 1; transform: scale(1); }
    .add:hover { background: var(--gradient-primary); border-color: transparent; color: var(--text-on-primary); }
    .slot--empty { height: 64px; }
    .slot--empty .add { width: 30px; height: 30px; border-color: var(--primary); }
    .add-label { position: relative; z-index: 1; margin-top: 4px; font-size: 11.5px; font-weight: 600; color: var(--c-muted); background: var(--primary-50); padding: 0 6px; }

    .menu {
      position: absolute; z-index: 20; top: 50%; left: calc(50% + 22px); margin-top: -8px; width: 228px; padding: 6px; background: var(--bg-surface);
      border: 1px solid var(--c-line); border-radius: 12px; box-shadow: var(--c-shadow-hover), 0 0 0 4px rgba(10, 14, 35, 0.03);
      animation: cmpPop 0.2s var(--c-ease) both; transform-origin: left top; text-align: left;
    }
    .menu-item {
      display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 9px; border: 0; background: transparent; border-radius: 9px;
      cursor: pointer; text-align: left; font: inherit; color: var(--c-ink); transition: background 0.15s;
    }
    .menu-item:hover { background: var(--c-brand-soft); }
    .menu-item b { display: block; font-size: 12.5px; }
    .menu-item small { display: block; font-size: 11px; color: var(--c-muted); }
    .m-ico { width: 28px; height: 28px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .menu-item--send .m-ico { background: var(--c-send-soft); color: var(--c-send); }
    .menu-item--wait .m-ico { background: var(--c-wait-soft); color: var(--c-wait); }
    .menu-item--cond .m-ico { background: var(--c-cond-soft); color: var(--c-cond); }

    /* Where the journey stops */
    .end-cap {
      display: inline-flex; align-items: center; gap: 7px; height: 26px; padding: 0 13px; border-radius: 999px; background: var(--c-end-soft);
      color: var(--c-end); font-size: 11.5px; font-weight: 700; border: 1px solid var(--border); animation: cmpFade 0.4s both;
    }
    .end-dot { width: 7px; height: 7px; border-radius: 2px; background: currentColor; }

    /* Branches */
    .fork-stem { width: 2px; height: 20px; background: var(--line); border-radius: 2px; }
    .fork { display: flex; align-items: flex-start; justify-content: center; }
    .branch { position: relative; display: flex; flex-direction: column; align-items: center; padding: 20px 14px 0; }
    .branch::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 2px; background: var(--line); }
    .branch:first-child::before { left: 50%; border-top-left-radius: 2px; }
    .branch:last-child::before { right: 50%; border-top-right-radius: 2px; }
    .branch::after { content: ''; position: absolute; top: 0; left: 50%; width: 2px; height: 20px; margin-left: -1px; background: var(--line); }
    .tag {
      position: relative; z-index: 1; display: inline-flex; align-items: center; height: 22px; padding: 0 11px; border-radius: 999px;
      font-size: 11px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; animation: cmpPop 0.3s var(--c-spring) both;
    }
    .tag--yes { background: var(--c-send-soft); color: var(--c-send); box-shadow: 0 0 0 2px var(--bg-surface); }
    .tag--no { background: var(--danger-light); color: var(--danger); box-shadow: 0 0 0 2px var(--bg-surface); }
    .branch crm-journey-chain { margin-top: -2px; }
    .branch--done::after { background: var(--primary); width: 3px; margin-left: -1.5px; }
    .branch--done::before, .fork-stem--done { background: var(--primary); }
  `]
})
export class JourneyChainComponent {
  readonly ctx = inject(JourneyContext);

  @Input({ required: true }) nodes!: TreeNode[];
  /** Identifies this run in connector keys (which connector's menu is open). */
  @Input() keyPrefix = 'root';

  overKey: string | null = null;

  trackId = (_: number, n: TreeNode) => n.id;

  /** Someone has gone along the connector into this step. */
  travelled(n: TreeNode | undefined): boolean {
    return !!n && (stepAt(this.ctx.progress(), n.index)?.entered ?? 0) > 0;
  }

  endsWithCondition(): boolean {
    return this.nodes.length > 0 && this.nodes[this.nodes.length - 1].type === 'CONDITION';
  }

  slotKey(i: number): string {
    return `${this.keyPrefix}:${i}`;
  }

  /** The connectors open up while something that can be dropped here is being dragged. */
  armed(): boolean {
    return this.ctx.editable() && this.ctx.canDropInto(this.nodes);
  }

  isSource(n: TreeNode): boolean {
    const d = this.ctx.drag();
    return !!d && d.kind === 'move' && d.id === n.id;
  }

  onOver(event: DragEvent, i: number): void {
    if (!this.armed()) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = this.ctx.drag()?.kind === 'new' ? 'copy' : 'move';
    this.overKey = this.slotKey(i);
  }

  onLeave(i: number): void {
    if (this.overKey === this.slotKey(i)) this.overKey = null;
  }

  onDrop(event: DragEvent, i: number): void {
    event.preventDefault();
    event.stopPropagation();
    this.overKey = null;
    this.ctx.drop(this.nodes, i);
  }

  toggleMenu(event: Event, key: string): void {
    event.stopPropagation();
    this.ctx.menuAt.set(this.ctx.menuAt() === key ? null : key);
  }

  add(type: NodeType, i: number): void {
    this.ctx.menuAt.set(null);
    this.ctx.add(type, this.nodes, i);
  }
}
