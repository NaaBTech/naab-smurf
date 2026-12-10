import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SITE } from '../config/site';
import { DATASET } from '../data/dataset';
import { SiteFooter } from './SiteFooter';

const LABELS = ['Telegram', 'Instagram', 'LinkedIn', 'X', 'GitHub'];

describe('SiteFooter', () => {
  it('renders all five configured NaaB Tech social channels as secure external links', () => {
    const { container } = render(<SiteFooter onOpenLab={vi.fn()} onOpenData={vi.fn()} />);
    const row = screen.getByRole('list', { name: /NaaB Smurf social channels/i });
    expect(within(row).getAllByRole('listitem')).toHaveLength(5);

    for (const label of LABELS) {
      const link = within(row).getByRole('link', {
        name: new RegExp(`^${label} — opens in a new tab$`, 'i'),
      });
      expect(link).toHaveAttribute('target', '_blank');
      expect(link.getAttribute('rel')).toContain('noopener');
      expect(link.getAttribute('rel')).toContain('noreferrer');
    }
    expect(container.querySelectorAll('.social-link[href]')).toHaveLength(5);
    expect(screen.getByText(/Official NaaB Tech/i)).toBeInTheDocument();
  });

  it('shows unconfigured channels as disabled controls instead of fake links', () => {
    const { container } = render(
      <SiteFooter
        onOpenLab={vi.fn()}
        onOpenData={vi.fn()}
        socials={SITE.socials.map((link) =>
          link.id === 'telegram' ? link : { ...link, url: '' },
        )}
      />,
    );
    const row = screen.getByRole('list', { name: /NaaB Smurf social channels/i });
    const link = within(row).getByRole('link', { name: /Telegram/i });
    expect(link).toHaveAttribute('href', 'https://t.me/NaaBTech');
    const buttons = within(row).getAllByRole('button');
    expect(buttons).toHaveLength(4);
    for (const button of buttons) {
      expect(button).toBeDisabled();
      expect(within(button).getByText('Soon')).toBeInTheDocument();
    }
    expect(container.querySelectorAll('.social-link[href]')).toHaveLength(1);
    expect(screen.getByText(/Unlinked buttons stay disabled/i)).toBeInTheDocument();
  });

  it('prints a computed copyright and links NaaB Tech to its configured destination', () => {
    render(<SiteFooter onOpenLab={vi.fn()} onOpenData={vi.fn()} />);
    const year = new Date().getFullYear();
    expect(
      screen.getByText(`© ${year} NaaB Smurf. All rights reserved.`),
    ).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /NaaB Tech \(opens in a new tab\)/ });
    expect(link).toHaveAttribute('href', 'https://naabtech.ir');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('attributes NaaB Tech as plain text when its URL is unset', () => {
    render(
      <SiteFooter
        onOpenLab={vi.fn()}
        onOpenData={vi.fn()}
        parent={{ name: 'NaaB Tech', url: '' }}
      />,
    );
    const powered = screen.getByText(/Powered by/i);
    expect(powered).toHaveTextContent('NaaB Tech');
    expect(powered.querySelector('a')).toBeNull();
  });

  it('separates verified mechanics from the rolling statistical sample', () => {
    render(<SiteFooter onOpenLab={vi.fn()} onOpenData={vi.fn()} />);
    expect(screen.getByText(new RegExp(`Mechanics ${DATASET.gamePatch} verified`))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Stats ${DATASET.patch} rolling`))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(DATASET.id))).toBeInTheDocument();
    expect(screen.getByText(/not patch-isolated/i)).toBeInTheDocument();
  });

  it('renders the site column from the centralized footer navigation', () => {
    render(<SiteFooter onOpenLab={vi.fn()} onOpenData={vi.fn()} />);
    const siteNav = screen.getByRole('navigation', { name: /Site sections/i });
    const anchors = within(siteNav).getAllByRole('link');
    expect(anchors.map((anchor) => ({ label: anchor.textContent, href: anchor.getAttribute('href') }))).toEqual(
      SITE.footerNav.map((link) => ({ label: link.label, href: link.href })),
    );
    // Internal anchors must be in-page fragment links, never dead paths.
    for (const anchor of anchors) expect(anchor.getAttribute('href')).toMatch(/^#[a-z0-9-]+$/i);
  });

  it('routes footer navigation through the same callbacks as the page', async () => {
    const user = userEvent.setup();
    const onOpenLab = vi.fn();
    const onOpenData = vi.fn();
    render(<SiteFooter onOpenLab={onOpenLab} onOpenData={onOpenData} />);

    await user.click(screen.getByRole('link', { name: 'Quick Draft' }));
    expect(onOpenLab).toHaveBeenCalledWith();
    await user.click(screen.getByRole('link', { name: 'Captains Mode' }));
    expect(onOpenLab).toHaveBeenCalledWith('captains');
    await user.click(screen.getByRole('link', { name: 'Ranked All Pick' }));
    expect(onOpenLab).toHaveBeenCalledWith('allpick');
    await user.click(screen.getByRole('button', { name: 'Limitations' }));
    expect(onOpenData).toHaveBeenCalled();
  });
});
