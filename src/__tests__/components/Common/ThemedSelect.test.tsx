import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ThemedSelect, { type ThemedSelectProps } from '@/components/Common/ThemedSelect';

const OPTIONS = (
  <>
    <option value="a">Alpha</option>
    <option value="b">Beta</option>
    <option value="c">Charlie</option>
  </>
);

function setup(props: Partial<ThemedSelectProps> = {}) {
  const { children = OPTIONS, ...rest } = props;
  const onChange = vi.fn();
  const utils = render(
    <ThemedSelect value="a" onChange={onChange} {...rest}>
      {children}
    </ThemedSelect>,
  );
  return { onChange, trigger: screen.getByRole('combobox'), ...utils };
}

function openMenu(trigger: HTMLElement): HTMLElement {
  fireEvent.click(trigger);
  return screen.getByRole('listbox');
}

describe('ThemedSelect — rendering', () => {
  it('renders a button trigger with combobox semantics', () => {
    const { trigger } = setup();
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger).toHaveAttribute('type', 'button');
    expect(trigger).toHaveAttribute('role', 'combobox');
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).not.toHaveAttribute('aria-controls');
    expect(trigger).not.toHaveAttribute('aria-activedescendant');
    expect(trigger).not.toHaveAttribute('data-open');
  });

  it('shows the selected option label in the trigger (.tselect-value)', () => {
    const { container } = setup({ value: 'b' });
    const valueSpan = container.querySelector('.tselect-value');
    expect(valueSpan).not.toBeNull();
    expect(valueSpan).toHaveTextContent('Beta');
  });

  it('falls back to the raw value string when no option matches', () => {
    const { container } = setup({ value: 'zzz' });
    expect(container.querySelector('.tselect-value')).toHaveTextContent('zzz');
  });

  it('renders an empty trigger label for a null value', () => {
    const { container } = setup({ value: null });
    expect(container.querySelector('.tselect-value')?.textContent).toBe('');
  });

  it('applies custom className on top of the base trigger class', () => {
    const { trigger } = setup({ className: 'input-field w-32' });
    expect(trigger.className).toContain('tselect-trigger');
    expect(trigger.className).toContain('input-field');
    expect(trigger.className).toContain('w-32');
  });

  it('passes id, name, title and aria-label through to the trigger', () => {
    const { trigger } = setup({
      id: 'country',
      name: 'country',
      title: 'Pick a country',
      'aria-label': 'Country picker',
    });
    expect(trigger).toHaveAttribute('id', 'country');
    expect(trigger).toHaveAttribute('name', 'country');
    expect(trigger).toHaveAttribute('title', 'Pick a country');
    expect(trigger).toHaveAttribute('aria-label', 'Country picker');
  });

  it('does not render a native <select> element', () => {
    const { container } = setup();
    expect(container.querySelector('select')).toBeNull();
    expect(document.body.querySelector('select')).toBeNull();
  });

  it('is fully controlled — the trigger label follows the value prop', () => {
    const { rerender } = render(
      <ThemedSelect value="a" onChange={() => {}}>
        {OPTIONS}
      </ThemedSelect>,
    );
    expect(screen.getByRole('combobox')).toHaveTextContent('Alpha');
    rerender(
      <ThemedSelect value="c" onChange={() => {}}>
        {OPTIONS}
      </ThemedSelect>,
    );
    expect(screen.getByRole('combobox')).toHaveTextContent('Charlie');
  });
});

describe('ThemedSelect — opening & closing', () => {
  it('opens a listbox portal on trigger click', () => {
    const { container, trigger } = setup();
    const menu = openMenu(trigger);
    expect(menu).toBeInTheDocument();
    expect(container.contains(menu)).toBe(false);
    expect(document.body.contains(menu)).toBe(true);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('data-open', 'true');
    expect(trigger.getAttribute('aria-controls')).toBe(menu.id);
  });

  it('renders every option with role=option and an accessible name', () => {
    const { trigger } = setup();
    openMenu(trigger);
    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(screen.getByRole('option', { name: 'Alpha' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Beta' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Charlie' })).toBeInTheDocument();
  });

  it('marks the selected option with aria-selected and .is-selected', () => {
    const { trigger } = setup({ value: 'b' });
    openMenu(trigger);
    const selected = screen.getByRole('option', { name: 'Beta' });
    expect(selected).toHaveAttribute('aria-selected', 'true');
    expect(selected.className).toContain('is-selected');
    for (const o of screen.getAllByRole('option')) {
      if (o === selected) continue;
      expect(o).toHaveAttribute('aria-selected', 'false');
      expect(o.className).not.toContain('is-selected');
    }
  });

  it('positions the menu fixed below the trigger (no flip in jsdom)', () => {
    const { trigger } = setup();
    const menu = openMenu(trigger);
    expect(menu.getAttribute('data-flip')).toBe('down');
    expect(menu.style.position).toBe('fixed');
  });

  it('closes when the trigger is clicked again', () => {
    const { trigger } = setup();
    openMenu(trigger);
    fireEvent.click(trigger);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes on Escape', () => {
    const { trigger } = setup();
    openMenu(trigger);
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes on Tab', () => {
    const { trigger } = setup();
    openMenu(trigger);
    fireEvent.keyDown(trigger, { key: 'Tab' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('closes on outside pointerdown', () => {
    const { trigger } = setup();
    openMenu(trigger);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('closes on window scroll (capture)', () => {
    const { trigger } = setup();
    openMenu(trigger);
    fireEvent.scroll(window);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('BUGFIX (v23): scrolling INSIDE the menu does NOT close it (wheel on a 20+ option list)', () => {
    const { trigger } = setup();
    const menu = openMenu(trigger);
    fireEvent.scroll(menu);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const option = screen.getByRole('option', { name: 'Beta' });
    fireEvent.scroll(option);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('BUGFIX (v23): scroll of ANOTHER container still closes the menu (page/panel scroll)', () => {
    const { trigger } = setup();
    openMenu(trigger);
    const panel = document.createElement('div');
    document.body.appendChild(panel);
    fireEvent.scroll(panel);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    panel.remove();
  });

  it('closes on window resize', () => {
    const { trigger } = setup();
    openMenu(trigger);
    fireEvent.resize(window);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('keeps only one menu open across multiple ThemedSelects', () => {
    render(
      <>
        <ThemedSelect value="a" aria-label="First" onChange={() => {}}>
          <option value="a">Alpha</option>
          <option value="b">Beta</option>
        </ThemedSelect>
        <ThemedSelect value="c" aria-label="Second" onChange={() => {}}>
          <option value="c">Gamma</option>
          <option value="d">Delta</option>
        </ThemedSelect>
      </>,
    );
    const first = screen.getByRole('combobox', { name: 'First' });
    const second = screen.getByRole('combobox', { name: 'Second' });

    fireEvent.click(first);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.click(second);
    expect(document.body.querySelectorAll('[role="listbox"]')).toHaveLength(1);
    expect(screen.getByRole('option', { name: 'Delta' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Alpha' })).not.toBeInTheDocument();
    expect(first).toHaveAttribute('aria-expanded', 'false');
    expect(second).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('ThemedSelect — selection & onChange contract', () => {
  it('fires onChange exactly once with a native-shaped event', () => {
    const { onChange, trigger } = setup({ name: 'letter' });
    openMenu(trigger);
    fireEvent.click(screen.getByRole('option', { name: 'Beta' }));
    expect(onChange).toHaveBeenCalledTimes(1);

    const e = onChange.mock.calls[0][0];
    expect(e.target.value).toBe('b');
    expect(e.target.name).toBe('letter');
    expect(e.target.type).toBe('select-one');
    expect(e.currentTarget.value).toBe('b');
    expect(e.currentTarget.name).toBe('letter');
    expect(e.nativeEvent).toBeInstanceOf(Event);
    expect(e.isTrusted).toBe(true);
    expect(typeof e.preventDefault).toBe('function');
    expect(typeof e.stopPropagation).toBe('function');
    expect(typeof e.persist).toBe('function');
  });

  it('omits target.name when no name prop is given', () => {
    const { onChange, trigger } = setup();
    openMenu(trigger);
    fireEvent.click(screen.getByRole('option', { name: 'Charlie' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].target.name).toBeUndefined();
  });

  it('does not fire onChange when clicking the already-selected option (still closes)', () => {
    const { onChange, trigger } = setup(); 
    openMenu(trigger);
    fireEvent.click(screen.getByRole('option', { name: 'Alpha' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('never fires onChange for open/close alone', () => {
    const { onChange, trigger } = setup();
    fireEvent.click(trigger); 
    fireEvent.click(trigger); 
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); 
    fireEvent.keyDown(trigger, { key: 'Escape' }); 
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ignores clicks on disabled options (no change, menu stays open)', () => {
    const onChange = vi.fn();
    render(
      <ThemedSelect value="a" onChange={onChange}>
        <option value="a">Alpha</option>
        <option value="b" disabled>
          Beta
        </option>
      </ThemedSelect>,
    );
    const trigger = screen.getByRole('combobox');
    openMenu(trigger);

    const beta = screen.getByRole('option', { name: 'Beta' });
    expect(beta).toHaveAttribute('aria-disabled', 'true');
    expect(beta.className).toContain('is-disabled');

    fireEvent.click(beta);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('listbox')).toBeInTheDocument(); 
  });
});

describe('ThemedSelect — keyboard navigation', () => {
  it('ArrowDown on a closed trigger opens the menu with the selected option highlighted', () => {
    const { trigger } = setup({ value: 'b' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    const menu = screen.getByRole('listbox');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    const highlighted = menu.querySelector('.tselect-option.is-highlight');
    expect(highlighted).toHaveTextContent('Beta');
    expect(trigger.getAttribute('aria-activedescendant')).toBe(highlighted?.id);
  });

  it('ArrowDown highlights the first ENABLED option when the value matches nothing', () => {
    const onChange = vi.fn();
    render(
      <ThemedSelect value="" onChange={onChange}>
        <option value="a" disabled>
          Alpha
        </option>
        <option value="b">Beta</option>
        <option value="c">Charlie</option>
      </ThemedSelect>,
    );
    const trigger = screen.getByRole('combobox');
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(
      screen.getByRole('listbox').querySelector('.is-highlight'),
    ).toHaveTextContent('Beta');
  });

  it('ArrowDown / ArrowUp move the highlight and update aria-activedescendant', () => {
    const { trigger } = setup({ value: 'a' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); 
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); 
    let highlighted = screen.getByRole('listbox').querySelector('.is-highlight');
    expect(highlighted).toHaveTextContent('Beta');
    expect(trigger.getAttribute('aria-activedescendant')).toBe(highlighted?.id);

    fireEvent.keyDown(trigger, { key: 'ArrowUp' }); 
    highlighted = screen.getByRole('listbox').querySelector('.is-highlight');
    expect(highlighted).toHaveTextContent('Alpha');
    expect(trigger.getAttribute('aria-activedescendant')).toBe(highlighted?.id);
  });

  it('Enter, Space and ArrowUp on a closed trigger all open the menu', () => {
    const { trigger } = setup();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: 'Escape' });

    fireEvent.keyDown(trigger, { key: ' ' }); 
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: 'Escape' });

    fireEvent.keyDown(trigger, { key: 'ArrowUp' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('Enter when open selects the highlighted option and closes the menu', () => {
    const { onChange, trigger } = setup({ value: 'a' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); 
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); 
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].target.value).toBe('b');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('Space when open also selects the highlighted option', () => {
    const { onChange, trigger } = setup({ value: 'a' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); 
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); 
    fireEvent.keyDown(trigger, { key: ' ' });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].target.value).toBe('b');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('skips disabled options while moving the highlight', () => {
    const onChange = vi.fn();
    render(
      <ThemedSelect value="a" onChange={onChange}>
        <option value="a">Alpha</option>
        <option value="b" disabled>
          Beta
        </option>
        <option value="c">Charlie</option>
      </ThemedSelect>,
    );
    const trigger = screen.getByRole('combobox');
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); 
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); 
    expect(
      screen.getByRole('listbox').querySelector('.is-highlight'),
    ).toHaveTextContent('Charlie');
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); 
    expect(
      screen.getByRole('listbox').querySelector('.is-highlight'),
    ).toHaveTextContent('Alpha');
    expect(onChange).not.toHaveBeenCalled(); 
  });

  it('wraps around at both ends of the list', () => {
    const { trigger } = setup({ value: 'c' }); 
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); 
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); 
    expect(
      screen.getByRole('listbox').querySelector('.is-highlight'),
    ).toHaveTextContent('Alpha');
    fireEvent.keyDown(trigger, { key: 'ArrowUp' }); 
    expect(
      screen.getByRole('listbox').querySelector('.is-highlight'),
    ).toHaveTextContent('Charlie');
  });

  it('Home / End jump to the first / last enabled option', () => {
    const onChange = vi.fn();
    render(
      <ThemedSelect value="" onChange={onChange}>
        <option value="a" disabled>
          Alpha
        </option>
        <option value="b">Beta</option>
        <option value="g" disabled>
          Gamma
        </option>
        <option value="d">Delta</option>
      </ThemedSelect>,
    );
    const trigger = screen.getByRole('combobox');
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); 
    expect(
      screen.getByRole('listbox').querySelector('.is-highlight'),
    ).toHaveTextContent('Beta');

    fireEvent.keyDown(trigger, { key: 'End' }); 
    expect(
      screen.getByRole('listbox').querySelector('.is-highlight'),
    ).toHaveTextContent('Delta');

    fireEvent.keyDown(trigger, { key: 'Home' }); 
    expect(
      screen.getByRole('listbox').querySelector('.is-highlight'),
    ).toHaveTextContent('Beta');
  });
});

describe('ThemedSelect — searchable mode', () => {
  const STATE_OPTIONS = (
    <>
      <option value="07-Delhi">07 - Delhi</option>
      <option value="27-Maharashtra">27 - Maharashtra</option>
      <option value="29-Karnataka">29 - Karnataka</option>
      <option value="33-Tamil Nadu">33 - Tamil Nadu</option>
    </>
  );

  it('renders a search box inside the open menu (not when closed)', () => {
    const { trigger } = setup({ searchable: true, children: STATE_OPTIONS });
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    openMenu(trigger);
    expect(screen.getByRole('searchbox', { name: /filter options/i })).toBeInTheDocument();
  });

  it('filters the option list by label substring (case-insensitive)', () => {
    const { trigger } = setup({ searchable: true, children: STATE_OPTIONS });
    openMenu(trigger);
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: 'maharashtra' } });
    const opts = screen.getAllByRole('option');
    expect(opts).toHaveLength(1);
    expect(opts[0]).toHaveTextContent('27 - Maharashtra');
  });

  it('filters by the numeric code too (value substring match)', () => {
    const { trigger } = setup({ searchable: true, children: STATE_OPTIONS });
    openMenu(trigger);
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: '27' } });
    const opts = screen.getAllByRole('option');
    expect(opts).toHaveLength(1);
    expect(opts[0].getAttribute('data-value')).toBe('27-Maharashtra');
  });

  it('shows a No matches empty state when nothing matches', () => {
    const { trigger } = setup({ searchable: true, children: STATE_OPTIONS });
    openMenu(trigger);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByText('No matches')).toBeInTheDocument();
  });

  it('Enter in the search box selects the highlighted (first filtered) option', () => {
    const onChange = vi.fn();
    render(
      <ThemedSelect value="07-Delhi" onChange={onChange} searchable>
        {STATE_OPTIONS}
      </ThemedSelect>,
    );
    const trigger = screen.getByRole('combobox');
    openMenu(trigger);
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: 'karnataka' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].target.value).toBe('29-Karnataka');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('ArrowDown/ArrowUp in the search box move the filtered highlight; Escape closes', () => {
    const { trigger } = setup({ searchable: true, children: STATE_OPTIONS, value: '07-Delhi' });
    openMenu(trigger);
    const search = screen.getByRole('searchbox');
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    expect(
      screen.getByRole('listbox').querySelector('.is-highlight'),
    ).toHaveTextContent('27 - Maharashtra');
    fireEvent.keyDown(search, { key: 'ArrowUp' });
    expect(
      screen.getByRole('listbox').querySelector('.is-highlight'),
    ).toHaveTextContent('07 - Delhi');
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('closing the menu resets the query (next open starts unfiltered)', () => {
    const { trigger } = setup({ searchable: true, children: STATE_OPTIONS });
    openMenu(trigger);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '27' } });
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' });
    openMenu(trigger);
    expect(screen.getAllByRole('option')).toHaveLength(4);
  });
});

describe('ThemedSelect — type-ahead', () => {
  it('selects the first matching option when CLOSED (fires onChange)', () => {
    const { onChange, trigger } = setup({ value: 'a' });
    fireEvent.keyDown(trigger, { key: 'c' }); 
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].target.value).toBe('c');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('moves the highlight when OPEN (no onChange)', () => {
    const { onChange, trigger } = setup({ value: 'a' });
    openMenu(trigger);
    fireEvent.keyDown(trigger, { key: 'c' });
    expect(onChange).not.toHaveBeenCalled();
    expect(
      screen.getByRole('listbox').querySelector('.is-highlight'),
    ).toHaveTextContent('Charlie');
  });

  it('accumulates a multi-character buffer', () => {
    const onChange = vi.fn();
    render(
      <ThemedSelect value="banana" onChange={onChange}>
        <option value="apple">Apple</option>
        <option value="apricot">Apricot</option>
        <option value="banana">Banana</option>
      </ThemedSelect>,
    );
    const trigger = screen.getByRole('combobox');
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); 
    fireEvent.keyDown(trigger, { key: 'a' }); 
    expect(
      screen.getByRole('listbox').querySelector('.is-highlight'),
    ).toHaveTextContent('Apple');
    fireEvent.keyDown(trigger, { key: 'p' }); 
    expect(
      screen.getByRole('listbox').querySelector('.is-highlight'),
    ).toHaveTextContent('Apple');
    fireEvent.keyDown(trigger, { key: 'r' }); 
    expect(
      screen.getByRole('listbox').querySelector('.is-highlight'),
    ).toHaveTextContent('Apricot');
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('ThemedSelect — disabled state', () => {
  it('blocks opening entirely when disabled', () => {
    const { onChange, trigger } = setup({ disabled: true });
    expect(trigger).toHaveAttribute('aria-disabled', 'true');
    expect(trigger).toBeDisabled();

    fireEvent.click(trigger);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('ThemedSelect — option parsing', () => {
  it('parses arrays and ignores false conditional children', () => {
    const onChange = vi.fn();
    render(
      <ThemedSelect value="a" onChange={onChange}>
        <option value="a">Alpha</option>
        {false && <option value="hidden">Hidden</option>}
        {['b', 'c'].map((v) => (
          <option key={v} value={v}>
            {v === 'b' ? 'Beta' : 'Charlie'}
          </option>
        ))}
      </ThemedSelect>,
    );
    openMenu(screen.getByRole('combobox'));
    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(screen.queryByRole('option', { name: 'Hidden' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Beta' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Charlie' })).toBeInTheDocument();
  });

  it('flattens Fragment-wrapped children (regression: silently dropped)', () => {
    const onChange = vi.fn();
    render(
      <ThemedSelect value="a" onChange={onChange}>
        <>
          <option value="a">Alpha</option>
          <option value="b">Beta</option>
        </>
      </ThemedSelect>,
    );
    const trigger = screen.getByRole('combobox');
    expect(trigger.querySelector('.tselect-value')).toHaveTextContent('Alpha');
    openMenu(trigger);
    expect(screen.getAllByRole('option')).toHaveLength(2);
    expect(screen.getByRole('option', { name: 'Beta' })).toBeInTheDocument();
  });

  it('flattens <optgroup> children into the option list', () => {
    const onChange = vi.fn();
    render(
      <ThemedSelect value="a" onChange={onChange}>
        <option value="a">Alpha</option>
        <optgroup label="Letters">
          <option value="b">Beta</option>
          <option value="c" disabled>
            Charlie
          </option>
        </optgroup>
      </ThemedSelect>,
    );
    openMenu(screen.getByRole('combobox'));
    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(screen.getByRole('option', { name: 'Beta' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Charlie' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('shows a "No options" placeholder when there are no options', () => {
    const onChange = vi.fn();
    render(
      <ThemedSelect value="" onChange={onChange}>
        {null}
      </ThemedSelect>,
    );
    const menu = openMenu(screen.getByRole('combobox'));
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(menu.querySelector('.tselect-empty')).toHaveTextContent('No options');
  });

  it('matches a number value prop against stringified option values', () => {
    const onChange = vi.fn();
    render(
      <ThemedSelect value={2} onChange={onChange}>
        <option value={1}>One</option>
        <option value={2}>Two</option>
      </ThemedSelect>,
    );
    const trigger = screen.getByRole('combobox');
    expect(trigger.querySelector('.tselect-value')).toHaveTextContent('Two');
    expect(trigger).toHaveAttribute('data-value', '2'); 
    openMenu(trigger);
    expect(screen.getByRole('option', { name: 'Two' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});

describe('ThemedSelect — data-value test hooks', () => {

  it('trigger exposes data-value equal to the current value', () => {
    const { trigger } = setup({ value: 'b' });
    expect(trigger).toHaveAttribute('data-value', 'b');
  });

  it('trigger data-value updates after rerender with a new value', () => {
    const { rerender } = render(
      <ThemedSelect value="a" onChange={() => {}}>
        {OPTIONS}
      </ThemedSelect>,
    );
    expect(screen.getByRole('combobox')).toHaveAttribute('data-value', 'a');
    rerender(
      <ThemedSelect value="c" onChange={() => {}}>
        {OPTIONS}
      </ThemedSelect>,
    );
    expect(screen.getByRole('combobox')).toHaveAttribute('data-value', 'c');
  });

  it('each option div exposes data-value (selectable by value)', () => {
    const { trigger } = setup();
    openMenu(trigger);
    const opts = screen.getAllByRole('option');
    expect(opts.map((o) => o.getAttribute('data-value'))).toEqual(['a', 'b', 'c']);
    expect(screen.getByRole('option', { name: 'Beta' })).toHaveAttribute(
      'data-value',
      'b',
    );
  });

  it('trigger data-value is the empty string for a null value', () => {
    const { trigger } = setup({ value: null });
    expect(trigger).toHaveAttribute('data-value', '');
  });
});

describe('ThemedSelect — v23 opt-in option affordances (data-swatch / data-font)', () => {

  const SWATCH = 'oklch(0.46 0.18 250)';
  const FONT = "'Poppins', sans-serif";

  function setupAffordance() {
    const onChange = vi.fn();
    const utils = render(
      <ThemedSelect value="a" onChange={onChange} aria-label="Picker">
        <option value="a" data-swatch={SWATCH} data-font={FONT}>
          Alpha
        </option>
        <option value="b">Beta</option>
      </ThemedSelect>,
    );
    return { onChange, trigger: screen.getByRole('combobox'), ...utils };
  }

  it('renders a .tselect-swatch dot on options carrying data-swatch', () => {
    const { trigger } = setupAffordance();
    openMenu(trigger);
    const alpha = screen.getByRole('option', { name: 'Alpha' });
    const dot = alpha.querySelector('.tselect-swatch') as HTMLElement | null;
    expect(dot).not.toBeNull();
    expect(dot!.getAttribute('style')).toContain(SWATCH);
  });

  it('renders NO dot on plain options (opt-in only)', () => {
    const { trigger } = setupAffordance();
    openMenu(trigger);
    const beta = screen.getByRole('option', { name: 'Beta' });
    expect(beta.querySelector('.tselect-swatch')).toBeNull();
  });

  it('typesets an option label in its data-font stack', () => {
    const { trigger } = setupAffordance();
    openMenu(trigger);
    const alpha = screen.getByRole('option', { name: 'Alpha' });
    const label = alpha.querySelector('.tselect-option-label') as HTMLElement;
    expect(label.getAttribute('style')).toContain('Poppins');
    expect(label.style.fontFamily).toContain('Poppins');
    const beta = screen.getByRole('option', { name: 'Beta' });
    expect(
      (beta.querySelector('.tselect-option-label') as HTMLElement).style
        .fontFamily,
    ).toBe('');
  });

  it('mirrors BOTH affordances on the closed trigger for the SELECTED option', () => {
    const { trigger } = setupAffordance();
    const value = trigger.querySelector('.tselect-value') as HTMLElement;
    const dot = value.querySelector('.tselect-swatch') as HTMLElement | null;
    expect(dot).not.toBeNull();
    expect(dot!.getAttribute('style')).toContain(SWATCH);
    expect(value.getAttribute('style')).toContain('Poppins');
    expect(value).toHaveTextContent('Alpha');
  });

  it('plain selects render NO affordances anywhere (regression guard for the other 79 usages)', () => {
    const { trigger } = setup();
    expect(trigger.querySelector('.tselect-swatch')).toBeNull();
    expect(
      (trigger.querySelector('.tselect-value') as HTMLElement).style
        .fontFamily,
    ).toBe('');
    openMenu(trigger);
    for (const opt of screen.getAllByRole('option')) {
      expect(opt.querySelector('.tselect-swatch')).toBeNull();
      expect(
        (opt.querySelector('.tselect-option-label') as HTMLElement).style
          .fontFamily,
      ).toBe('');
    }
  });

  it('affordance metadata never leaks into the accessible name or onChange', () => {
    const { onChange, trigger } = setupAffordance();
    openMenu(trigger);
    const alpha = screen.getByRole('option', { name: 'Alpha' });
    expect(alpha.textContent).toBe('Alpha');
    fireEvent.click(screen.getByRole('option', { name: 'Beta' }));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ target: expect.objectContaining({ value: 'b' }) }),
    );
  });
});
