import type { ReactNode } from 'react';
import '../styles/controls.css';
import { SITE, copyrightLine, isConfiguredUrl } from '../config/site';
import { DATASET } from '../data/dataset';
import { formatDate } from '../lib/format';
import type { Route } from '../lib/router';
import { BrandLockup } from './BrandMark';
import { Icon } from './Icon';
import { SocialButtons } from './SiteFooter';

export function SubpageHeader({
  activeRoute,
  onHome,
  onOpenLab,
  onOpenMeta,
  onOpenBlitz,
  onOpenData,
  actions,
  className = '',
}: {
  activeRoute: Exclude<Route, 'home'>;
  onHome: () => void;
  onOpenLab: () => void;
  onOpenMeta?: () => void;
  onOpenBlitz?: () => void;
  onOpenData: () => void;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`subpage-header ${className}`.trim()}>
      <button className="brand-button" onClick={onHome} aria-label="Back to NaaB Smurf home">
        <BrandLockup compact />
      </button>
      <nav className="subpage-nav" aria-label="Draft tools">
        <button
          type="button"
          className={activeRoute === 'lab' ? 'is-active' : ''}
          aria-current={activeRoute === 'lab' ? 'page' : undefined}
          onClick={onOpenLab}
        >
          <Icon name="crosshair" size={14} />
          <span>Draft Lab</span>
        </button>
        {onOpenMeta ? (
          <button
            type="button"
            className={activeRoute === 'meta' ? 'is-active' : ''}
            aria-current={activeRoute === 'meta' ? 'page' : undefined}
            onClick={onOpenMeta}
          >
            <Icon name="chart" size={14} />
            <span>Meta</span>
          </button>
        ) : null}
        {onOpenBlitz ? (
          <button
            type="button"
            className={activeRoute === 'blitz' ? 'is-active' : ''}
            aria-current={activeRoute === 'blitz' ? 'page' : undefined}
            onClick={onOpenBlitz}
          >
            <Icon name="bolt" size={14} />
            <span>Draft Blitz</span>
          </button>
        ) : null}
      </nav>
      <div className="subpage-header__actions">
        {actions ?? (
          <button
            type="button"
            className="icon-button"
            onClick={onOpenData}
            title="Data and method"
            aria-label="Data and method"
          >
            <Icon name="info" size={17} />
          </button>
        )}
      </div>
    </header>
  );
}

export function SubpageFooter({
  onHome,
  onOpenLab,
  onOpenData,
}: {
  onHome: () => void;
  onOpenLab: () => void;
  onOpenData: () => void;
}) {
  return (
    <footer className="subpage-footer" aria-label="Page footer">
      <div className="subpage-footer__meta">
        <span>
          <Icon name="lock" size={13} />
          Static client app · saved locally in your browser.
        </span>
        <span>
          Not affiliated with Valve · Data: OpenDota · Mechanics {DATASET.gamePatch} · Stats {DATASET.patch} rolling ({DATASET.id} · {formatDate(DATASET.generatedAt)})
        </span>
      </div>
      <div className="subpage-footer__bar">
        <div className="subpage-footer__links">
          <button type="button" onClick={onHome}>
            NaaB Smurf Home
          </button>
          <button type="button" onClick={onOpenLab}>
            Draft Lab
          </button>
          <button type="button" onClick={onOpenData}>
            Data &amp; limits
          </button>
          <span>{copyrightLine()}</span>
          <span className="subpage-footer__powered">
            <span>Powered by</span>
            {isConfiguredUrl(SITE.parent.url) ? (
              <a href={SITE.parent.url.trim()} target="_blank" rel="noopener noreferrer">
                {SITE.parent.name}
              </a>
            ) : (
              <strong>{SITE.parent.name}</strong>
            )}
          </span>
        </div>
        <SocialButtons links={SITE.socials} />
      </div>
    </footer>
  );
}
