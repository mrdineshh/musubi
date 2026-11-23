import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MusubiSymbolComponent, MusubiWordmarkComponent } from '../../shared/components/musubi-logo/musubi-logo.component';

/**
 * Public privacy policy of the Musubi browser extension (https://musubi.econz.ai/privacy). No sign-in needed: the
 * Chrome Web Store and everyone else must be able to read it. Keep it in step with docs/chrome-web-store/PRIVACY_POLICY.md.
 */
@Component({
  selector: 'crm-privacy-page',
  standalone: true,
  imports: [MusubiSymbolComponent, MusubiWordmarkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pp">
      <header class="pp-brand">
        <crm-musubi-symbol [size]="30" [decorative]="true"></crm-musubi-symbol>
        <crm-musubi-wordmark [height]="20"></crm-musubi-wordmark>
      </header>
      <main class="pp-card">
        <h1>Musubi browser extension: Privacy Policy</h1>
        <p class="muted">Last updated: 23 November 2026</p>

        <p>This policy explains what the <strong>Musubi browser extension</strong> ("the extension") does with information. The extension is part of
          <strong>Musubi</strong>, the customer-relationship system run by <strong>Econz IT Services Private Limited</strong> ("Econz", "we"). It is
          for Econz employees and contractors who have been given a Musubi account and have been switched on for the extension by an Econz
          administrator. It does nothing for anyone else.</p>

        <h2>What the extension is for</h2>
        <p>The extension adds a small side panel to Gmail and Google Calendar. Next to an email or an event it shows who the person is in
          Musubi, and lets you save that email conversation or meeting to the right customer record, or create a new contact, without leaving Google.</p>

        <h2>Information the extension handles</h2>
        <p>Only while you have Gmail or Google Calendar open and are signed in to Musubi:</p>
        <table>
          <thead><tr><th>Where</th><th>What is read</th><th>Why</th></tr></thead>
          <tbody>
            <tr><td>Gmail, the conversation you have open</td>
              <td>Sender and participant email addresses, the message and conversation identifiers, and (when the conversation is saved to Musubi) the subject, message text and recipients</td>
              <td>To recognise the customer contact and save the conversation to their record</td></tr>
            <tr><td>Google Calendar, the event you have open</td>
              <td>The event identifier, title, organiser and attendee email addresses</td>
              <td>To link the meeting to the right customer and to offer "add attendee as contact"</td></tr>
            <tr><td>Your Musubi account</td>
              <td>Your name, email address, profile picture and a short-lived sign-in token, handed to the extension by the Musubi web page you are signed in to</td>
              <td>To act as you, with exactly the access you already have in Musubi</td></tr>
          </tbody>
        </table>
        <p>The extension does <strong>not</strong> read mail you have not opened, does not read your whole mailbox or calendar by itself, and does
          not read any other website. When you open a conversation with a person who is already a Musubi contact, the conversation is saved to
          that contact's record automatically; for anyone else, nothing is saved unless you choose to.</p>

        <h2>Where the information goes</h2>
        <p>It is sent over an encrypted connection (HTTPS) only to the Musubi servers operated by Econz on Google Cloud (region: Mumbai, India).
          It is <strong>not</strong> sent to any other company, advertiser, data broker or analytics service. The extension contains no advertising,
          no tracking and no analytics, and it does not download or run code from anywhere other than the extension package itself.</p>
        <p>What is saved in Musubi (email conversations, meetings, contacts) is stored in Econz's Musubi database and is visible to the Econz
          colleagues whom Musubi's own access rules allow to see that customer's records. Musubi's Google access (for reading and sending mail on
          your behalf) is connected separately by you inside Musubi, and is protected by encryption at rest.</p>

        <h2>Information kept in your browser</h2>
        <p>The extension keeps in the browser's extension storage on your computer: the sign-in token and your name and email (to stay signed in;
          cleared when you sign out of Musubi or remove the extension), whether the extension is switched on for you, and small display preferences
          such as the position and width of the panel. This stays on your computer.</p>

        <h2>Who can switch the extension on or off</h2>
        <p>An Econz administrator decides in Musubi who sees the extension. If you are not switched on, the extension shows nothing in Gmail or
          Calendar and sends nothing.</p>

        <h2>What we do not do</h2>
        <ul>
          <li>We do not sell or rent information, and do not use it for advertising or for credit or lending decisions.</li>
          <li>We do not let people read your email other than as described above and under Musubi's access rules.</li>
          <li>We do not use information from Gmail or Calendar to train general-purpose AI models.</li>
        </ul>

        <h2>Keeping and deleting information</h2>
        <p>Conversations, meetings and contacts saved to Musubi are kept for as long as the customer record exists, and can be deleted by Econz on
          request or when the record is deleted. Removing the extension deletes everything it stored in your browser. To ask for something to be
          corrected or deleted, contact the Musubi administrators at Econz.</p>

        <h2>Security</h2>
        <p>Connections use HTTPS. Sign-in uses your Econz Google Workspace account. Stored Google access tokens are encrypted. Access to the
          extension's server functions is checked on the server for every request, not only in the extension.</p>

        <h2>Changes</h2>
        <p>If this policy changes we will update the date above and, for changes that matter, tell Musubi users in the app.</p>

        <h2>Contact</h2>
        <p>Econz IT Services Private Limited. For questions about this policy, contact the Musubi administrators at Econz.</p>
      </main>
    </div>
  `,
  styles: [`
    :host { display: block; min-height: 100vh; background: var(--bg-base); color: var(--text-primary); }
    .pp { max-width: 820px; margin: 0 auto; padding: 28px 16px 56px; }
    .pp-brand { display: flex; align-items: center; gap: 10px; margin-bottom: 20px; }
    .pp-card { background: var(--bg-surface); border: 1px solid var(--border); border-radius: 14px; box-shadow: var(--shadow-sm); padding: 28px 28px 32px; line-height: 1.6; font-size: 15px; }
    h1 { margin: 0 0 4px; font-size: 24px; color: var(--text-heading); }
    h2 { margin: 26px 0 8px; font-size: 17px; color: var(--text-heading); }
    p { margin: 0 0 12px; color: var(--text-secondary); }
    ul { margin: 0 0 12px; padding-left: 22px; color: var(--text-secondary); }
    li { margin-bottom: 6px; }
    .muted { color: var(--text-muted); font-size: 13px; margin-bottom: 18px; }
    table { width: 100%; border-collapse: collapse; margin: 6px 0 14px; font-size: 14px; }
    th, td { text-align: left; vertical-align: top; padding: 9px 10px; border: 1px solid var(--border); color: var(--text-secondary); }
    th { background: var(--bg-surface-subtle); color: var(--text-heading); font-weight: 600; }
    strong { color: var(--text-primary); }
    @media (max-width: 600px) { .pp-card { padding: 20px 16px 24px; } table { font-size: 13px; } }
  `]
})
export class PrivacyPageComponent {}
