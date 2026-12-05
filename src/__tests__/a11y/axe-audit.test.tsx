import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { axe } from 'jest-axe';
import React from 'react';

import SmartBillApp from '@/components/smartbill/SmartBillApp';
import CommandPalette from '@/components/smartbill/CommandPalette';
import Modal from '@/components/Common/Modal';
import { useAppShellStore } from '@/components/smartbill/useAppShellStore';

vi.mock('@/services/idb', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/idb')>();
  return {
    ...actual,
    idb: {
      get: async () => null,
      set: async () => true,
      del: async () => true,
      keys: async () => [] as string[],
    },
  };
});

type AxeResults = Awaited<ReturnType<typeof axe>>;

function summarize(results: AxeResults): string {
  return results.violations
    .map((v) => `${v.impact ?? '?'} [${v.id}] ${v.help}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)
    .join('\n');
}

async function runAxe(container: HTMLElement): Promise<AxeResults> {
  return await axe(container);
}

describe('axe-core accessibility audit (P6-b)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('SmartBillApp shell has zero axe violations (sidebar + chrome + dashboard)', async () => {
    const { container } = render(<SmartBillApp />);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const results = await runAxe(container);
    expect(summarize(results)).toBe('');
    expect(results.violations.length).toBe(0);
  }, 30_000);

  it('CommandPalette overlay has zero axe violations', async () => {
    useAppShellStore.setState({ openedStubs: [], searchRecords: [] });
    const { container } = render(<CommandPalette onClose={vi.fn()} />);
    const results = await runAxe(container);
    expect(summarize(results)).toBe('');
    expect(results.violations.length).toBe(0);
  });

  it('shared Modal has zero axe violations', async () => {
    const { container } = render(
      <Modal open onClose={vi.fn()} title="Audit test modal">
        <p>Modal body content.</p>
      </Modal>,
    );
    const results = await runAxe(container);
    expect(summarize(results)).toBe('');
    expect(results.violations.length).toBe(0);
  });
});
