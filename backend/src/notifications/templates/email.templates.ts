import { NotificationEnvelope } from '../notification-channel';

interface RenderedEmail {
  html: string;
  text: string;
}

/**
 * BE-079: provider-agnostic email templates.
 *
 * Uses tagged template literals (no external templating dependency). Each
 * notification type that can be emailed has both an HTML and a plain-text
 * version. Unknown types fall back to the generic template.
 */
export function renderEmailTemplate(
  envelope: NotificationEnvelope,
): RenderedEmail {
  switch (envelope.type) {
    case 'SUBMISSION_PAID':
      return renderSubmissionPaid(envelope);
    case 'SUBMISSION_REJECTED':
      return renderSubmissionRejected(envelope);
    case 'SUBMISSION_RECEIVED':
      return renderSubmissionReceived(envelope);
    case 'PROOF_VERIFIED':
      return renderProofVerified(envelope);
    case 'PROOF_REJECTED':
      return renderProofRejected(envelope);
    case 'DISPUTE_OPENED':
      return renderDisputeOpened(envelope);
    case 'DISPUTE_RESOLVED':
      return renderDisputeResolved(envelope);
    case 'MISSION_EXPIRING':
    case 'MISSION_DEADLINE_REMINDER':
      return renderMissionExpiring(envelope);
    case 'TIP_RECEIVED':
      return renderTipReceived(envelope);
    case 'BADGE_EARNED':
      return renderBadgeEarned(envelope);
    default:
      return renderGeneric(envelope);
  }
}

function wrap(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escHtml(title)}</title>
  <style>
    body { font-family: sans-serif; background: #f9f9f9; margin: 0; padding: 0; }
    .container { max-width: 600px; margin: 40px auto; background: #fff; border-radius: 8px; padding: 32px; }
    h1 { font-size: 20px; color: #1a1a1a; }
    p { color: #444; line-height: 1.6; }
    .footer { margin-top: 32px; font-size: 12px; color: #aaa; }
  </style>
</head>
<body>
  <div class="container">
    <h1>${escHtml(title)}</h1>
    ${body}
    <div class="footer">You are receiving this because you have notifications enabled on Quid.</div>
  </div>
</body>
</html>`;
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderSubmissionPaid(e: NotificationEnvelope): RenderedEmail {
  const amount = e.rewardAmount ?? '';
  const token = e.rewardToken ?? '';
  const html = wrap(
    e.subject,
    `<p>${escHtml(e.body)}</p>
     <p>Amount paid: <strong>${escHtml(amount)} ${escHtml(token)}</strong></p>`,
  );
  const text = `${e.subject}\n\n${e.body}\n\nAmount paid: ${amount} ${token}`;
  return { html, text };
}

function renderSubmissionRejected(e: NotificationEnvelope): RenderedEmail {
  const reason = e.rejectionReason ? `\n\nReason: ${e.rejectionReason}` : '';
  const reasonHtml = e.rejectionReason
    ? `<p><strong>Reason:</strong> ${escHtml(e.rejectionReason)}</p>`
    : '';
  const html = wrap(e.subject, `<p>${escHtml(e.body)}</p>${reasonHtml}`);
  const text = `${e.subject}\n\n${e.body}${reason}`;
  return { html, text };
}

function renderSubmissionReceived(e: NotificationEnvelope): RenderedEmail {
  const html = wrap(e.subject, `<p>${escHtml(e.body)}</p>`);
  const text = `${e.subject}\n\n${e.body}`;
  return { html, text };
}

function renderProofVerified(e: NotificationEnvelope): RenderedEmail {
  const html = wrap(e.subject, `<p>${escHtml(e.body)}</p>`);
  const text = `${e.subject}\n\n${e.body}`;
  return { html, text };
}

function renderProofRejected(e: NotificationEnvelope): RenderedEmail {
  const html = wrap(e.subject, `<p>${escHtml(e.body)}</p>`);
  const text = `${e.subject}\n\n${e.body}`;
  return { html, text };
}

function renderDisputeOpened(e: NotificationEnvelope): RenderedEmail {
  const html = wrap(e.subject, `<p>${escHtml(e.body)}</p>`);
  const text = `${e.subject}\n\n${e.body}`;
  return { html, text };
}

function renderDisputeResolved(e: NotificationEnvelope): RenderedEmail {
  const html = wrap(e.subject, `<p>${escHtml(e.body)}</p>`);
  const text = `${e.subject}\n\n${e.body}`;
  return { html, text };
}

function renderMissionExpiring(e: NotificationEnvelope): RenderedEmail {
  const html = wrap(e.subject, `<p>${escHtml(e.body)}</p>`);
  const text = `${e.subject}\n\n${e.body}`;
  return { html, text };
}

function renderTipReceived(e: NotificationEnvelope): RenderedEmail {
  const html = wrap(e.subject, `<p>${escHtml(e.body)}</p>`);
  const text = `${e.subject}\n\n${e.body}`;
  return { html, text };
}

function renderBadgeEarned(e: NotificationEnvelope): RenderedEmail {
  const html = wrap(e.subject, `<p>${escHtml(e.body)}</p>`);
  const text = `${e.subject}\n\n${e.body}`;
  return { html, text };
}

function renderGeneric(e: NotificationEnvelope): RenderedEmail {
  const html = wrap(e.subject, `<p>${escHtml(e.body)}</p>`);
  const text = `${e.subject}\n\n${e.body}`;
  return { html, text };
}
