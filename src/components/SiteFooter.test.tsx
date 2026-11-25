import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SITE } from '../config/site';
import { DATASET } from '../data/dataset';
import { SiteFooter } from './SiteFooter';

const LABELS = ['Telegram', 'Instagram', 'LinkedIn', 'X', 'GitHub'];

describe('SiteFooter', () => {
  it('shows all five platforms as clearly disabled controls while unconfigured', () => {
    const { container } = render(<SiteFooter onOpenLab={vi.fn()} onOpenData={vi.fn()} />);
    const row = screen.getByRole('list', { name: /NaaB Smurf social channels/i });
    expect(within(row).getAllByRole('listitem')).toHaveLength(5);

    for (const label of LABELS) {
      const control = within(row).getByRole('button', { name: new RegExp(`${label} — coming soon`) });
      expect(control).toBeDisabled();
      expect(within(control).getByText('Soon')).toBeInTheDocument();
    }
    // No anchor in the social row: an unconfigured channel never becomes a link.
    expect(within(row).queryAllByRole('link')).toHaveLength(0);
    expect(container.querySelectorAll('.social-link[href]')).toHaveLength(0);
  });

  it('renders a configured destination as a secure external link', () => {
    render(
      <SiteFooter
        onOpenLab={vi.fn()}
        onOpenData={vi.fn()}
        socials={SITE.socials.map((link) =>
          link.id === 'telegram' ? { ...link, url: 'https://t.me/example' } : link,
        )}
      />,
    );
    const row = screen.getByRole('list', { name: /NaaB Smurf social channels/i });
    const link = within(row).getByRole('link', { name: /Telegram/i });
    expect(link).toHaveAttribute('href', 'https://t.me/example');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.getAttribute('rel')).toContain('noreferrer');
    // The other four stay disabled.
    expect(within(row).getAllByRole('button')).toHaveLength(4);
  });

  it('prints a computed copyright and attributes NaaB Tech without a fake URL', () => {
    render(<SiteFooter onOpenLab={vi.fn()} onOpenData={vi.fn()} />);
    const year = new Date().getFullYear();
    expect(
      screen.getByText(`© ${year} NaaB Smurf. All rights reserved.`),
    ).toBeInTheDocument();
    const powered = screen.getByText(/Powered by/i);
    expect(powered).toHaveTextContent('NaaB Tech');
    expect(powered.querySelector('a')).toBeNull();
  });

  it('links NaaB Tech only when a destination is configured', () => {
    render(
      <SiteFooter
        onOpenLab={vi.fn()}
        onOpenData={vi.fn()}
        parent={{ name: 'NaaB Tech', url: 'https://naab.example' }}
      />,
    );
    const link = screen.getByRole('link', { name: 'NaaB Tech' });
    expect(link).toHaveAttribute('href', 'https://naab.example');
    expect(link.getAttribute('rel')).toContain('noopener');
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

    await user.click(screen.getByRole('button', { name: 'Quick Draft' }));
    expect(onOpenLab).toHaveBeenCalledWith();
    await user.click(screen.getByRole('button', { name: 'Captains Mode' }));
    expect(onOpenLab).toHaveBeenCalledWith('captains');
    await user.click(screen.getByRole('button', { name: 'Ranked All Pick' }));
    expect(onOpenLab).toHaveBeenCalledWith('allpick');
    await user.click(screen.getByRole('button', { name: 'Limitations' }));
    expect(onOpenData).toHaveBeenCalled();
  });
});
