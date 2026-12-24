import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MetaPage } from './MetaPage';

describe('MetaPage', () => {
  it('displays rolling OpenDota disclaimer and filters by role, ranking source, and search', async () => {
    const user = userEvent.setup();

    render(
      <MetaPage
        onHome={vi.fn()}
        onOpenLab={vi.fn()}
        onOpenMeta={vi.fn()}
        onOpenBlitz={vi.fn()}
        onOpenData={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Meta Snapshot' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Stats 7\.42 rolling/i })).toBeInTheDocument();
    expect(screen.getByText(/not 7\.42a-isolated/i)).toBeInTheDocument();
    expect(screen.getByText('128 heroes')).toBeInTheDocument();

    const posGroup = screen.getByRole('group', { name: /Filter by position/i });
    await user.click(within(posGroup).getByRole('button', { name: 'P5 Hard Support' }));
    expect(screen.queryByText('128 heroes')).toBeNull();

    await user.click(within(screen.getByRole('group', { name: /Meta ranking source/i })).getByRole('button', { name: 'Pro Contested' }));

    const search = screen.getByRole('searchbox', { name: /Search meta heroes/i });
    await user.type(search, 'crystal');
    expect(await screen.findByText('1 hero')).toBeInTheDocument();
    expect(screen.getByText('Crystal Maiden')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Test .* in Draft Lab/i })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('128 heroes')).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: /Filter by mechanic/i }));
    await user.click(screen.getByRole('option', { name: 'Silence' }));
    expect(screen.getByText('Silencer')).toBeInTheDocument();
    expect(screen.queryByText('Anti-Mage')).toBeNull();
  });
});

describe('MetaPage focus rescue', () => {
  it('returns focus to search after clearing search and filters', async () => {
    const user = userEvent.setup();
    render(
      <MetaPage
        onHome={vi.fn()}
        onOpenLab={vi.fn()}
        onOpenMeta={vi.fn()}
        onOpenBlitz={vi.fn()}
        onOpenData={vi.fn()}
      />,
    );
    const search = screen.getByRole('searchbox', { name: /Search meta heroes/i });
    await user.type(search, 'crystal');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(search).toHaveFocus();
    await user.type(search, 'axe');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(search).toHaveFocus();
  });
});
