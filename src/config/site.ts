/**
 * Single source of truth for brand copy, outbound links and navigation.
 *
 * Outbound URLs belong to NaaB Tech; nothing in the UI may invent a
 * destination, and any entry with an empty `url` renders as a disabled "Soon"
 * control instead of a dead link.
 */

export type SocialId = 'telegram' | 'instagram' | 'linkedin' | 'x' | 'github';

export interface SocialLink {
  id: SocialId;
  label: string;
  /** Full https URL, or '' while the account does not exist yet. */
  url: string;
}

export interface NavLink {
  label: string;
  href: string;
}

export interface SiteConfig {
  brand: string;
  product: string;
  descriptor: string;
  tagline: string;
  description: string;
  socials: SocialLink[];
  parent: { name: string; url: string };
  footerNav: NavLink[];
  headerNav: NavLink[];
}

export const SITE: SiteConfig = {
  brand: 'NaaB Smurf',
  product: 'NaaB Smurf Draft Lab',
  descriptor: 'DOTA 2 DRAFT LAB',
  tagline: 'Read the draft. Make the pick.',
  description:
    'Dota 2 draft intelligence: simulate Captains Mode, build both lineups and see the matchup, mechanic and trade-off behind every recommendation.',
  socials: [
    { id: 'telegram', label: 'Telegram', url: 'https://t.me/NaaBTech' },
    { id: 'instagram', label: 'Instagram', url: 'https://instagram.com/naabtech.ir' },
    { id: 'linkedin', label: 'LinkedIn', url: 'https://linkedin.com/company/naabtech' },
    { id: 'x', label: 'X', url: 'https://x.com/naabtech' },
    { id: 'github', label: 'GitHub', url: 'https://github.com/NaaBTech' },
  ],
  parent: { name: 'NaaB Tech', url: 'https://naabtech.ir' },
  /** Rendered by SiteFooter; every href must exist as a section id on the home page. */
  footerNav: [
    { label: 'Dota 2', href: '#dota2' },
    { label: 'Method', href: '#method' },
    { label: 'Data', href: '#data' },
  ],
  headerNav: [
    { label: 'Dota 2', href: '#dota2' },
    { label: 'Method', href: '#method' },
    { label: 'Data', href: '#data' },
  ],
};

/** Only absolute http(s) destinations are treated as live. */
export function isConfiguredUrl(url: string): boolean {
  return /^https?:\/\/\S+$/i.test(url.trim());
}

export function socialHref(link: SocialLink): string | null {
  return isConfiguredUrl(link.url) ? link.url.trim() : null;
}

export function currentYear(now: Date = new Date()): number {
  return now.getFullYear();
}

/** `© 2026 NaaB Smurf. All rights reserved.` — computed, never hardcoded. */
export function copyrightLine(now?: Date): string {
  return `© ${currentYear(now)} ${SITE.brand}. All rights reserved.`;
}
