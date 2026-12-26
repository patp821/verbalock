/**
 * Injected on demand by SteadyVoice popup to insert locked-language text
 * at the currently focused input, textarea, or contenteditable field.
 */
window.__steadyvoiceInsertText = (text) => {
  const value = String(text || '');
  if (!value) return { ok: false, reason: 'empty' };

  const active = document.activeElement;
  if (!active) return { ok: false, reason: 'no_focus' };

  // Standard input / textarea
  if (
    active.tagName === 'TEXTAREA' ||
    (active.tagName === 'INPUT' && /^(text|search|email|url|tel|password)?$/i.test(active.type))
  ) {
    const start = typeof active.selectionStart === 'number' ? active.selectionStart : active.value.length;
    const end = typeof active.selectionEnd === 'number' ? active.selectionEnd : active.value.length;
    const before = active.value.slice(0, start);
    const after = active.value.slice(end);
    const spacer = before && !/\s$/.test(before) ? ' ' : '';
    const nextValue = `${before}${spacer}${value}${after}`;
    active.value = nextValue;
    const cursor = (before + spacer + value).length;
    active.setSelectionRange?.(cursor, cursor);
    active.dispatchEvent(new Event('input', { bubbles: true }));
    active.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true, target: active.tagName.toLowerCase() };
  }

  // Rich text / contenteditable (Gmail, Slack, ChatGPT, Notion, etc.)
  if (active.isContentEditable) {
    active.focus();
    const ok = document.execCommand('insertText', false, value);
    if (ok) {
      active.dispatchEvent(new InputEvent('input', { bubbles: true, data: value }));
      return { ok: true, target: 'contenteditable' };
    }
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(document.createTextNode(value));
      range.collapse(false);
      return { ok: true, target: 'selection' };
    }
  }

  return { ok: false, reason: 'unsupported_target' };
};
