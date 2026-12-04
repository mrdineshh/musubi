import { TestBed } from '@angular/core/testing';
import { PrivacyPageComponent } from './privacy-page.component';

/** The public privacy page (no sign-in needed) shows its full text and nothing unfinished. */
describe('PrivacyPageComponent', () => {
  let page: HTMLElement;

  beforeEach(() => {
    const fixture = TestBed.createComponent(PrivacyPageComponent);
    fixture.detectChanges();
    page = fixture.nativeElement as HTMLElement;
  });

  it('shows the title, the date and who runs Musubi', () => {
    expect(page.querySelector('h1')?.textContent).toContain('Privacy Policy');
    expect(page.textContent).toContain('Last updated');
    expect(page.textContent).toContain('Econz IT Services Private Limited');
  });

  it('has every section of the policy', () => {
    const headings = Array.from(page.querySelectorAll('h2')).map(h => h.textContent?.trim());
    expect(headings).toEqual([
      'What the extension is for',
      'Information the extension handles',
      'Where the information goes',
      'Information kept in your browser',
      'Who can switch the extension on or off',
      'What we do not do',
      'Keeping and deleting information',
      'Security',
      'Changes',
      'Contact'
    ]);
  });

  it('lists what is read in a table with its reason', () => {
    expect(Array.from(page.querySelectorAll('th')).map(h => h.textContent?.trim())).toEqual(['Where', 'What is read', 'Why']);
    expect(page.querySelectorAll('tbody tr').length).toBe(3);
  });

  it('has no placeholders or unfinished text', () => {
    expect(page.textContent).not.toMatch(/TODO|TBD|lorem|\[[A-Z ]+\]|\{\{/i);
  });
});
