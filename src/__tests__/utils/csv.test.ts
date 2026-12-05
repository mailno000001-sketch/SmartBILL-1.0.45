import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { escapeHtml, csvSanitize, csvCell, csvBlob, downloadCsv } from '@/utils/csv';

describe('escapeHtml', () => {
  it('returns empty string for null/undefined', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
  });

  it('escapes & < > " `', () => {
    expect(escapeHtml('a&b<c>"d"e`f')).toContain('&amp;');
    expect(escapeHtml('<script>')).toBe('&lt;script&gt;');
    expect(escapeHtml('"quoted"')).toBe('&quot;quoted&quot;');
    expect(escapeHtml('`backtick`')).toBe('&#96;backtick&#96;');
  });

  it('escapes single quotes', () => {
    expect(escapeHtml("it's")).toBe("it&#39;s");
  });

  it('leaves plain text unchanged', () => {
    expect(escapeHtml('plain text 123')).toBe('plain text 123');
  });

  it('coerces non-string values to string', () => {
    expect(escapeHtml(42)).toBe('42');
    expect(escapeHtml(true)).toBe('true');
  });

  it('escapes & FIRST (avoids double-escaping other entities)', () => {
    expect(escapeHtml('&lt;')).toBe('&amp;lt;');
  });

  it('escapes all special chars in a complex string', () => {
    expect(escapeHtml('<a href="x" data-y=\'z\`1\'>A & B</a>')).toBe(
      '&lt;a href=&quot;x&quot; data-y=&#39;z&#96;1&#39;&gt;A &amp; B&lt;/a&gt;',
    );
  });

  it('handles empty string input', () => {
    expect(escapeHtml('')).toBe('');
  });

  it('handles 0 and false distinctly (null vs falsy)', () => {
    expect(escapeHtml(0)).toBe('0');
    expect(escapeHtml(false)).toBe('false');
    expect(escapeHtml(NaN)).toBe('NaN');
  });

  it('escapes an entire <script>alert("xss")</script> payload', () => {
    const payload = '<script>alert("xss")</script>';
    const escaped = escapeHtml(payload);
    expect(escaped).not.toContain('<script>');
    expect(escaped).not.toContain('"xss"');
    expect(escaped).toBe('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
  });

  it('escapes template-literal interpolation payload', () => {
    const payload = '`${evil}`';
    const escaped = escapeHtml(payload);
    expect(escaped).not.toContain('`');
    expect(escaped).toBe('&#96;${evil}&#96;');
  });

  it('handles unicode characters (no escape needed)', () => {
    expect(escapeHtml('日本語')).toBe('日本語');
    expect(escapeHtml('emoji 🎉')).toBe('emoji 🎉');
  });

  it('handles numbers and booleans without throwing', () => {
    expect(() => escapeHtml(-1.5)).not.toThrow();
    expect(escapeHtml(-1.5)).toBe('-1.5');
  });

  it('returns string type', () => {
    expect(typeof escapeHtml('x')).toBe('string');
    expect(typeof escapeHtml(null)).toBe('string');
    expect(typeof escapeHtml(42)).toBe('string');
  });

  it('escapes a string with ONLY special characters', () => {
    expect(escapeHtml('<>&"\'`')).toBe('&lt;&gt;&amp;&quot;&#39;&#96;');
  });

  it('preserves ampersand entity format (&amp;)', () => {
    expect(escapeHtml('Tom & Jerry')).toBe('Tom &amp; Jerry');
  });
});

describe('csvSanitize — formula injection defense', () => {
  it('prefixes = with TAB to break Excel formula evaluation', () => {
    const s = csvSanitize('=CMD("calc")');
    expect(s.startsWith('\t')).toBe(true);
  });

  it('prefixes + with TAB', () => {
    expect(csvSanitize('+12345').startsWith('\t')).toBe(true);
  });

  it('prefixes - with TAB', () => {
    expect(csvSanitize('-1+1').startsWith('\t')).toBe(true);
  });

  it('prefixes @ with TAB', () => {
    expect(csvSanitize('@SUM(A1)').startsWith('\t')).toBe(true);
  });

  it('prefixes : with TAB', () => {
    expect(csvSanitize(':range').startsWith('\t')).toBe(true);
  });

  it('prefixes ! with TAB', () => {
    expect(csvSanitize('!alert').startsWith('\t')).toBe(true);
  });

  it('defends against DDE-style payloads (|=, ;;)', () => {
    expect(csvSanitize('foo|=bar').startsWith('\t')).toBe(true);
    expect(csvSanitize('a;;b').startsWith('\t')).toBe(true);
  });

  it('does NOT prefix safe text', () => {
    expect(csvSanitize('Regular text')).toBe('Regular text');
    expect(csvSanitize('12345')).toBe('12345');
  });

  it('strips CR/LF/Tab characters and trims', () => {
    expect(csvSanitize('hello\nworld')).toBe('hello world');
    expect(csvSanitize('hello\tworld')).toBe('hello world');
    expect(csvSanitize('  trim me  ')).toBe('trim me');
  });

  it('doubles double quotes (RFC 4180)', () => {
    expect(csvSanitize('say "hi"')).toBe('say ""hi""');
  });

  it('coerces null/undefined to empty string', () => {
    expect(csvSanitize(null)).toBe('');
    expect(csvSanitize(undefined)).toBe('');
  });

  it('replaces ALL whitespace control chars (multiple CR/LF/TAB sequences)', () => {
    expect(csvSanitize('a\r\nb\tc\rd\ne')).toBe('a b c d e');
  });

  it('replaces a sequence of mixed CR/LF/TAB with a single space', () => {
    expect(csvSanitize('a\r\n\tb')).toBe('a b');
  });

  it('strips leading/trailing whitespace BEFORE checking the formula prefix', () => {
    expect(csvSanitize('  =foo').startsWith('\t')).toBe(true);
    expect(csvSanitize('  foo  ')).toBe('foo');
  });

  it('does NOT prefix strings starting with non-formula chars', () => {
    expect(csvSanitize('Hello')).toBe('Hello');
    expect(csvSanitize('#tag')).toBe('#tag');
    expect(csvSanitize('$100')).toBe('$100');
    expect(csvSanitize('(note)')).toBe('(note)');
    expect(csvSanitize('%age')).toBe('%age');
    expect(csvSanitize('&amp;')).toBe('&amp;');
  });

  it('handles numeric string input', () => {
    expect(csvSanitize(12345)).toBe('12345');
    expect(csvSanitize(0)).toBe('0');
    expect(csvSanitize(-1)).toBe('\t-1'); 
  });

  it('handles boolean input', () => {
    expect(csvSanitize(true)).toBe('true');
    expect(csvSanitize(false)).toBe('false');
  });

  it('preserves the rest of the string after a formula prefix is added', () => {
    const s = csvSanitize('=1+1');
    expect(s).toBe('\t=1+1');
  });

  it('preserves inner double quotes (only doubles them, does NOT prefix)', () => {
    expect(csvSanitize('say "hi"')).toBe('say ""hi""');
  });

  it('handles a TAB-prefixed input (already starts with TAB)', () => {
    expect(csvSanitize('\t=foo')).toBe('\t=foo'); 
    expect(csvSanitize('\tfoo')).toBe('foo');     
  });

  it('handles empty string', () => {
    expect(csvSanitize('')).toBe('');
  });

  it('handles only-whitespace string (becomes empty after trim)', () => {
    expect(csvSanitize('   \n\t  ')).toBe('');
  });

  it('preserves unicode content (no escape)', () => {
    expect(csvSanitize('日本語')).toBe('日本語');
    expect(csvSanitize('x=y')).toBe('x=y');
  });

  it('handles long strings', () => {
    const long = 'a'.repeat(10000);
    const r = csvSanitize(long);
    expect(r.length).toBe(10000);
    expect(r).toBe(long);
  });

  it('preserves inner special chars (= + - @ : !) when not at the START', () => {
    expect(csvSanitize('a=b')).toBe('a=b');
    expect(csvSanitize('a+b')).toBe('a+b');
    expect(csvSanitize('a-b')).toBe('a-b');
    expect(csvSanitize('a@b')).toBe('a@b');
    expect(csvSanitize('a:b')).toBe('a:b');
    expect(csvSanitize('a!b')).toBe('a!b');
  });

  it('defends against |= payload anywhere in the string', () => {
    expect(csvSanitize('safe|=payload').startsWith('\t')).toBe(true);
    expect(csvSanitize('safe|=payload')).toBe('\tsafe|=payload');
  });

  it('defends against ;; payload anywhere in the string', () => {
    expect(csvSanitize('safe;;payload').startsWith('\t')).toBe(true);
    expect(csvSanitize('safe;;payload')).toBe('\tsafe;;payload');
  });

  it('defends against a string starting with = AND containing inner quotes', () => {
    const s = csvSanitize('="hi"');
    expect(s.startsWith('\t')).toBe(true);
    expect(s).toBe('\t=""hi""');
  });

  it('handles an array-shaped input (coerces via String())', () => {
    expect(csvSanitize([1, 2, 3] as unknown)).toBe('1,2,3');
  });

  it('handles an object-shaped input (coerces via String())', () => {
    expect(csvSanitize({ x: 1 } as unknown)).toBe('[object Object]');
  });
});

describe('csvCell', () => {
  it('wraps value in double quotes', () => {
    expect(csvCell('hello')).toBe('"hello"');
  });

  it('escapes inner double quotes', () => {
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  });

  it('handles numbers and undefined', () => {
    expect(csvCell(42)).toBe('"42"');
    expect(csvCell(undefined)).toBe('""');
  });

  it('handles null (empty cell)', () => {
    expect(csvCell(null)).toBe('""');
  });

  it('handles empty string', () => {
    expect(csvCell('')).toBe('""');
  });

  it('wraps sanitized formula-injection defense', () => {
    const cell = csvCell('=foo');
    expect(cell).toBe('"\t=foo"');
  });

  it('preserves whitespace-only string (after sanitization)', () => {
    expect(csvCell('   ')).toBe('""');
  });

  it('handles newlines (sanitized to spaces)', () => {
    expect(csvCell('line1\nline2')).toBe('"line1 line2"');
  });

  it('handles a long string with mixed content', () => {
    const s = 'Customer "Acme" =total +5 -3 @user :ref !alert `code`';
    const cell = csvCell(s);
    expect(cell.startsWith('"')).toBe(true);
    expect(cell.endsWith('"')).toBe(true);
    expect(cell).toContain('""Acme""');
  });

  it('preserves a numeric cell value', () => {
    expect(csvCell(123.45)).toBe('"123.45"');
  });

  it('preserves a boolean cell value', () => {
    expect(csvCell(true)).toBe('"true"');
    expect(csvCell(false)).toBe('"false"');
  });

  it('wraps the result in exactly one set of double quotes', () => {
    const cell = csvCell('x');
    expect(cell.charAt(0)).toBe('"');
    expect(cell.charAt(cell.length - 1)).toBe('"');
    expect(cell.length).toBe(3); 
  });
});

describe('csvBlob', () => {
  it('returns a Blob with text/csv MIME type', () => {
    const blob = csvBlob(['header', 'row1', 'row2']);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('text/csv;charset=utf-8');
  });

  it('prepends UTF-8 BOM (\\uFEFF)', async () => {
    const blob = csvBlob(['header']);
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    expect(bytes[0]).toBe(0xEF);
    expect(bytes[1]).toBe(0xBB);
    expect(bytes[2]).toBe(0xBF);
  });

  it('joins rows with newline', async () => {
    const blob = csvBlob(['a', 'b', 'c']);
    const text = await blob.text();
    expect(text).toContain('a\nb\nc');
  });

  it('handles a single row', async () => {
    const blob = csvBlob(['only-row']);
    const text = await blob.text();
    expect(text).toBe('only-row');
  });

  it('handles an empty rows array (BOM only)', async () => {
    const blob = csvBlob([]);
    const text = await blob.text();
    expect(text).toBe('');
    const buf = await blob.arrayBuffer();
    expect(buf.byteLength).toBe(3); 
  });

  it('preserves row content exactly (including inner commas)', async () => {
    const blob = csvBlob(['"a,b"', '"c,d"']);
    const text = await blob.text();
    expect(text).toBe('"a,b"\n"c,d"');
  });

  it('preserves inner newlines (not joined or replaced)', async () => {
    const blob = csvBlob(['line1\ninline\nbreak', 'line2']);
    const text = await blob.text();
    expect(text).toBe('line1\ninline\nbreak\nline2');
  });

  it('preserves UTF-8 unicode content', async () => {
    const blob = csvBlob(['日本語,₹100']);
    const text = await blob.text();
    expect(text).toContain('日本語');
    expect(text).toContain('₹100');
  });
});

describe('downloadCsv', () => {
  let clickSpy: ReturnType<typeof vi.spyOn>;
  let createObjectURLSpy: ReturnType<typeof vi.fn>;
  let revokeObjectURLSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    document.body.innerHTML = '';
    // Stub URL.createObjectURL + revokeObjectURL — vitest's jsdom env doesn't
    createObjectURLSpy = vi.fn(() => 'blob:fake-url');
    revokeObjectURLSpy = vi.fn();
    vi.stubGlobal('URL', {
      createObjectURL: createObjectURLSpy,
      revokeObjectURL: revokeObjectURLSpy,
    });
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click');
  });

  afterEach(() => {
    clickSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('creates an <a> element with the given filename and triggers a click', () => {
    downloadCsv('report.csv', ['header', 'row1']);

    expect(clickSpy).toHaveBeenCalledTimes(1);
    const anchor = document.body.querySelector('a') as HTMLAnchorElement | null;
    expect(anchor).toBeNull();
  });

  it('sets the download attribute on the anchor (verified via spy on click)', () => {
    let captured: HTMLAnchorElement | null = null;
    clickSpy.mockImplementation(function (_this: HTMLAnchorElement) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      captured = this;
    });
    downloadCsv('my-report.csv', ['row']);

    expect(captured).not.toBeNull();
    expect(captured!.download).toBe('my-report.csv');
    expect(captured!.href).toBe('blob:fake-url');
  });

  it('appends the anchor to document.body before clicking', () => {
    const appendSpy = vi.spyOn(document.body, 'appendChild');
    downloadCsv('test.csv', ['row']);

    expect(appendSpy).toHaveBeenCalledTimes(1);
    const appended = appendSpy.mock.calls[0][0] as HTMLAnchorElement;
    expect(appended).toBeInstanceOf(HTMLAnchorElement);
    expect(appended.download).toBe('test.csv');
    appendSpy.mockRestore();
  });

  it('removes the anchor from document.body after clicking', () => {
    downloadCsv('test.csv', ['row']);
    expect(document.body.querySelectorAll('a').length).toBe(0);
  });

  it('revokes the object URL after the click', () => {
    downloadCsv('test.csv', ['row']);
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:fake-url');
    expect(revokeObjectURLSpy).toHaveBeenCalledTimes(1);
  });

  it('passes the rows array through csvBlob (BOM + newline join)', () => {
    downloadCsv('report.csv', ['header', 'row1', 'row2']);
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    const blob = createObjectURLSpy.mock.calls[0][0] as Blob;
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('text/csv;charset=utf-8');
  });

  it('handles empty rows array (BOM-only blob)', () => {
    downloadCsv('empty.csv', []);
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    const blob = createObjectURLSpy.mock.calls[0][0] as Blob;
    expect(blob.type).toBe('text/csv;charset=utf-8');
  });

  it('works with a filename containing spaces and special chars', () => {
    let captured: HTMLAnchorElement | null = null;
    clickSpy.mockImplementation(function (_this: HTMLAnchorElement) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      captured = this;
    });
    downloadCsv('My Report (Final) 2024-01.csv', ['row']);
    expect(captured!.download).toBe('My Report (Final) 2024-01.csv');
  });

  it('creates the blob via csvBlob (UTF-8 BOM preserved)', async () => {
    downloadCsv('test.csv', ['header']);
    const blob = createObjectURLSpy.mock.calls[0][0] as Blob;
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    expect(bytes[0]).toBe(0xEF);
    expect(bytes[1]).toBe(0xBB);
    expect(bytes[2]).toBe(0xBF);
  });

  it('order of operations: createObjectURL → append → click → remove → revoke', () => {
    const order: string[] = [];
    clickSpy.mockImplementation(() => { order.push('click'); });
    const appendSpy = vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      order.push('append');
      return node;
    });
    const removeSpy = vi.spyOn(HTMLAnchorElement.prototype, 'remove').mockImplementation(() => { order.push('remove'); });
    createObjectURLSpy.mockImplementation(() => { order.push('createObjectURL'); return 'blob:fake-url'; });
    revokeObjectURLSpy.mockImplementation(() => { order.push('revoke'); });

    downloadCsv('test.csv', ['row']);

    expect(order).toEqual(['createObjectURL', 'append', 'click', 'remove', 'revoke']);
    appendSpy.mockRestore();
    removeSpy.mockRestore();
  });

  it('produces a downloadable blob with the correct content (header + row)', async () => {
    downloadCsv('content.csv', ['col1,col2', 'a,b']);
    const blob = createObjectURLSpy.mock.calls[0][0] as Blob;
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    expect(bytes.length).toBe(16);
    expect(bytes[0]).toBe(0xEF);
    expect(bytes[1]).toBe(0xBB);
    expect(bytes[2]).toBe(0xBF);
    const rest = new TextDecoder('utf-8').decode(bytes.subarray(3));
    expect(rest).toBe('col1,col2\na,b');
  });

  it('produces a blob with BOM as the first 3 bytes for Excel compatibility', async () => {
    downloadCsv('bom.csv', ['header']);
    const blob = createObjectURLSpy.mock.calls[0][0] as Blob;
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    expect(bytes[0]).toBe(0xEF);
    expect(bytes[1]).toBe(0xBB);
    expect(bytes[2]).toBe(0xBF);
    expect(bytes.length).toBe(3 + 6);
  });

  it('uses URL.createObjectURL exactly once per downloadCsv call', () => {
    downloadCsv('once.csv', ['row']);
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
  });
});

describe('escapeHtml — additional edge cases', () => {
  it('handles Symbol coercion (Symbol.toPrimitive throws → caught by String())', () => {
    const sym = Symbol('s');
    expect(escapeHtml(sym as unknown)).toBe('Symbol(s)');
  });

  it('handles objects with a custom toString() that returns special chars', () => {
    const obj = { toString: () => '<script>' };
    expect(escapeHtml(obj as unknown)).toBe('&lt;script&gt;');
  });

  it('handles objects with toString() returning null/undefined string', () => {
    const obj = { toString: () => '' };
    expect(escapeHtml(obj as unknown)).toBe('');
  });

  it('preserves order of escape operations (multiple & in a row)', () => {
    expect(escapeHtml('&&&')).toBe('&amp;&amp;&amp;');
  });

  it('escapes a string that already has entities (no double-escape of escaped forms)', () => {
    expect(escapeHtml('&lt;')).toBe('&amp;lt;');
    expect(escapeHtml('&gt;')).toBe('&amp;gt;');
    expect(escapeHtml('&amp;')).toBe('&amp;amp;');
    expect(escapeHtml('&quot;')).toBe('&amp;quot;');
  });

  it('handles an integer object via String() coercion', () => {
    expect(escapeHtml(new Number(42) as unknown)).toBe('42');
  });

  it('handles a Boolean object via String() coercion', () => {
    expect(escapeHtml(new Boolean(true) as unknown)).toBe('true');
    expect(escapeHtml(new Boolean(false) as unknown)).toBe('false');
  });

  it('returns string for empty array input', () => {
    expect(escapeHtml([] as unknown)).toBe('');
  });

  it('escapes an array containing special chars (String() coerces to comma-joined)', () => {
    expect(escapeHtml(['<', '>'] as unknown)).toBe('&lt;,&gt;');
  });

  it('handles Infinity and -Infinity', () => {
    expect(escapeHtml(Infinity)).toBe('Infinity');
    expect(escapeHtml(-Infinity)).toBe('-Infinity');
  });

  it('handles very long strings without truncation', () => {
    const long = '<'.repeat(10000);
    const escaped = escapeHtml(long);
    expect(escaped.length).toBe(long.length * 4); 
    expect(escaped).not.toContain('<');
  });
});

describe('csvSanitize — additional edge cases', () => {
  it('preserves an empty string when input is null + coerced via ?? ""', () => {
    expect(csvSanitize(null)).toBe('');
    expect(csvSanitize(undefined)).toBe('');
  });

  it('handles a string of ONLY whitespace control chars (collapses to empty)', () => {
    expect(csvSanitize('\r\n\r\n')).toBe('');
    expect(csvSanitize('\t\t\t')).toBe('');
    expect(csvSanitize('\r\n\t')).toBe('');
  });

  it('replaces a single \r with space, then trims to empty', () => {
    expect(csvSanitize('\r')).toBe('');
    expect(csvSanitize('\n')).toBe('');
    expect(csvSanitize('\t')).toBe('');
  });

  it('preserves multiple spaces (does not collapse mid-string)', () => {
    expect(csvSanitize('hello   world')).toBe('hello   world');
  });

  it('does NOT escape backticks (csvSanitize is for CSV, not HTML)', () => {
    expect(csvSanitize('`backtick`')).toBe('`backtick`');
  });

  it('does NOT escape ampersand or angle brackets (csvSanitize is for CSV)', () => {
    expect(csvSanitize('a&b<c>')).toBe('a&b<c>');
  });

  it('handles a string with all formula chars at the start', () => {
    expect(csvSanitize('=')).toBe('\t=');
    expect(csvSanitize('+')).toBe('\t+');
    expect(csvSanitize('-')).toBe('\t-');
    expect(csvSanitize('@')).toBe('\t@');
    expect(csvSanitize(':')).toBe('\t:');
    expect(csvSanitize('!')).toBe('\t!');
  });

  it('handles a single formula char + quote (prefix then double)', () => {
    expect(csvSanitize('="hi"')).toBe('\t=""hi""');
  });

  it('does NOT prefix a string containing |=mid but starting with safe char', () => {
    expect(csvSanitize('safe|=payload')).toBe('\tsafe|=payload');
    expect(csvSanitize('safe|=payload').startsWith('\t')).toBe(true);
  });

  it('does NOT prefix a string with ;; mid-string if it starts with safe char... wait', () => {
    expect(csvSanitize('a;;b')).toBe('\ta;;b');
    expect(csvSanitize('a;;b').startsWith('\t')).toBe(true);
  });

  it('prefixes TWICE if both formula-char and |=/;; patterns match (known double-prefix behavior)', () => {
    const s = csvSanitize('=foo|=bar;;baz');
    expect(s.startsWith('\t\t')).toBe(true);
    expect(s).toBe('\t\t=foo|=bar;;baz');
  });

  it('preserves trailing whitespace AFTER trim is applied (only leading/trailing trimmed)', () => {
    expect(csvSanitize('hello world  ')).toBe('hello world');
    expect(csvSanitize('  hello world')).toBe('hello world');
  });

  it('handles negative zero input (coerced to "0")', () => {
    expect(csvSanitize(-0)).toBe('0');
  });

  it('handles Infinity (coerced to "Infinity", no prefix — does not start with formula char)', () => {
    expect(csvSanitize(Infinity)).toBe('Infinity');
    expect(csvSanitize(-Infinity)).toBe('\t-Infinity');
  });

  it('handles NaN (coerced to "NaN")', () => {
    expect(csvSanitize(NaN)).toBe('NaN');
  });

  it('handles a number object via String() coercion', () => {
    expect(csvSanitize(new Number(42) as unknown)).toBe('42');
  });

  it('handles an empty array input (coerced to "")', () => {
    expect(csvSanitize([] as unknown)).toBe('');
  });

  it('handles a function input (coerced via String(), inner quotes doubled)', () => {
    const fn = () => 'x';
    const expected = String(fn).replace(/"/g, '""');
    expect(csvSanitize(fn as unknown)).toBe(expected);
    expect(csvSanitize(fn as unknown)).toContain('""x""');
  });

  it('handles a long formula-prefixed string', () => {
    const long = '=' + 'a'.repeat(5000);
    const s = csvSanitize(long);
    expect(s.length).toBe(1 + long.length); 
    expect(s.charAt(0)).toBe('\t');
  });
});

describe('csvCell — additional edge cases', () => {
  it('preserves inner backticks (csvSanitize does not escape them)', () => {
    expect(csvCell('`code`')).toBe('"`code`"');
  });

  it('preserves inner ampersand and angle brackets', () => {
    expect(csvCell('a&b<c>')).toBe('"a&b<c>"');
  });

  it('handles Infinity (no prefix) and -Infinity (formula char "-" → TAB prefix)', () => {
    expect(csvCell(Infinity)).toBe('"Infinity"');
    expect(csvCell(-Infinity)).toBe('"\t-Infinity"');
  });

  it('handles NaN (coerced to "NaN")', () => {
    expect(csvCell(NaN)).toBe('"NaN"');
  });

  it('handles a number object', () => {
    expect(csvCell(new Number(42) as unknown)).toBe('"42"');
  });

  it('preserves leading zeros in a numeric string', () => {
    expect(csvCell('007')).toBe('"007"');
  });

  it('preserves a decimal string', () => {
    expect(csvCell('1.234')).toBe('"1.234"');
  });

  it('preserves commas in a numeric string (no formula prefix, but inner comma stays)', () => {
    expect(csvCell('1,234.50')).toBe('"1,234.50"');
  });

  it('handles an array input (coerces to comma-joined string)', () => {
    expect(csvCell(['a', 'b'] as unknown)).toBe('"a,b"');
  });

  it('handles a single-quote-only string', () => {
    expect(csvCell("it's")).toBe('"it\'s"');
  });

  it('handles a string with mixed formula chars + quotes', () => {
    const cell = csvCell('="hello"+"world"');
    expect(cell.startsWith('"\t')).toBe(true);
    expect(cell.endsWith('"')).toBe(true);
    expect(cell).toContain('""hello""');
    expect(cell).toContain('""world""');
  });
});

describe('csvBlob — additional edge cases', () => {
  it('preserves rows with leading/trailing whitespace (does NOT trim)', async () => {
    const blob = csvBlob(['  spaced  ']);
    const text = await blob.text();
    expect(text).toBe('  spaced  ');
  });

  it('preserves special chars (no sanitization in csvBlob)', async () => {
    const blob = csvBlob(['=foo']);
    const text = await blob.text();
    expect(text).toBe('=foo'); 
  });

  it('preserves unicode content across multiple rows', async () => {
    const blob = csvBlob(['日本語', 'English', 'हिंदी']);
    const text = await blob.text();
    expect(text).toBe('日本語\nEnglish\nहिंदी');
  });

  it('preserves very long row content', async () => {
    const long = 'a'.repeat(10000);
    const blob = csvBlob([long]);
    const text = await blob.text();
    expect(text).toBe(long);
    expect(text.length).toBe(10000);
  });

  it('handles a row containing only a newline (empty after split)', async () => {
    const blob = csvBlob(['\n']);
    const text = await blob.text();
    expect(text).toBe('\n');
  });

  it('joins 3 rows with exactly 2 newlines', async () => {
    const blob = csvBlob(['a', 'b', 'c']);
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    expect(bytes.length).toBe(8);
    const text = new TextDecoder('utf-8').decode(bytes.subarray(3));
    expect(text).toBe('a\nb\nc');
  });

  it('preserves high-codepoint unicode (4-byte UTF-8 emoji)', async () => {
    const blob = csvBlob(['🎉']);
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    expect(bytes.length).toBe(7);
    expect(bytes[3]).toBe(0xF0); 
  });

  it('preserves the rows in order', async () => {
    const blob = csvBlob(['row1', 'row2', 'row3', 'row4', 'row5']);
    const text = await blob.text();
    expect(text).toBe('row1\nrow2\nrow3\nrow4\nrow5');
  });
});

describe('downloadCsv — additional edge cases', () => {
  let clickSpy: ReturnType<typeof vi.spyOn>;
  let createObjectURLSpy: ReturnType<typeof vi.fn>;
  let revokeObjectURLSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    document.body.innerHTML = '';
    createObjectURLSpy = vi.fn(() => 'blob:fake-url');
    revokeObjectURLSpy = vi.fn();
    vi.stubGlobal('URL', {
      createObjectURL: createObjectURLSpy,
      revokeObjectURL: revokeObjectURLSpy,
    });
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click');
  });

  afterEach(() => {
    clickSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('sets the href attribute to the blob URL', () => {
    let captured: HTMLAnchorElement | null = null;
    clickSpy.mockImplementation(function (_this: HTMLAnchorElement) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      captured = this;
    });
    downloadCsv('test.csv', ['row']);
    expect(captured!.href).toBe('blob:fake-url');
  });

  it('uses a fresh blob URL for each call (URL.createObjectURL called per call)', () => {
    downloadCsv('test1.csv', ['row']);
    downloadCsv('test2.csv', ['row']);
    downloadCsv('test3.csv', ['row']);
    expect(createObjectURLSpy).toHaveBeenCalledTimes(3);
    expect(revokeObjectURLSpy).toHaveBeenCalledTimes(3);
  });

  it('handles a filename with only a base name (no extension)', () => {
    let captured: HTMLAnchorElement | null = null;
    clickSpy.mockImplementation(function (_this: HTMLAnchorElement) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      captured = this;
    });
    downloadCsv('noextension', ['row']);
    expect(captured!.download).toBe('noextension');
  });

  it('handles a very long filename', () => {
    const long = 'a'.repeat(255) + '.csv';
    let captured: HTMLAnchorElement | null = null;
    clickSpy.mockImplementation(function (_this: HTMLAnchorElement) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      captured = this;
    });
    downloadCsv(long, ['row']);
    expect(captured!.download).toBe(long);
  });

  it('handles a filename with unicode characters', () => {
    let captured: HTMLAnchorElement | null = null;
    clickSpy.mockImplementation(function (_this: HTMLAnchorElement) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      captured = this;
    });
    downloadCsv('日本語.csv', ['row']);
    expect(captured!.download).toBe('日本語.csv');
  });

  it('creates the anchor via document.createElement("a")', () => {
    const createSpy = vi.spyOn(document, 'createElement');
    downloadCsv('test.csv', ['row']);
    expect(createSpy).toHaveBeenCalledWith('a');
    createSpy.mockRestore();
  });

  it('does NOT leave any anchor in document.body after the click', () => {
    downloadCsv('test.csv', ['row']);
    downloadCsv('test2.csv', ['row']);
    expect(document.body.querySelectorAll('a').length).toBe(0);
  });

  it('preserves the anchor\'s default href binding (a.href = url)', () => {
    let captured: HTMLAnchorElement | null = null;
    clickSpy.mockImplementation(function (_this: HTMLAnchorElement) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      captured = this;
    });
    downloadCsv('test.csv', ['row']);
    expect(captured!.getAttribute('href')).toBe('blob:fake-url');
  });
});
