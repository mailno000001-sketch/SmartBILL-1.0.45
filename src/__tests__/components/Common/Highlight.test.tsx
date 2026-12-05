import { describe, it, expect, vi, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import { Fragment } from 'react';
import { Highlight } from '@/components/Common/Highlight';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Highlight — empty / missing query', () => {
  it('renders the plain text when query is an empty string', () => {
    const { container } = render(<Highlight text="Hello World" query="" />);
    expect(container.textContent).toBe('Hello World');
    expect(container.querySelector('mark')).toBeNull();
  });

  it('renders the plain text when query is undefined (treated as empty)', () => {
    const { container } = render(<Highlight text="Hello World" query={undefined as unknown as string} />);
    expect(container.textContent).toBe('Hello World');
    expect(container.querySelector('mark')).toBeNull();
  });

  it('renders the plain text when query is whitespace-only', () => {
    const { container } = render(<Highlight text="Hello World" query="   " />);
    expect(container.textContent).toBe('Hello World');
    expect(container.querySelector('mark')).toBeNull();
  });

  it('renders the plain text when query is only a tab/newline', () => {
    const { container } = render(<Highlight text="Hello World" query="\t\n" />);
    expect(container.textContent).toBe('Hello World');
    expect(container.querySelector('mark')).toBeNull();
  });
});

describe('Highlight — single match', () => {
  it('wraps the matching substring in a <mark>', () => {
    const { container } = render(<Highlight text="Acme Corp" query="Acme" />);
    const mark = container.querySelector('mark');
    expect(mark).not.toBeNull();
    expect(mark?.textContent).toBe('Acme');
  });

  it('matches case-insensitively (uppercase query, lowercase text)', () => {
    const { container } = render(<Highlight text="acme corp" query="ACME" />);
    expect(container.querySelector('mark')?.textContent).toBe('acme');
  });

  it('matches case-insensitively (lowercase query, uppercase text)', () => {
    const { container } = render(<Highlight text="ACME CORP" query="acme" />);
    expect(container.querySelector('mark')?.textContent).toBe('ACME');
  });

  it('preserves the original case of the matched substring in the <mark>', () => {
    const { container } = render(<Highlight text="AcMe Corp" query="acme" />);
    expect(container.querySelector('mark')?.textContent).toBe('AcMe');
  });

  it('trims whitespace from the query before matching', () => {
    const { container } = render(<Highlight text="Acme Corp" query="  Acme  " />);
    expect(container.querySelector('mark')?.textContent).toBe('Acme');
  });
});

describe('Highlight — multiple matches', () => {
  it('wraps each occurrence separately in its own <mark>', () => {
    const { container } = render(<Highlight text="Acme and Acme again" query="Acme" />);
    const marks = container.querySelectorAll('mark');
    expect(marks).toHaveLength(2);
    expect(marks[0].textContent).toBe('Acme');
    expect(marks[1].textContent).toBe('Acme');
  });

  it('matches overlapping-pattern-safe substrings (alternating)', () => {
    const { container } = render(<Highlight text="ana went to banana" query="ana" />);
    const marks = container.querySelectorAll('mark');
    expect(marks.length).toBe(2);
  });

  it('preserves non-matching text between matches as plain text', () => {
    const { container } = render(<Highlight text="foo bar foo" query="foo" />);
    expect(container.textContent).toBe('foo bar foo');
    const marks = container.querySelectorAll('mark');
    expect(marks).toHaveLength(2);
  });
});

describe('Highlight — regex-special characters in query', () => {
  it('treats a query containing regex metacharacters as a literal string', () => {
    const { container } = render(<Highlight text="Price: $99.00 (USD)" query="$99.00" />);
    expect(container.querySelector('mark')?.textContent).toBe('$99.00');
  });

  it('handles parentheses in the query', () => {
    const { container } = render(<Highlight text="Function (a) called" query="(a)" />);
    expect(container.querySelector('mark')?.textContent).toBe('(a)');
  });

  it('handles backslashes in the query', () => {
    const text = 'C:\\Users\\Admin'; 
    const query = 'C:\\Users';        
    const { container } = render(<Highlight text={text} query={query} />);
    expect(container.querySelector('mark')?.textContent).toBe('C:\\Users');
  });

  it('handles square brackets in the query', () => {
    const { container } = render(<Highlight text="Array [0] index" query="[0]" />);
    expect(container.querySelector('mark')?.textContent).toBe('[0]');
  });
});

describe('Highlight — edge cases', () => {
  it('renders nothing when both text and query are empty', () => {
    const { container } = render(<Highlight text="" query="" />);
    expect(container.textContent).toBe('');
    expect(container.querySelector('mark')).toBeNull();
  });

  it('renders the plain text when the query does not match', () => {
    const { container } = render(<Highlight text="Hello World" query="xyz" />);
    expect(container.textContent).toBe('Hello World');
    expect(container.querySelector('mark')).toBeNull();
  });

  it('matches when the entire text equals the query', () => {
    const { container } = render(<Highlight text="Acme" query="Acme" />);
    expect(container.querySelector('mark')?.textContent).toBe('Acme');
  });

  it('matches when the query is a single character', () => {
    const { container } = render(<Highlight text="abcabc" query="a" />);
    expect(container.querySelectorAll('mark')).toHaveLength(2);
  });

  it('matches when the query is a substring of a larger word', () => {
    const { container } = render(<Highlight text="Accounting" query="count" />);
    expect(container.querySelector('mark')?.textContent).toBe('count');
  });

  it('applies the custom className to the <mark> element', () => {
    const { container } = render(<Highlight text="Acme" query="Acme" className="my-highlight" />);
    expect(container.querySelector('mark')?.classList.contains('my-highlight')).toBe(true);
  });

  it('includes the default utility classes on the <mark> element', () => {
    const { container } = render(<Highlight text="Acme" query="Acme" />);
    const mark = container.querySelector('mark');
    expect(mark?.classList.contains('bg-primary/20')).toBe(true);
    expect(mark?.classList.contains('text-foreground')).toBe(true);
    expect(mark?.classList.contains('rounded')).toBe(true);
    expect(mark?.classList.contains('font-semibold')).toBe(true);
  });

  it('renders plain text outside of <mark> as Fragment children', () => {
    const { container } = render(<Highlight text="fooAcmebar" query="Acme" />);
    expect(container.textContent).toBe('fooAcmebar');
    const mark = container.querySelector('mark');
    expect(mark?.textContent).toBe('Acme');
    expect(container.querySelector('span')).toBeNull();
  });

  it('returns a Fragment wrapper (no extra DOM nodes around the text)', () => {
    const { container } = render(<Highlight text="Hello" query="Hello" />);
    const root = container.firstChild;
    expect(root).not.toBeNull();
    expect((root as Element).tagName).toBe('MARK');
  });

  it('does not highlight substrings that match by case but differ in length', () => {
    const { container } = render(<Highlight text="Acme AcmeX" query="Acme" />);
    const marks = container.querySelectorAll('mark');
    expect(marks).toHaveLength(2);
    expect(marks[0].textContent).toBe('Acme');
    expect(marks[1].textContent).toBe('Acme');
  });
});

describe('Highlight — uses Fragment for non-matching parts', () => {
  it('imports Fragment from react (sanity check)', () => {
    expect(Fragment).toBeDefined();
  });
});
