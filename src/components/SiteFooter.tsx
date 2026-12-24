import {
  SITE,
  copyrightLine,
  isConfiguredUrl,
  socialHref,
  type SiteConfig,
  type SocialLink,
} from '../config/site';
import { DATASET } from '../data/dataset';
import type { DraftMode } from '../domain/types';
import { formatDate } from '../lib/format';
import { interceptSpaClick, labHrefWithMode, routeHref } from '../lib/router';
import { BrandLockup } from './BrandMark';
import { Icon } from './Icon';
import { SocialIcon } from './SocialIcon';

export function SocialButtons({ links }: { links: SocialLink[] }) {
  return (
    <ul className="social-row" aria-label="NaaB Smurf social channels">
      {links.map((link) => {
        const href = socialHref(link);
        return (
          <li key={link.id}>
            {href ? (
              <a
                className="social-link"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                title={link.label}
                aria-label={`${link.label} — opens in a new tab`}
              >
                <SocialIcon name={link.id} size={15} />
              </a>
            ) : (
              <button
                type="button"
                className="social-link is-coming"
                disabled
                title={`${link.label} — coming soon`}
                aria-label={`${link.label} — coming soon`}
              >
                <SocialIcon name={link.id} size={15} />
                <span className="social-link__badge" aria-hidden="true">
                  Soon
                </span>
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function SiteFooter({
  onOpenLab,
  onOpenMeta,
  onOpenBlitz,
  onOpenData,
  socials = SITE.socials,
  parent = SITE.parent,
}: {
  onOpenLab: (mode?: DraftMode) => void;
  onOpenMeta?: () => void;
  onOpenBlitz?: () => void;
  onOpenData: (event?: { currentTarget: HTMLElement }) => void;
  /** Injectable so the footer can be tested without mutating global config. */
  socials?: SocialLink[];
  parent?: SiteConfig['parent'];
}) {
  const hasPendingSocials = socials.some((link) => !socialHref(link));
  return (
    <footer className="site-footer">
      <div className="site-footer__top">
        <div className="site-footer__brand">
          <BrandLockup />
          <p className="site-footer__tagline">{SITE.tagline}</p>
          <div className="social-block">
            <h2 className="footer-title">Follow NaaB Smurf</h2>
            <SocialButtons links={socials} />
            <p className="social-block__note">
              {hasPendingSocials
                ? 'Channels go live one at a time. Unlinked buttons stay disabled — nothing here points at a placeholder account.'
                : 'Official NaaB Tech community, release and source channels.'}
            </p>
          </div>
        </div>

        <div className="site-footer__nav">
          <nav className="footer-col" aria-label="Draft Lab modes">
            <h2 className="footer-title">Draft Lab</h2>
            <a href={routeHref('lab')} onClick={(event) => interceptSpaClick(event, () => onOpenLab())}>
              Quick Draft
            </a>
            <a
              href={labHrefWithMode('captains')}
              onClick={(event) => interceptSpaClick(event, () => onOpenLab('captains'))}
            >
              Captains Mode
            </a>
            <a
              href={labHrefWithMode('allpick')}
              onClick={(event) => interceptSpaClick(event, () => onOpenLab('allpick'))}
            >
              Ranked All Pick
            </a>
            {onOpenMeta ? (
              <a href={routeHref('meta')} onClick={(event) => interceptSpaClick(event, onOpenMeta)}>
                Meta Snapshot
              </a>
            ) : null}
            {onOpenBlitz ? (
              <a href={routeHref('blitz')} onClick={(event) => interceptSpaClick(event, onOpenBlitz)}>
                Draft Blitz
              </a>
            ) : null}
          </nav>
          <nav className="footer-col" aria-label="Site sections">
            <h2 className="footer-title">Site</h2>
            {SITE.footerNav.map((link) => (
              <a key={link.href} href={link.href}>
                {link.label}
              </a>
            ))}
            <button type="button" onClick={onOpenData}>Limitations</button>
          </nav>
          <div className="footer-col footer-col--dataset">
            <h2 className="footer-title">Dataset</h2>
            <span className="footer-datum">
              <Icon name="check" size={12} />
              Mechanics {DATASET.gamePatch} verified
            </span>
            <span className="footer-datum">
              <Icon name="chart" size={12} />
              Stats {DATASET.patch} rolling
            </span>
            <span className="footer-datum footer-datum--muted">
              {DATASET.id} · {formatDate(DATASET.generatedAt)}
            </span>
          </div>
        </div>
      </div>

      <div className="site-footer__legal">
        <p>
          NaaB Smurf is an independent fan project and is not affiliated with or endorsed by Valve
          Corporation. Dota 2 and the Dota 2 logo are trademarks of Valve; the logo is used for
          identification only. Hero names and imagery belong to Valve and are used for identification.
          Match statistics: OpenDota. The matchup sample is rolling and is not patch-isolated.
        </p>
      </div>

      <div className="site-footer__base">
        <span className="site-footer__copyright">{copyrightLine()}</span>
        <span className="site-footer__powered">
          Powered by{' '}
          {isConfiguredUrl(parent.url) ? (
            <a
              href={parent.url.trim()}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${parent.name} (opens in a new tab)`}
            >
              {parent.name}
            </a>
          ) : (
            <strong>{parent.name}</strong>
          )}
        </span>
        <span className="site-footer__build">Static build · no accounts · no analytics</span>
      </div>
    </footer>
  );
}
