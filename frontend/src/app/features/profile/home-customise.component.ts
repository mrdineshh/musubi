import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { HomeApiService, HomePrefsView, HomeSection, HomeTeamChoice } from '../../core/services/api/home-api.service';
import { ToastService } from '../../core/services/toast.service';
import { SelectMenuComponent, SelectMenuOption } from '../../shared/components/select-menu/select-menu.component';
import { QUICK_ACTIONS } from '../home/home-actions';

interface SectionRow { key: HomeSection; title: string; desc: string; on: boolean; }

const SECTION_TEXT: Record<HomeSection, { title: string; desc: string }> = {
  today: { title: 'This week', desc: 'Customer meetings on your own calendar, with a Join button for online ones.' },
  attention: { title: 'Needs your attention', desc: 'Only things waiting on you: approvals, orders sent back, deals past their date or stalled.' },
  numbers: { title: 'Your numbers', desc: 'The figures for your role. Managers see the teams they manage.' },
  recent: { title: 'Pick up where you left off', desc: 'Records you opened in the last 30 days that you can still open.' },
  changes: { title: 'What changed on your records', desc: 'Your notifications: what others did on records that are yours.' }
};

const MAX_ACTIONS = 5;

/** Profile, Home tab: which sections show and in what order, the quick action buttons, and a few options. */
@Component({
  selector: 'crm-home-customise',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, CdkDropList, CdkDrag, CdkDragHandle, SelectMenuComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="hc" *ngIf="loaded(); else loadingTpl">
      <div class="hc-head">
        <h3 class="hc-title">Customise Home</h3>
        <p class="hc-sub">Choose what your <a routerLink="/home">Home</a> page shows and in what order. Only you see these choices.</p>
      </div>

      <div class="hc-grid">
        <section class="panel">
          <div class="panel-head">
            <h4 class="panel-title">Sections</h4>
            <span class="panel-sub">Switch sections on or off and put them in the order you want. Drag a row, or use the arrows.</span>
          </div>
          <div cdkDropList class="rows" (cdkDropListDropped)="drop($event)" aria-label="Home sections">
            <div *ngFor="let s of sections(); let i = index; let first = first; let last = last" cdkDrag class="row" [class.row--off]="!s.on">
              <div class="row-line">
                <span class="handle" cdkDragHandle title="Drag to move" aria-hidden="true">
                  <svg width="10" height="15" viewBox="0 0 14 20" fill="currentColor"><circle cx="4" cy="4" r="1.6"/><circle cx="10" cy="4" r="1.6"/><circle cx="4" cy="10" r="1.6"/><circle cx="10" cy="10" r="1.6"/><circle cx="4" cy="16" r="1.6"/><circle cx="10" cy="16" r="1.6"/></svg>
                </span>
                <span class="row-title">{{ s.title }}</span>
                <button type="button" class="ib" (click)="move(i, -1)" [disabled]="first" [attr.aria-label]="'Move ' + s.title + ' up'">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 15l-6-6-6 6"/></svg>
                </button>
                <button type="button" class="ib" (click)="move(i, 1)" [disabled]="last" [attr.aria-label]="'Move ' + s.title + ' down'">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
                </button>
                <label class="toggle-switch" [title]="s.on ? 'Shown' : 'Hidden'">
                  <input type="checkbox" [checked]="s.on" (change)="toggle(i)" [attr.aria-label]="'Show ' + s.title" />
                  <span class="toggle-slider"></span>
                </label>
              </div>
              <span class="row-desc">{{ s.desc }}</span>
            </div>
          </div>
        </section>

        <div class="side">
          <section class="panel">
            <div class="panel-head panel-head--row">
              <h4 class="panel-title">Quick action buttons</h4>
              <span class="count">{{ picked().length }} of {{ max }} picked</span>
            </div>
            <span class="panel-sub">Only actions your role allows are listed. They open the page with its new-record form.</span>
            <div class="chips">
              <button *ngFor="let a of available()" type="button" class="chip" [class.chip--on]="isPicked(a)"
                      [attr.aria-pressed]="isPicked(a)" [disabled]="!isPicked(a) && picked().length >= max" (click)="toggleAction(a)">
                <svg *ngIf="isPicked(a)" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
                {{ label(a) }}
              </button>
              <span class="panel-sub" *ngIf="!available().length">Your role has no quick actions.</span>
            </div>
          </section>

          <section class="panel">
            <h4 class="panel-title">Options</h4>
            <div class="field">
              <span class="field-label" id="hc-stalled-label">Call a deal stalled after</span>
              <app-select-menu class="field-select" [options]="stalledOptions" [searchable]="false" [ngModel]="stalled()"
                               (ngModelChange)="stalled.set($event)" aria-labelledby="hc-stalled-label" />
              <span class="field-hint">Open deals with no email, call, meeting or note (on the deal or its contacts) for this long.</span>
            </div>
            <div class="field" *ngIf="teams().length > 1">
              <span class="field-label">Teams to show</span>
              <label *ngFor="let t of teams()" class="check">
                <input type="checkbox" [checked]="teamPicked(t)" (change)="toggleTeam(t)" [disabled]="teamPicked(t) && pickedTeams().length === 1" />
                {{ t.name }}
              </label>
              <span class="field-hint">The arrows on Home move between the teams ticked here.</span>
            </div>
          </section>
        </div>
      </div>

      <div class="hc-foot">
        <button type="button" class="btn btn-primary btn-sm" (click)="save()" [disabled]="saving() || !dirty()">{{ saving() ? 'Saving…' : 'Save' }}</button>
        <button type="button" class="btn btn-secondary btn-sm" (click)="cancel()" [disabled]="saving() || !dirty()">Cancel</button>
        <button type="button" class="reset" (click)="reset()" [disabled]="saving() || !customised()">Reset to my role's default</button>
      </div>
    </div>
    <ng-template #loadingTpl><p class="hc-sub">{{ failed() ? 'Your Home choices could not load.' : 'Loading…' }}</p></ng-template>
  `,
  styles: [`
    :host { display: block; }
    .hc { display: flex; flex-direction: column; gap: 12px; }
    .hc-head { display: flex; flex-direction: column; gap: 2px; padding-bottom: 8px; border-bottom: 1px solid var(--border-light); }
    .hc-title { margin: 0; font-size: 12.5px; font-weight: 700; color: var(--text-primary); letter-spacing: -0.01em; }
    .hc-sub { margin: 0; font-size: 10px; line-height: 1.4; color: var(--text-secondary); }
    .hc-sub a { color: var(--brand-text); font-weight: 600; text-decoration: none; }
    .hc-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr)); gap: 12px; align-items: start; }
    .side { display: flex; flex-direction: column; gap: 12px; }
    .panel { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 10px; background: var(--bg-surface-subtle); border: 1px solid var(--border-light); }
    .panel-head { display: flex; flex-direction: column; gap: 2px; }
    .panel-head--row { flex-direction: row; align-items: baseline; justify-content: space-between; gap: 12px; }
    .panel-title { margin: 0; font-size: 11px; font-weight: 700; color: var(--text-primary); }
    .panel-sub { font-size: 10px; color: var(--text-muted); }
    .count { font-size: 9.5px; font-weight: 600; color: var(--text-secondary); }

    .rows { display: flex; flex-direction: column; gap: 6px; }
    .row { display: flex; flex-direction: column; gap: 2px; padding: 7px 10px; border-radius: 8px; background: var(--bg-surface); border: 1px solid var(--border); }
    .row--off .row-title, .row--off .row-desc { opacity: 0.55; }
    .row-line { display: flex; align-items: center; gap: 6px; }
    .handle { color: var(--text-disabled); cursor: grab; display: inline-flex; }
    .row-title { flex: 1; font-size: 12px; font-weight: 600; color: var(--text-primary); }
    .row-desc { font-size: 10px; color: var(--text-secondary); line-height: 1.4; padding-left: 20px; }
    .ib { width: 24px; height: 24px; border: none; border-radius: 6px; background: transparent; color: var(--text-label); cursor: pointer;
          display: inline-flex; align-items: center; justify-content: center; }
    .ib:hover:not(:disabled) { background: var(--bg-surface-hover); }
    .ib:disabled { opacity: 0.3; cursor: default; }
    .ib:focus-visible, .chip:focus-visible, .reset:focus-visible { outline: none; box-shadow: var(--ring-focus); }
    .cdk-drag-preview { box-shadow: var(--shadow-lg); border-radius: 8px; }
    .cdk-drag-placeholder { opacity: 0.35; }
    .cdk-drag-animating, .rows.cdk-drop-list-dragging .row:not(.cdk-drag-placeholder) { transition: transform 200ms cubic-bezier(0, 0, 0.2, 1); }

    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chip { display: inline-flex; align-items: center; gap: 4px; min-height: 26px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--border-dark);
            background: var(--bg-surface); color: var(--text-primary); font: inherit; font-size: 10.5px; font-weight: 600; cursor: pointer; }
    .chip--on { background: var(--bg-selected); border-color: var(--primary-300); color: var(--primary-900); }
    .chip:disabled { opacity: 0.45; cursor: not-allowed; }

    .field { display: flex; flex-direction: column; gap: 4px; }
    .field-label { font-size: 10.5px; font-weight: 600; color: var(--text-label); }
    .field-select { max-width: 240px; }
    .field-hint { font-size: 9.5px; color: var(--text-muted); }
    .check { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-primary); cursor: pointer; }
    .check input { width: 14px; height: 14px; margin: 0; }

    .hc-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-top: 2px; }
    .reset { border: none; background: transparent; color: var(--brand-text); font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; padding: 6px 8px; border-radius: 6px; }
    .reset:disabled { color: var(--text-disabled); cursor: default; }
  `]
})
export class HomeCustomiseComponent implements OnInit {
  private api = inject(HomeApiService);
  private toast = inject(ToastService);

  readonly max = MAX_ACTIONS;
  readonly stalledOptions: SelectMenuOption[] = [
    { value: '7', label: '7 days with nothing logged' },
    { value: '14', label: '14 days with nothing logged' },
    { value: '30', label: '30 days with nothing logged' }
  ];

  readonly loaded = signal(false);
  readonly failed = signal(false);
  readonly saving = signal(false);
  readonly customised = signal(false);
  readonly sections = signal<SectionRow[]>([]);
  readonly picked = signal<string[]>([]);
  readonly available = signal<string[]>([]);
  readonly stalled = signal('14');
  readonly teams = signal<HomeTeamChoice[]>([]);
  readonly pickedTeams = signal<string[]>([]);
  private saved = '';

  readonly dirty = computed(() => this.snapshot() !== this.saved);

  ngOnInit(): void {
    this.api.preferences().subscribe({
      next: res => this.apply(res.data),
      error: () => this.failed.set(true)
    });
  }

  label(code: string): string {
    return QUICK_ACTIONS[code]?.label ?? code;
  }

  isPicked(code: string): boolean {
    return this.picked().includes(code);
  }

  toggleAction(code: string): void {
    const now = this.picked();
    if (now.includes(code)) this.picked.set(now.filter(c => c !== code));
    else if (now.length < MAX_ACTIONS) this.picked.set([...now, code]);
  }

  teamPicked(t: HomeTeamChoice): boolean {
    return this.pickedTeams().includes(t.id);
  }

  toggleTeam(t: HomeTeamChoice): void {
    const now = this.pickedTeams();
    if (now.includes(t.id)) { if (now.length > 1) this.pickedTeams.set(now.filter(id => id !== t.id)); }
    else this.pickedTeams.set([...now, t.id]);
  }

  toggle(i: number): void {
    this.sections.update(list => list.map((s, j) => j === i ? { ...s, on: !s.on } : s));
  }

  move(i: number, step: number): void {
    const list = [...this.sections()];
    const j = i + step;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    this.sections.set(list);
  }

  drop(e: CdkDragDrop<SectionRow[]>): void {
    const list = [...this.sections()];
    moveItemInArray(list, e.previousIndex, e.currentIndex);
    this.sections.set(list);
  }

  save(): void {
    this.saving.set(true);
    const all = this.teams().map(t => t.id);
    const chosen = this.pickedTeams();
    this.api.savePreferences({
      sectionOrder: this.sections().map(s => s.key),
      hiddenSections: this.sections().filter(s => !s.on).map(s => s.key),
      // keep the order of the chips, not the order they were clicked
      quickActions: this.available().filter(a => this.picked().includes(a)),
      stalledDays: Number(this.stalled()),
      teamIds: chosen.length === all.length ? [] : chosen
    }).subscribe({
      next: res => { this.apply(res.data); this.saving.set(false); this.toast.success('Home saved.'); },
      error: err => { this.saving.set(false); this.toast.error(err, 'Your Home choices could not be saved.'); }
    });
  }

  cancel(): void {
    this.restore(this.saved);
  }

  reset(): void {
    this.saving.set(true);
    this.api.resetPreferences().subscribe({
      next: res => { this.apply(res.data); this.saving.set(false); this.toast.success('Home is back to your role\'s default.'); },
      error: () => { this.saving.set(false); this.toast.error('Home could not be reset.'); }
    });
  }

  private apply(v: HomePrefsView): void {
    const hidden = new Set(v.prefs.hiddenSections);
    this.sections.set(v.prefs.sectionOrder.map(k => ({ key: k, ...SECTION_TEXT[k], on: !hidden.has(k) })));
    this.available.set(v.availableActions.filter(a => !!QUICK_ACTIONS[a]));
    this.picked.set(v.prefs.quickActions.filter(a => !!QUICK_ACTIONS[a]));
    this.stalled.set(String(v.prefs.stalledDays));
    this.teams.set(v.managedTeams);
    const managed = v.managedTeams.map(t => t.id);
    const chosen = v.prefs.teamIds.filter(id => managed.includes(id));
    this.pickedTeams.set(chosen.length ? chosen : managed);
    this.customised.set(v.customised);
    this.saved = this.snapshot();
    this.loaded.set(true);
  }

  private snapshot(): string {
    return JSON.stringify({
      s: this.sections().map(s => [s.key, s.on]),
      a: [...this.picked()].sort(),
      d: this.stalled(),
      t: [...this.pickedTeams()].sort()
    });
  }

  private restore(json: string): void {
    if (!json) return;
    const o = JSON.parse(json) as { s: [HomeSection, boolean][]; a: string[]; d: string; t: string[] };
    this.sections.set(o.s.map(([k, on]) => ({ key: k, ...SECTION_TEXT[k], on })));
    this.picked.set(this.available().filter(a => o.a.includes(a)));
    this.stalled.set(o.d);
    this.pickedTeams.set(o.t);
  }
}
