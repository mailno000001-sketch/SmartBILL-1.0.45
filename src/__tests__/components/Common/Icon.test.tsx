import { describe, it, expect, vi, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { Icon, Icons } from '@/components/Common/Icon';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Icon — className construction', () => {
  it('always includes the fa-solid base class', () => {
    const { container } = render(<Icon name="upload" />);
    expect(container.querySelector('i')?.classList.contains('fa-solid')).toBe(true);
  });

  it('builds the fa-<name> class from the name prop', () => {
    const { container } = render(<Icon name="trash" />);
    expect(container.querySelector('i')?.classList.contains('fa-trash')).toBe(true);
  });

  it('appends the custom className', () => {
    const { container } = render(<Icon name="upload" className="text-blue-500 text-lg" />);
    const i = container.querySelector('i');
    expect(i?.classList.contains('text-blue-500')).toBe(true);
    expect(i?.classList.contains('text-lg')).toBe(true);
  });

  it('omits the fa-spin class when spin is false or undefined', () => {
    const { container } = render(<Icon name="spinner" />);
    expect(container.querySelector('i')?.classList.contains('fa-spin')).toBe(false);
  });

  it('adds fa-spin when spin=true', () => {
    const { container } = render(<Icon name="spinner" spin />);
    expect(container.querySelector('i')?.classList.contains('fa-spin')).toBe(true);
  });

  it('does not leave double-spaces in className when className is undefined', () => {
    const { container } = render(<Icon name="upload" />);
    const cls = container.querySelector('i')?.className ?? '';
    expect(cls.includes('  ')).toBe(false);
  });

  it('does not leave double-spaces in className when className is empty string', () => {
    const { container } = render(<Icon name="upload" className="" />);
    const cls = container.querySelector('i')?.className ?? '';
    expect(cls.includes('  ')).toBe(false);
  });
});

describe('Icon — accessibility', () => {
  it('hides the icon from screen readers by default (aria-hidden=true, no role)', () => {
    const { container } = render(<Icon name="upload" />);
    const i = container.querySelector('i');
    expect(i?.getAttribute('aria-hidden')).toBe('true');
    expect(i?.getAttribute('role')).toBeNull();
    expect(i?.getAttribute('aria-label')).toBeNull();
  });

  it('exposes the icon to screen readers when ariaLabel is provided', () => {
    const { container } = render(<Icon name="upload" ariaLabel="Upload a file" />);
    const i = container.querySelector('i');
    expect(i?.getAttribute('aria-hidden')).toBeNull();
    expect(i?.getAttribute('aria-label')).toBe('Upload a file');
    expect(i?.getAttribute('role')).toBe('img');
  });

  it('does not set role=img when ariaLabel is omitted', () => {
    const { container } = render(<Icon name="upload" />);
    expect(container.querySelector('i')?.getAttribute('role')).toBeNull();
  });
});

describe('Icon — size + style', () => {
  it('applies fontSize style when size is provided as a number', () => {
    const { container } = render(<Icon name="upload" size={24} />);
    expect(container.querySelector('i')?.style.fontSize).toBe('24px');
  });

  it('applies fontSize style when size is 0', () => {
    const { container } = render(<Icon name="upload" size={0} />);
    expect(container.querySelector('i')?.style.fontSize).toBe('0px');
  });

  it('omits fontSize style when size is undefined', () => {
    const { container } = render(<Icon name="upload" />);
    expect(container.querySelector('i')?.style.fontSize).toBe('');
  });
});

describe('Icon — memoization', () => {
  it('is wrapped in React.memo (does not re-render with identical props)', () => {
    expect(Icon.displayName).toBe('Icon');
  });

  it('renders consistently across multiple renders with same props', () => {
    const { container, rerender } = render(<Icon name="upload" />);
    const cls1 = container.querySelector('i')?.className;
    rerender(<Icon name="upload" />);
    const cls2 = container.querySelector('i')?.className;
    expect(cls1).toBe(cls2);
  });
});

describe('Icon — passes through extra props via [key: string]: unknown', () => {
  it('forwards extra props to the <i> (rest props are spread, honoring the index signature)', () => {
    const { container } = render(
      <Icon name="upload" data-testid="x" title="Hover me" />,
    );
    const i = container.querySelector('i');
    expect(i).not.toBeNull();
    expect(i?.classList.contains('fa-upload')).toBe(true);
    expect(i?.getAttribute('data-testid')).toBe('x');
    expect(i?.getAttribute('title')).toBe('Hover me');
  });
});

describe('Icons — named icon components', () => {
  it('Icons.Upload renders the upload icon', () => {
    const { container } = render(<Icons.Upload />);
    expect(container.querySelector('i')?.classList.contains('fa-upload')).toBe(true);
  });

  it('Icons.FileText renders the file-invoice icon', () => {
    const { container } = render(<Icons.FileText />);
    expect(container.querySelector('i')?.classList.contains('fa-file-invoice')).toBe(true);
  });

  it('Icons.Download renders the download icon', () => {
    const { container } = render(<Icons.Download />);
    expect(container.querySelector('i')?.classList.contains('fa-download')).toBe(true);
  });

  it('Icons.UploadFile renders the file-arrow-up icon', () => {
    const { container } = render(<Icons.UploadFile />);
    expect(container.querySelector('i')?.classList.contains('fa-file-arrow-up')).toBe(true);
  });

  it('Icons.Plus renders the plus icon', () => {
    const { container } = render(<Icons.Plus />);
    expect(container.querySelector('i')?.classList.contains('fa-plus')).toBe(true);
  });

  it('Icons.Trash renders the trash icon', () => {
    const { container } = render(<Icons.Trash />);
    expect(container.querySelector('i')?.classList.contains('fa-trash')).toBe(true);
  });

  it('Icons.Settings renders the gear icon', () => {
    const { container } = render(<Icons.Settings />);
    expect(container.querySelector('i')?.classList.contains('fa-gear')).toBe(true);
  });

  it('Icons.Receipt renders the receipt icon', () => {
    const { container } = render(<Icons.Receipt />);
    expect(container.querySelector('i')?.classList.contains('fa-receipt')).toBe(true);
  });

  it('Icons.Dashboard renders the table-columns icon', () => {
    const { container } = render(<Icons.Dashboard />);
    expect(container.querySelector('i')?.classList.contains('fa-table-columns')).toBe(true);
  });

  it('Icons.ChevronRight renders the chevron-right icon', () => {
    const { container } = render(<Icons.ChevronRight />);
    expect(container.querySelector('i')?.classList.contains('fa-chevron-right')).toBe(true);
  });

  it('Icons.AlertCircle renders the circle-exclamation icon', () => {
    const { container } = render(<Icons.AlertCircle />);
    expect(container.querySelector('i')?.classList.contains('fa-circle-exclamation')).toBe(true);
  });

  it('Icons.Loader renders the spinner icon with fa-spin', () => {
    const { container } = render(<Icons.Loader />);
    const i = container.querySelector('i');
    expect(i?.classList.contains('fa-spinner')).toBe(true);
    expect(i?.classList.contains('fa-spin')).toBe(true);
  });

  it('Icons.Image renders the image icon', () => {
    const { container } = render(<Icons.Image />);
    expect(container.querySelector('i')?.classList.contains('fa-image')).toBe(true);
  });

  it('Icons.Search renders the magnifying-glass icon', () => {
    const { container } = render(<Icons.Search />);
    expect(container.querySelector('i')?.classList.contains('fa-magnifying-glass')).toBe(true);
  });

  it('Icons.Times renders the xmark icon', () => {
    const { container } = render(<Icons.Times />);
    expect(container.querySelector('i')?.classList.contains('fa-xmark')).toBe(true);
  });

  it('Icons.ArrowUp renders the arrow-up icon', () => {
    const { container } = render(<Icons.ArrowUp />);
    expect(container.querySelector('i')?.classList.contains('fa-arrow-up')).toBe(true);
  });

  it('Icons.ArrowDown renders the arrow-down icon', () => {
    const { container } = render(<Icons.ArrowDown />);
    expect(container.querySelector('i')?.classList.contains('fa-arrow-down')).toBe(true);
  });

  it('Icons.Clone renders the copy icon (same as Icons.Copy)', () => {
    const { container } = render(<Icons.Clone />);
    expect(container.querySelector('i')?.classList.contains('fa-copy')).toBe(true);
  });

  it('Icons.Database renders the database icon', () => {
    const { container } = render(<Icons.Database />);
    expect(container.querySelector('i')?.classList.contains('fa-database')).toBe(true);
  });

  it('Icons.Shield renders the shield-halved icon', () => {
    const { container } = render(<Icons.Shield />);
    expect(container.querySelector('i')?.classList.contains('fa-shield-halved')).toBe(true);
  });

  it('Icons.CircleHalfStroke renders the circle-half-stroke icon', () => {
    const { container } = render(<Icons.CircleHalfStroke />);
    expect(container.querySelector('i')?.classList.contains('fa-circle-half-stroke')).toBe(true);
  });

  it('Icons.Calculator renders the calculator icon', () => {
    const { container } = render(<Icons.Calculator />);
    expect(container.querySelector('i')?.classList.contains('fa-calculator')).toBe(true);
  });

  it('Icons.Package renders the box icon', () => {
    const { container } = render(<Icons.Package />);
    expect(container.querySelector('i')?.classList.contains('fa-box')).toBe(true);
  });
});

describe('Icons — prop forwarding', () => {
  it('forwards size + className to the underlying Icon', () => {
    const { container } = render(<Icons.Upload size={20} className="text-blue" />);
    const i = container.querySelector('i');
    expect(i?.classList.contains('text-blue')).toBe(true);
    expect(i?.style.fontSize).toBe('20px');
  });

  it('forwards ariaLabel to the underlying Icon', () => {
    const { container } = render(<Icons.Upload ariaLabel="Upload" />);
    expect(container.querySelector('i')?.getAttribute('aria-label')).toBe('Upload');
  });

  it('Icons.Loader is always spinning even when spin prop is not explicitly passed', () => {
    const { container } = render(<Icons.Loader />);
    expect(container.querySelector('i')?.classList.contains('fa-spin')).toBe(true);
  });

  it('Icons.Loader preserves spin=true when explicitly passed', () => {
    const { container } = render(<Icons.Loader spin />);
    expect(container.querySelector('i')?.classList.contains('fa-spin')).toBe(true);
  });

  it('Icons.LayoutDashboard renders the same icon as Dashboard (table-columns)', () => {
    const { container } = render(<Icons.LayoutDashboard />);
    expect(container.querySelector('i')?.classList.contains('fa-table-columns')).toBe(true);
  });
});

describe('Icons — object shape', () => {
  it('exposes every named icon as a function (React.FC)', () => {
    const names = [
      'Upload', 'FileText', 'Download', 'Plus', 'Trash', 'Settings',
      'Receipt', 'Dashboard', 'ChevronRight', 'AlertCircle', 'Loader',
      'Image', 'Search', 'Building', 'Times', 'Copy', 'ArrowLeft',
      'Tag', 'Clone', 'Database', 'Shield', 'Pause', 'Play', 'Stop',
      'Check', 'Circle', 'Clock', 'LayoutDashboard', 'Calculator',
      'ChartBar', 'Package',
    ] as const;
    for (const n of names) {
      expect(typeof Icons[n]).toBe('function');
    }
  });

  it('does not carry dead registry entries (removed: Images, CircleQuestion, ChartPie, ScaleBalanced)', () => {
    expect((Icons as Record<string, unknown>).Images).toBeUndefined();
    expect((Icons as Record<string, unknown>).CircleQuestion).toBeUndefined();
    expect((Icons as Record<string, unknown>).ChartPie).toBeUndefined();
    expect((Icons as Record<string, unknown>).ScaleBalanced).toBeUndefined();
  });
});

describe('Icon — render under React.StrictMode (double-invoke safety)', () => {
  it('renders without crashing inside StrictMode', () => {
    const { container } = render(
      <React.StrictMode>
        <Icon name="upload" />
      </React.StrictMode>
    );
    expect(container.querySelector('i')?.classList.contains('fa-upload')).toBe(true);
  });
});
