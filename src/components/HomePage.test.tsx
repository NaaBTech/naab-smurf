import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DATASET } from '../data/dataset';
import { HomePage } from './HomePage';

describe('HomePage', () => {
  it('presents the NaaB Smurf product, patch and dataset scope', () => {
    render(<HomePage onOpenLab={vi.fn()} onOpenData={vi.fn()} />);
    expect(screen.getByRole('heading', { name: /Read the draft/i })).toBeInTheDocument();
    expect(screen.getAllByText(/NaaB Smurf/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/DOTA 2 DRAFT LAB/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Patch 7\.42/)).toBeInTheDocument();
    expect(screen.getAllByText(String(DATASET.heroCount)).length).toBeGreaterThan(0);
    expect(screen.getByText(DATASET.matchupDirections.toLocaleString('en-US'))).toBeInTheDocument();
    expect(screen.getByText(/All ranks only/i)).toBeInTheDocument();
    expect(screen.getByText(/No fake win probability/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Statistical evidence/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Curated synergy/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Mechanically inferred/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/\bSMURF\b/)).not.toBeInTheDocument();
  });

  it('puts the Dota 2 introduction before the Draft Lab', () => {
    const { container } = render(<HomePage onOpenLab={vi.fn()} onOpenData={vi.fn()} />);
    const dota = container.querySelector('#dota2');
    const lab = container.querySelector('#draft-lab');
    expect(dota).toBeInTheDocument();
    expect(lab).toBeInTheDocument();
    expect(dota!.compareDocumentPosition(lab!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Dota 2 is won before the horn/i })).toBeInTheDocument();
  });

  it('routes each mode entry point and the data notes', async () => {
    const user = userEvent.setup();
    const onOpenLab = vi.fn();
    const onOpenData = vi.fn();
    render(<HomePage onOpenLab={onOpenLab} onOpenData={onOpenData} />);
    // The footer also has a Quick Draft shortcut, so scope this to the mode deck.
    const deck = document.querySelector('#draft-lab') as HTMLElement;
    expect(deck).not.toBeNull();
    await user.click(within(deck).getByRole('button', { name: /Quick Draft/i }));
    expect(onOpenLab).toHaveBeenCalledWith('quick');
    await user.click(screen.getByRole('button', { name: /Read data & method/i }));
    expect(onOpenData).toHaveBeenCalled();
  });

  it('opens the Draft Lab without forcing a mode, so Quick Draft is the default', async () => {
    const user = userEvent.setup();
    const onOpenLab = vi.fn();
    render(<HomePage onOpenLab={onOpenLab} onOpenData={vi.fn()} />);
    await user.click(screen.getAllByRole('button', { name: /Open Draft Lab/i })[0]);
    expect(onOpenLab).toHaveBeenLastCalledWith();
    expect(screen.getByText(/Opens in Quick Draft/i)).toBeInTheDocument();
  });

  it('renders the social footer with every channel accounted for', () => {
    render(<HomePage onOpenLab={vi.fn()} onOpenData={vi.fn()} />);
    const row = screen.getByRole('list', { name: /NaaB Smurf social channels/i });
    expect(within(row).getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText(/Powered by/i)).toHaveTextContent('NaaB Tech');
    expect(screen.getByText(/All rights reserved/i)).toBeInTheDocument();
  });

  it('routes Meta Snapshot and Draft Blitz directly from the homepage hero', async () => {
    const user = userEvent.setup();
    const onOpenMeta = vi.fn();
    const onOpenBlitz = vi.fn();
    const { container } = render(
      <HomePage
        onOpenLab={vi.fn()}
        onOpenMeta={onOpenMeta}
        onOpenBlitz={onOpenBlitz}
        onOpenData={vi.fn()}
      />,
    );
    const hero = container.querySelector('.home-hero') as HTMLElement;
    expect(hero).not.toBeNull();
    await user.click(within(hero).getByRole('button', { name: /Meta Snapshot/i }));
    expect(onOpenMeta).toHaveBeenCalledTimes(1);
    await user.click(within(hero).getByRole('button', { name: /Draft Blitz/i }));
    expect(onOpenBlitz).toHaveBeenCalledTimes(1);
  });

  it('renders a reduced-motion-safe static scene with the hero copy intact', () => {
    const { container } = render(<HomePage onOpenLab={vi.fn()} onOpenData={vi.fn()} />);
    const scene = container.querySelector('.hero-scene');
    expect(scene).toBeInTheDocument();
    expect(scene?.className).not.toContain('is-interactive');
    expect(screen.getAllByText(/Open Draft Lab/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Explore Dota 2/i)).toBeInTheDocument();
  });
});
