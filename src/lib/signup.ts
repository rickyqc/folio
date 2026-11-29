// Newsletter signup forms that post straight to the owner's provider: a plain HTML form,
// so the page loads nothing from the provider and needs no JavaScript.

export type SignupProvider = 'buttondown' | 'kit' | 'mailchimp' | 'substack';

export interface SignupForm {
  action: string;
  method: 'post' | 'get';
  /** The name each provider expects for the email field. */
  field: string;
}

export function signupForm(
  provider: SignupProvider,
  account: string | undefined,
  url: string | undefined,
): SignupForm {
  const id = encodeURIComponent(account ?? '');
  switch (provider) {
    case 'buttondown':
      return {
        action: `https://buttondown.com/api/emails/embed-subscribe/${id}`,
        method: 'post',
        field: 'email',
      };
    case 'kit':
      return {
        action: `https://app.kit.com/forms/${id}/subscriptions`,
        method: 'post',
        field: 'email_address',
      };
    case 'mailchimp':
      return { action: url ?? '', method: 'post', field: 'EMAIL' };
    case 'substack':
      // Opens the publication's subscribe page with the email filled in, one tap from done.
      return { action: `https://${id}.substack.com/subscribe`, method: 'get', field: 'email' };
  }
}

export type Newsletter =
  | { provider: Exclude<SignupProvider, 'mailchimp'>; account: string }
  | { provider: 'mailchimp'; url: string };

const NAME = /^[\w-]+$/;

/**
 * The service and account behind a newsletter address someone already has, like
 * janepark.substack.com or buttondown.com/janepark, or null when it isn't one Folio can post to.
 * Used by the config builder, so people paste one link instead of learning each service's fields.
 */
export function parseNewsletter(input: string): Newsletter | null {
  const value = input.trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const parts = url.pathname.split('/').filter(Boolean);

  const substack = /^([\w-]+)\.substack\.com$/.exec(host)?.[1];
  if (substack) return { provider: 'substack', account: substack };

  if (host === 'buttondown.com' || host === 'buttondown.email') {
    // buttondown.com/janepark, or the embed form's buttondown.com/api/emails/embed-subscribe/janepark
    const account = parts[0] === 'api' ? parts[3] : parts[0];
    return account && NAME.test(account) ? { provider: 'buttondown', account } : null;
  }

  if (/(^|\.)(convert)?kit\.com$/.test(host)) {
    const i = parts.indexOf('forms');
    const id = i >= 0 ? parts[i + 1] : undefined;
    return id && /^\d+$/.test(id) ? { provider: 'kit', account: id } : null;
  }

  if (/(^|\.)list-manage\.com$/.test(host)) return { provider: 'mailchimp', url: url.href };
  return null;
}

/** A newsletter as the address the builder shows, which parseNewsletter reads back the same. */
export function newsletterAddress(n: Newsletter): string {
  switch (n.provider) {
    case 'substack':
      return `${n.account}.substack.com`;
    case 'buttondown':
      return `buttondown.com/${n.account}`;
    case 'kit':
      return `app.kit.com/forms/${n.account}`;
    case 'mailchimp':
      return n.url;
  }
}
