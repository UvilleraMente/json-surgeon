import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, model } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import {
  TARGETS,
  escapeHtml,
  findFoldRanges,
  generateFromShape,
  highlightCode,
  type HighlightLanguage,
  type Indent,
  type Shape,
  type TargetLanguage,
} from '../../../core';
import { copyText, downloadText, formatBytes } from '../../shared/browser';
import { ToastService } from '../../services/toast.service';
import { Icon } from '../icon/icon';

export type OutputTab = 'json' | TargetLanguage;

/** Only this much text is rendered (with highlighting); copy/download always use everything. */
const PREVIEW_LIMIT = 200_000;

const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

const LANGUAGE: Record<OutputTab, HighlightLanguage> = {
  json: 'json',
  typescript: 'typescript',
  csharp: 'csharp',
  dart: 'dart',
  'json-schema': 'json',
};

@Component({
  selector: 'app-output-panel',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './output-panel.html',
  styleUrl: './output-panel.scss',
})
export class OutputPanel {
  private readonly sanitizer = inject(DomSanitizer);
  private readonly toast = inject(ToastService);

  readonly output = input('');
  readonly shape = input<Shape | null>(null);
  readonly busy = input(false);

  readonly tab = model<OutputTab>('json');
  readonly indent = model<Indent>(2);
  readonly sortKeys = model(false);
  readonly rootName = model('Root');
  readonly namespace = model('JsonSurgeon.Models');

  protected readonly tabs: readonly { id: OutputTab; label: string }[] = [
    { id: 'json', label: 'Repaired JSON' },
    ...TARGETS.map((t) => ({ id: t.id, label: t.label })),
  ];

  protected readonly indentOptions: readonly { value: Indent; label: string }[] = [
    { value: 2, label: '2 spaces' },
    { value: 4, label: '4 spaces' },
    { value: 'tab', label: 'Tabs' },
    { value: 'minify', label: 'Minify' },
  ];

  protected readonly text = computed(() => {
    const tab = this.tab();
    if (tab === 'json') return this.output();
    const shape = this.shape();
    if (!shape) return '';
    return generateFromShape(shape, tab, { rootName: this.rootName(), namespace: this.namespace() });
  });

  protected readonly truncated = computed(() => this.text().length > PREVIEW_LIMIT);

  private readonly preview = computed(() => {
    const text = this.text();
    return text.length > PREVIEW_LIMIT ? text.slice(0, PREVIEW_LIMIT) : text;
  });

  /** Highlighted lines; strings and comments never span lines in formatted output. */
  private readonly lines = computed(() => {
    const language = LANGUAGE[this.tab()];
    return this.preview()
      .split('\n')
      .map((line) => highlightCode(line, language));
  });

  /** First line → last line of every foldable block. */
  protected readonly folds = computed(() => findFoldRanges(this.preview()));

  /** Lines whose block is collapsed. Resets whenever the output changes. */
  protected readonly collapsed = linkedSignal<ReadonlySet<number>>(() => {
    this.preview();
    return new Set<number>();
  });

  protected readonly gutterDigits = computed(() => String(this.lines().length).length);

  protected readonly html = computed<SafeHtml>(() => {
    const lines = this.lines();
    const folds = this.folds();
    const collapsed = this.collapsed();
    let out = '';
    for (let i = 0; i < lines.length; i++) {
      const end = folds.get(i);
      const closed = end !== undefined && collapsed.has(i);
      const toggle =
        end === undefined
          ? '<span class="fold-pad"></span>'
          : `<button type="button" class="fold${closed ? ' closed' : ''}" data-fold="${i}" tabindex="-1"` +
            ` aria-expanded="${!closed}" aria-label="${closed ? 'Expand' : 'Collapse'} line ${i + 1}">${CHEVRON}</button>`;
      let body = lines[i];
      if (closed) {
        const hidden = end - i - 1;
        body +=
          `<button type="button" class="fold-dots" data-fold="${i}" tabindex="-1" title="Expand">` +
          `${escapeHtml(`… ${hidden.toLocaleString()} line${hidden === 1 ? '' : 's'}`)}</button>` +
          lines[end].replace(/^\s+/, '');
      }
      out += `<div class="ln"><span class="gutter"><span class="num">${i + 1}</span>${toggle}</span><span class="src">${body}</span></div>`;
      if (closed) i = end;
    }
    // Safe: highlightCode HTML-escapes all text; the rest is fixed markup with numeric attributes.
    return this.sanitizer.bypassSecurityTrustHtml(out);
  });

  protected readonly size = computed(() => formatBytes(new Blob([this.text()]).size));

  protected readonly fileName = computed(() => {
    const tab = this.tab();
    const root = this.rootName().trim() || 'Root';
    switch (tab) {
      case 'json':
        return 'repaired.json';
      case 'typescript':
        return `${kebab(root)}.ts`;
      case 'csharp':
        return `${root.replace(/[^\w]/g, '') || 'Root'}.cs`;
      case 'dart':
        return `${kebab(root).replace(/-/g, '_')}.dart`;
      case 'json-schema':
        return `${kebab(root)}.schema.json`;
    }
  });

  protected onCodeClick(event: MouseEvent): void {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-fold]');
    if (!target) return;
    const line = Number(target.dataset['fold']);
    const next = new Set(this.collapsed());
    if (!next.delete(line)) next.add(line);
    this.collapsed.set(next);
  }

  /** Folds every block except the outermost one, so the top-level keys stay visible. */
  protected collapseAll(): void {
    this.collapsed.set(new Set([...this.folds().keys()].filter((line) => line > 0)));
  }

  protected expandAll(): void {
    this.collapsed.set(new Set());
  }

  protected onIndentChange(event: Event): void {
    const raw = (event.target as HTMLSelectElement).value;
    this.indent.set(raw === 'tab' || raw === 'minify' ? raw : (Number(raw) as 2 | 4));
  }

  protected async copy(): Promise<void> {
    const ok = await copyText(this.text());
    this.toast.show(ok ? 'Copied to clipboard' : 'Could not access the clipboard', ok ? 'success' : 'error');
  }

  protected download(): void {
    const mime = this.tab() === 'json' || this.tab() === 'json-schema' ? 'application/json' : 'text/plain';
    downloadText(this.fileName(), this.text(), mime);
  }

  protected inputValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}

function kebab(name: string): string {
  return (
    name
      .replace(/([a-z\d])([A-Z])/g, '$1-$2')
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase() || 'root'
  );
}
