// Web addresses and social handles people type in: cleaned when they are saved, and checked again
// before they are opened. Used by the server and the browser.

/** A http(s) address, or null. "example.ir/x" is read as https://example.ir/x; javascript: and the like are refused. */
export function cleanUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text || text.length > 2000 || /\s/.test(text)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/:]+:\d+(\/|$)/.test(text) ? text : `https://${text.replace(/^\/+/, '')}`;
  try {
    const url = new URL(withScheme);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname.includes('.')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** A picture: one of our uploads or a http(s) address. */
export function cleanImageUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (/^\/(?!\/)[^\s"'<>\\]*$/.test(text)) return text;
  return cleanUrl(text);
}

export type SocialNetwork = 'instagram' | 'telegram' | 'twitter';
const HOSTS: Record<SocialNetwork, RegExp> = {
  instagram: /^(?:https?:\/\/)?(?:www\.)?instagram\.com\//i,
  telegram: /^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me|telegram\.org)\/(?:s\/)?/i,
  twitter: /^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\//i,
};
const BASES: Record<SocialNetwork, string> = { instagram: 'https://instagram.com/', telegram: 'https://t.me/', twitter: 'https://x.com/' };

/** "@name", "name" or the full profile address, as just the name. Null when it is none of these. */
export function cleanHandle(network: SocialNetwork, value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const handle = value.trim().replace(HOSTS[network], '').replace(/^@/, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
  // Telegram invite links ("+AbC", "joinchat/AbC") are kept too.
  const ok = network === 'telegram' ? /^(?:\+|joinchat\/)?[A-Za-z0-9_-]{1,64}$/ : /^[A-Za-z0-9._]{1,64}$/;
  return ok.test(handle) ? handle : null;
}

export function socialUrl(network: SocialNetwork, value: unknown): string | null {
  const handle = cleanHandle(network, value);
  return handle ? BASES[network] + handle : null;
}
