import {
  Component,
  Input,
  Output,
  EventEmitter,
  forwardRef,
  ElementRef,
  ViewChild,
  AfterViewInit,
  OnChanges,
  SimpleChanges,
  signal,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ControlValueAccessor, NG_VALUE_ACCESSOR, FormsModule } from '@angular/forms';
import { DomSanitizer } from '@angular/platform-browser';

@Component({
  selector: 'crm-rich-text-editor',
  standalone: true,
  imports: [CommonModule, FormsModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => RichTextEditorComponent),
      multi: true
    }
  ],
  template: `
    <div class="rich-editor-wrapper" [class.focused]="isFocused()" [class.toolbar-bottom]="toolbarPosition === 'bottom'">
      
      <!-- Top Toolbar (if toolbarPosition is 'top') -->
      <ng-container *ngIf="toolbarPosition === 'top' && showToolbar()">
        <ng-container *ngTemplateOutlet="toolbarTpl"></ng-container>
      </ng-container>

      <!-- Editable Content Area -->
      <div
        #editorBody
        class="rich-editor-content"
        contenteditable="true"
        [attr.placeholder]="placeholder"
        [style.min-height.px]="minHeight"
        (input)="onEditorInput()"
        (blur)="onEditorBlur()"
        (focus)="onEditorFocus()"
        (keydown)="onKeydown($event)">
      </div>

      <!-- Bottom Toolbar (if toolbarPosition is 'bottom') -->
      <ng-container *ngIf="toolbarPosition === 'bottom' && showToolbar()">
        <ng-container *ngTemplateOutlet="toolbarTpl"></ng-container>
      </ng-container>

      <!-- Reusable Toolbar Template -->
      <ng-template #toolbarTpl>
        <div class="rich-editor-toolbar" (mousedown)="$event.preventDefault()">
          <!-- History -->
          <div class="tool-group">
            <button type="button" class="t-btn" (click)="exec('undo')" title="Undo (Ctrl+Z)">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7v6h6"></path><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"></path></svg>
            </button>
            <button type="button" class="t-btn" (click)="exec('redo')" title="Redo (Ctrl+Y)">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 7v6h-6"></path><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7"></path></svg>
            </button>
          </div>

          <div class="t-divider"></div>

          <!-- Formatting (B / I / U / S) -->
          <div class="tool-group">
            <button type="button" class="t-btn font-bold" (click)="exec('bold')" title="Bold (Ctrl+B)">
              <strong>B</strong>
            </button>
            <button type="button" class="t-btn font-italic" (click)="exec('italic')" title="Italic (Ctrl+I)">
              <em>I</em>
            </button>
            <button type="button" class="t-btn font-underline" (click)="exec('underline')" title="Underline (Ctrl+U)">
              <u>U</u>
            </button>
            <button type="button" class="t-btn font-strike" (click)="exec('strikeThrough')" title="Strikethrough">
              <s>S</s>
            </button>
          </div>

          <div class="t-divider"></div>

          <!-- Text & Highlight Color -->
          <div class="tool-group">
            <div class="color-picker-wrap" title="Text Color">
              <span class="color-indicator-text" [style.color]="selectedTextColor()">A</span>
              <input type="color" class="hidden-color-input" [value]="selectedTextColor()" (input)="onTextColorChange($event)" />
            </div>
            <div class="color-picker-wrap" title="Highlight Color">
              <span class="color-indicator-bg" [style.background]="selectedBgColor()">✎</span>
              <input type="color" class="hidden-color-input" [value]="selectedBgColor()" (input)="onBgColorChange($event)" />
            </div>
          </div>

          <div class="t-divider"></div>

          <!-- Alignment -->
          <div class="tool-group">
            <button type="button" class="t-btn" (click)="exec('justifyLeft')" title="Align Left">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="17" y1="10" x2="3" y2="10"></line><line x1="21" y1="6" x2="3" y2="6"></line><line x1="21" y1="14" x2="3" y2="14"></line><line x1="17" y1="18" x2="3" y2="18"></line></svg>
            </button>
            <button type="button" class="t-btn" (click)="exec('justifyCenter')" title="Align Center">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="10" x2="6" y2="10"></line><line x1="21" y1="6" x2="3" y2="6"></line><line x1="21" y1="14" x2="3" y2="14"></line><line x1="18" y1="18" x2="6" y2="18"></line></svg>
            </button>
            <button type="button" class="t-btn" (click)="exec('justifyRight')" title="Align Right">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="21" y1="10" x2="7" y2="10"></line><line x1="21" y1="6" x2="3" y2="6"></line><line x1="21" y1="14" x2="3" y2="14"></line><line x1="21" y1="18" x2="7" y2="18"></line></svg>
            </button>
          </div>

          <div class="t-divider"></div>

          <!-- Lists & Indent -->
          <div class="tool-group">
            <button type="button" class="t-btn" (click)="exec('insertUnorderedList')" title="Bulleted List">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
            </button>
            <button type="button" class="t-btn" (click)="exec('insertOrderedList')" title="Numbered List">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="10" y1="6" x2="21" y2="6"></line><line x1="10" y1="12" x2="21" y2="12"></line><line x1="10" y1="18" x2="21" y2="18"></line><path d="M4 6h1v4"></path><path d="M4 10h2"></path><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"></path></svg>
            </button>
            <button type="button" class="t-btn" (click)="exec('outdent')" title="Decrease Indent">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="7 8 3 12 7 16"></polyline><line x1="21" y1="18" x2="11" y2="18"></line><line x1="21" y1="6" x2="11" y2="6"></line><line x1="21" y1="12" x2="3" y2="12"></line></svg>
            </button>
            <button type="button" class="t-btn" (click)="exec('indent')" title="Increase Indent">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="17 8 21 12 17 16"></polyline><line x1="3" y1="18" x2="13" y2="18"></line><line x1="3" y1="6" x2="13" y2="6"></line><line x1="3" y1="12" x2="21" y2="12"></line></svg>
            </button>
          </div>

          <div class="t-divider"></div>

          <!-- Link / Image & Emojis -->
          <div class="tool-group">
            <div class="emoji-popover-wrap">
              <button type="button" class="t-btn" (mousedown)="$event.preventDefault()" (click)="toggleUrlPopover('link')" title="Insert Link (Ctrl+K)">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
              </button>
              <button type="button" class="t-btn" (mousedown)="$event.preventDefault()" (click)="toggleUrlPopover('image')" title="Insert Image URL">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
              </button>

              <div *ngIf="showUrlPopover()" class="url-dropdown-popover" (mousedown)="$event.stopPropagation()">
                <span class="url-dropdown-label">{{ showUrlPopover() === 'link' ? 'Insert Link URL' : 'Insert Image URL' }}</span>
                <div class="url-dropdown-row">
                  <input
                    type="text"
                    class="url-dropdown-input"
                    [(ngModel)]="urlInputValue"
                    (keydown.enter)="$event.preventDefault(); $event.stopPropagation(); applyUrlInsert()"
                    placeholder="https://" />
                  <button type="button" class="url-apply-btn" (click)="applyUrlInsert()">Apply</button>
                  <button type="button" class="url-cancel-btn" (click)="closeUrlPopover()">✕</button>
                </div>
              </div>
            </div>
            
            <!-- Emoji Picker Popover -->
            <div class="emoji-popover-wrap">
              <button type="button" class="t-btn" (click)="showEmojiPicker.update(v => !v)" title="Insert Emoji">
                <span style="font-size: 12px; line-height: 1;">😊</span>
              </button>
              <div *ngIf="showEmojiPicker()" class="emoji-dropdown">
                <button *ngFor="let em of emojiList" type="button" class="emoji-btn" (mousedown)="$event.preventDefault()" (click)="insertEmoji(em)">
                  {{ em }}
                </button>
              </div>
            </div>

            <button type="button" class="t-btn" (click)="exec('removeFormat')" title="Clear Formatting">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
          </div>
        </div>
      </ng-template>
    </div>
  `,
  styles: [`
    .rich-editor-wrapper {
      display: flex;
      flex-direction: column;
      background: var(--bg-surface);
      border: 1px solid var(--border-dark);
      border-radius: var(--radius-lg, 11px);
      overflow: hidden;
      transition: border-color var(--transition, 0.15s ease), box-shadow var(--transition, 0.15s ease);
      height: 100%;
    }
    .rich-editor-wrapper.focused {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.14);
    }
    .rich-editor-wrapper.toolbar-bottom {
      border: none;
    }

    /* Toolbar */
    .rich-editor-toolbar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 2px;
      padding: 3px 6px;
      background: var(--bg-surface-subtle);
      border-bottom: 1px solid var(--border);
      user-select: none;
      flex-shrink: 0;
    }
    .toolbar-bottom .rich-editor-toolbar {
      border-bottom: none;
      border-top: 1px solid var(--border);
    }

    .tool-group {
      display: flex;
      align-items: center;
      gap: 2px;
    }

    .t-divider {
      width: 1px;
      height: 14px;
      background: var(--border);
      margin: 0 3px;
    }

    .t-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      padding: 0;
      background: transparent;
      border: 1px solid transparent;
      border-radius: 6px;
      color: var(--text-secondary);
      cursor: pointer;
      font-size: 10px;
      transition: all var(--transition, 0.12s ease);
    }
    .t-btn:hover {
      background: var(--bg-surface);
      border-color: var(--border-dark);
      color: var(--text-primary);
      box-shadow: 0 1px 2px rgba(0,0,0,0.04);
    }
    .t-btn:active {
      background: var(--primary-50);
    }
    .t-btn.active {
      background: var(--primary-100);
      color: var(--brand-text);
      border-color: var(--primary-300);
      font-weight: 600;
    }

    /* Color picker buttons */
    .color-picker-wrap {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 20px;
      height: 20px;
      border-radius: 5px;
      cursor: pointer;
      border: 1px solid transparent;
      transition: all 0.12s ease;
    }
    .color-picker-wrap:hover {
      background: var(--bg-surface);
      border-color: var(--border-dark);
    }
    .color-indicator-text {
      font-weight: 700;
      font-size: 10.5px;
      text-decoration: underline;
      line-height: 1;
    }
    .color-indicator-bg {
      font-size: 9.5px;
      padding: 1px 2px;
      border-radius: 2px;
      line-height: 1;
    }
    .hidden-color-input {
      position: absolute;
      inset: 0;
      opacity: 0;
      cursor: pointer;
      width: 100%;
      height: 100%;
    }

    /* Emoji Popover */
    .emoji-popover-wrap {
      position: relative;
    }
    .emoji-dropdown {
      position: absolute;
      bottom: 100%;
      left: 0;
      margin-bottom: 3px;
      background: var(--bg-surface);
      border: 1px solid var(--border-dark);
      border-radius: 8px;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.12);
      padding: 4px;
      display: grid;
      grid-template-columns: repeat(4, 22px);
      gap: 3px;
      z-index: 100;
    }
    .emoji-btn {
      width: 22px;
      height: 22px;
      border: none;
      background: transparent;
      border-radius: 5px;
      font-size: 11px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: background 0.1s ease;
    }
    .emoji-btn:hover {
      background: var(--info-bg);
    }

    /* URL Popover */
    .url-dropdown-popover {
      position: absolute;
      bottom: 100%;
      left: 0;
      margin-bottom: 4px;
      background: var(--bg-surface);
      border: 1px solid var(--border-dark);
      border-radius: 8px;
      box-shadow: 0 10px 25px -4px rgba(10, 14, 35, 0.14), 0 4px 10px -2px rgba(10, 14, 35, 0.06);
      padding: 8px 10px;
      z-index: 100;
      width: 260px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .url-dropdown-label {
      font-size: 10px;
      font-weight: 700;
      color: var(--text-primary);
    }
    .url-dropdown-row {
      display: flex;
      gap: 4px;
      align-items: center;
    }
    .url-dropdown-input {
      flex: 1;
      height: 26px;
      padding: 0 8px;
      font-size: 10.5px;
      border: 1px solid var(--border-dark);
      border-radius: 6px;
      outline: none;
      transition: border-color var(--transition, 0.15s ease), box-shadow var(--transition, 0.15s ease);
      box-sizing: border-box;
    }
    .url-dropdown-input:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.14);
    }
    .url-apply-btn {
      height: 26px;
      padding: 0 10px;
      background: var(--primary);
      color: var(--text-on-primary);
      border: none;
      border-radius: 6px;
      font-size: 10px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color var(--transition, 0.15s ease);
    }
    .url-apply-btn:hover {
      background: var(--primary-hover);
    }
    .url-cancel-btn {
      height: 26px;
      padding: 0 7px;
      background: transparent;
      color: var(--text-muted);
      border: none;
      border-radius: 6px;
      font-size: 11px;
      cursor: pointer;
    }
    .url-cancel-btn:hover {
      background: var(--bg-surface-subtle);
      color: var(--text-primary);
    }

    /* Content Area */
    .rich-editor-content {
      padding: 8px 10px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 10.5px;
      line-height: 1.45;
      color: var(--email-ink);
      background: var(--email-paper);
      outline: none;
      word-break: break-word;
      overflow-y: auto;
      flex: 1;
    }

    .rich-editor-content[placeholder]:empty:before {
      content: attr(placeholder);
      color: var(--email-muted);
      pointer-events: none;
      display: block;
    }

    .rich-editor-content img {
      max-width: 100%;
      height: auto;
      border-radius: 5px;
    }

    .rich-editor-content a {
      color: var(--email-link);
      text-decoration: underline;
    }

    .rich-editor-content p {
      margin: 0 0 6px 0;
    }
    .rich-editor-content p:last-child {
      margin-bottom: 0;
    }
    .rich-editor-content ul,
    .rich-editor-content ol {
      margin: 4px 0;
      padding-left: 16px;
    }
    .rich-editor-content blockquote {
      margin: 6px 0;
      padding-left: 8px;
      border-left: 2px solid var(--border-dark);
      color: var(--text-muted);
    }
  `]
})
export class RichTextEditorComponent implements ControlValueAccessor, AfterViewInit, OnChanges {
  @Input() placeholder = 'Compose your email here...';
  @Input() minHeight = 140;
  @Input() toolbarPosition: 'top' | 'bottom' = 'bottom';

  @Output() contentChange = new EventEmitter<string>();

  @ViewChild('editorBody') editorBodyRef?: ElementRef<HTMLDivElement>;

  isFocused = signal(false);
  showToolbar = signal(true);
  showEmojiPicker = signal(false);
  selectedTextColor = signal('#1f2937');
  selectedBgColor = signal('#ffffff');

  emojiList: string[] = ['👍', '❤️', '😊', '🎉', '🔥', '✅', '🚀', '👏', '💡', '📅', '📞', '🤝', '💼', '📌', '✉️', '⭐'];

  private innerHtml = '';
  private onChange: (val: string) => void = () => {};
  private onTouched: () => void = () => {};

  ngAfterViewInit() {
    if (this.editorBodyRef && this.innerHtml) {
      this.editorBodyRef.nativeElement.innerHTML = this.innerHtml;
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['placeholder'] && this.editorBodyRef) {
      this.editorBodyRef.nativeElement.setAttribute('placeholder', this.placeholder);
    }
  }

  writeValue(value: string): void {
    this.innerHtml = value || '';
    if (this.editorBodyRef) {
      if (this.editorBodyRef.nativeElement.innerHTML !== this.innerHtml) {
        this.editorBodyRef.nativeElement.innerHTML = this.innerHtml;
      }
    }
  }

  registerOnChange(fn: (val: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState?(isDisabled: boolean): void {
    if (this.editorBodyRef) {
      this.editorBodyRef.nativeElement.contentEditable = (!isDisabled).toString();
    }
  }

  toggleToolbar() {
    this.showToolbar.update(v => !v);
  }

  exec(command: string, value: string | undefined = undefined) {
    document.execCommand(command, false, value);
    this.onEditorInput();
  }

  onTextColorChange(event: Event) {
    const color = (event.target as HTMLInputElement).value;
    this.selectedTextColor.set(color);
    this.exec('foreColor', color);
  }

  onBgColorChange(event: Event) {
    const color = (event.target as HTMLInputElement).value;
    this.selectedBgColor.set(color);
    this.exec('hiliteColor', color);
  }

  showUrlPopover = signal<'link' | 'image' | null>(null);
  urlInputValue = '';

  /** The selection inside the editor, kept while the URL box has the focus. */
  private savedRange: Range | null = null;

  private saveSelection() {
    const root = this.editorBodyRef?.nativeElement;
    const sel = window.getSelection();
    this.savedRange = root && sel && sel.rangeCount > 0 && root.contains(sel.anchorNode)
      ? sel.getRangeAt(0).cloneRange()
      : null;
  }

  private restoreSelection() {
    const root = this.editorBodyRef?.nativeElement;
    if (!root) return;
    root.focus();
    if (this.savedRange) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(this.savedRange);
    }
  }

  toggleUrlPopover(type: 'link' | 'image') {
    if (this.showUrlPopover() === type) {
      this.closeUrlPopover();
    } else {
      this.saveSelection();
      this.urlInputValue = 'https://';
      this.showUrlPopover.set(type);
    }
  }

  closeUrlPopover() {
    this.showUrlPopover.set(null);
    this.urlInputValue = '';
  }

  applyUrlInsert() {
    const raw = this.urlInputValue.trim();
    const type = this.showUrlPopover();
    this.closeUrlPopover();
    if (type) this.insertUrl(type, raw);
  }

  /**
   * Remembers where the caret (or selection) is in the editor. Tools outside the editor (the email composer's footer)
   * call this before their own popover takes the focus, then insert at that spot.
   */
  rememberSelection() {
    this.saveSelection();
  }

  /** Inserts HTML where the caret was when rememberSelection() was called (at the end when there was none). */
  insertAtRememberedSelection(html: string) {
    const root = this.editorBodyRef?.nativeElement;
    if (!root) return;
    if (this.savedRange) {
      this.restoreSelection();
    } else {
      root.focus();
      const range = document.createRange();
      range.selectNodeContents(root);
      range.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    document.execCommand('insertHTML', false, html);
    this.savedRange = null;
    this.onEditorInput();
  }

  /** Links the remembered selection to the address (or inserts the address as a link), or inserts an image by URL. */
  insertUrl(type: 'link' | 'image', rawUrl: string) {
    const raw = (rawUrl || '').trim();
    const collapsed = !this.savedRange || this.savedRange.collapsed;
    if (!raw || raw === 'https://') return;

    // "example.com" means https://example.com; only web, mail and phone links are accepted.
    const url = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : 'https://' + raw;
    if (!/^(https?:|mailto:|tel:)/i.test(url)) return;

    this.restoreSelection();
    if (type === 'link') {
      if (collapsed) {
        // Nothing selected: insert the address itself as the link text.
        const safe = url.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        this.insertHtmlAtCursor(`<a href="${safe}">${safe}</a>`);
      } else {
        this.exec('createLink', url);
      }
    } else if (type === 'image') {
      this.exec('insertImage', url);
    }
  }

  insertLink() {
    this.toggleUrlPopover('link');
  }

  insertImage() {
    this.toggleUrlPopover('image');
  }

  insertEmoji(emoji: string) {
    this.insertHtmlAtCursor(emoji);
    this.showEmojiPicker.set(false);
  }

  insertHtmlAtCursor(html: string) {
    if (!this.editorBodyRef) return;
    this.editorBodyRef.nativeElement.focus();
    document.execCommand('insertHTML', false, html);
    this.onEditorInput();
  }

  onEditorInput() {
    if (!this.editorBodyRef) return;
    const html = this.editorBodyRef.nativeElement.innerHTML;
    // Normalize empty content
    const isCleanEmpty = !html || html === '<p><br></p>' || html === '<br>' || html.trim() === '';
    const cleanVal = isCleanEmpty ? '' : html;
    this.innerHtml = cleanVal;
    this.onChange(cleanVal);
    this.contentChange.emit(cleanVal);
  }

  onEditorFocus() {
    this.isFocused.set(true);
  }

  onEditorBlur() {
    this.isFocused.set(false);
    this.onTouched();
  }

  onKeydown(event: KeyboardEvent) {
    // Keyboard shortcuts
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === 'b') {
        event.preventDefault();
        this.exec('bold');
      } else if (key === 'i') {
        event.preventDefault();
        this.exec('italic');
      } else if (key === 'u') {
        event.preventDefault();
        this.exec('underline');
      } else if (key === 'k') {
        event.preventDefault();
        this.insertLink();
      } else if (key === 'z') {
        event.preventDefault();
        this.exec('undo');
      } else if (key === 'y') {
        event.preventDefault();
        this.exec('redo');
      }
    }
  }

  getHtml(): string {
    return this.innerHtml;
  }

  setHtml(html: string) {
    this.writeValue(html);
  }
}
