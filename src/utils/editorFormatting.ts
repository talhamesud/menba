export interface ColorSwatchOption {
  id: string;
  label: string;
  value: string;
  swatchPreview: string;
  group?: 'base' | 'pastel';
  needsBorder?: boolean;
}

export const TEXT_COLOR_PALETTE: ColorSwatchOption[] = [
  // Temel tonlar
  { id: 'black', label: 'Siyah', value: '#1A1D1B', swatchPreview: '#1A1D1B', group: 'base' },
  { id: 'dark-gray', label: 'Koyu Gri', value: '#545C56', swatchPreview: '#545C56', group: 'base' },
  { id: 'gray', label: 'Gri', value: '#8C948E', swatchPreview: '#8C948E', group: 'base' },
  { id: 'white', label: 'Beyaz', value: '#FFFFFF', swatchPreview: '#FFFFFF', group: 'base', needsBorder: true },
  { id: 'red', label: 'Kırmızı', value: '#C93B3B', swatchPreview: '#C93B3B', group: 'base' },
  { id: 'orange', label: 'Turuncu', value: '#D97706', swatchPreview: '#D97706', group: 'base' },
  { id: 'yellow', label: 'Sarı', value: '#CA8A04', swatchPreview: '#CA8A04', group: 'base' },
  { id: 'green', label: 'Yeşil', value: '#1D6F50', swatchPreview: '#1D6F50', group: 'base' },
  { id: 'blue', label: 'Mavi', value: '#2563EB', swatchPreview: '#2563EB', group: 'base' },
  { id: 'purple', label: 'Mor', value: '#7C3AED', swatchPreview: '#7C3AED', group: 'base' },
  // Pastel tonlar
  { id: 'pastel-gray', label: 'Açık Gri', value: '#CBD5E1', swatchPreview: '#CBD5E1', group: 'pastel' },
  { id: 'pastel-red', label: 'Pastel Kırmızı', value: '#FB7185', swatchPreview: '#FB7185', group: 'pastel' },
  { id: 'pastel-orange', label: 'Pastel Turuncu', value: '#FDBA74', swatchPreview: '#FDBA74', group: 'pastel' },
  { id: 'pastel-yellow', label: 'Pastel Sarı', value: '#FDE047', swatchPreview: '#FDE047', group: 'pastel' },
  { id: 'pastel-green', label: 'Pastel Yeşil', value: '#6EE7B7', swatchPreview: '#6EE7B7', group: 'pastel' },
  { id: 'pastel-blue', label: 'Pastel Mavi', value: '#93C5FD', swatchPreview: '#93C5FD', group: 'pastel' },
  { id: 'pastel-purple', label: 'Pastel Mor', value: '#C4B5FD', swatchPreview: '#C4B5FD', group: 'pastel' },
  { id: 'pastel-pink', label: 'Pastel Pembe', value: '#F9A8D4', swatchPreview: '#F9A8D4', group: 'pastel' },
];

export const HIGHLIGHT_COLOR_PALETTE: ColorSwatchOption[] = [
  { id: 'hl-yellow', label: 'Sarı Vurgu', value: 'rgba(250, 204, 21, 0.34)', swatchPreview: '#FEF08A' },
  { id: 'hl-orange', label: 'Turuncu Vurgu', value: 'rgba(251, 146, 60, 0.3)', swatchPreview: '#FED7AA' },
  { id: 'hl-pink', label: 'Pembe Vurgu', value: 'rgba(244, 114, 182, 0.28)', swatchPreview: '#FBCFE8' },
  { id: 'hl-red', label: 'Mercan Vurgu', value: 'rgba(248, 113, 113, 0.28)', swatchPreview: '#FECACA' },
  { id: 'hl-purple', label: 'Mor Vurgu', value: 'rgba(192, 132, 252, 0.28)', swatchPreview: '#E9D5FF' },
  { id: 'hl-blue', label: 'Mavi Vurgu', value: 'rgba(96, 165, 250, 0.28)', swatchPreview: '#BFDBFE' },
  { id: 'hl-green', label: 'Yeşil Vurgu', value: 'rgba(74, 222, 128, 0.28)', swatchPreview: '#BBF7D0' },
  { id: 'hl-gray', label: 'Gri Vurgu', value: 'rgba(148, 163, 184, 0.28)', swatchPreview: '#E2E8F0' },
];

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_COLOR_RE =
  /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/i;
const HSL_COLOR_RE =
  /^hsla?\(\s*(\d{1,3})\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/i;
const SAFE_NAMED_COLOR_RE = /^[a-z]{3,20}$/i;
const BLOCK_NAMED_VALUES = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer']);

export function sanitizeCssColorValue(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed || trimmed.length > 64) return null;
  if (/[;{}()\\]|url|expression|var\(|calc\(/i.test(trimmed)) {
    // Allow only rgb()/rgba()/hsl()/hsla() parens matched strictly below
    if (!RGB_COLOR_RE.test(trimmed) && !HSL_COLOR_RE.test(trimmed)) {
      return null;
    }
  }

  if (HEX_COLOR_RE.test(trimmed)) {
    return trimmed;
  }

  const rgbMatch = RGB_COLOR_RE.exec(trimmed);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    const a = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
    if (r <= 255 && g <= 255 && b <= 255 && a >= 0 && a <= 1) {
      return trimmed;
    }
    return null;
  }

  const hslMatch = HSL_COLOR_RE.exec(trimmed);
  if (hslMatch) {
    const h = Number(hslMatch[1]);
    const s = Number(hslMatch[2]);
    const l = Number(hslMatch[3]);
    const a = hslMatch[4] !== undefined ? Number(hslMatch[4]) : 1;
    if (h <= 360 && s <= 100 && l <= 100 && a >= 0 && a <= 1) {
      return trimmed;
    }
    return null;
  }

  if (SAFE_NAMED_COLOR_RE.test(trimmed) && !BLOCK_NAMED_VALUES.has(trimmed.toLowerCase())) {
    return trimmed.toLowerCase();
  }

  return null;
}

export function normalizeHexColorInput(raw: string): string | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const prefixed = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(prefixed)) {
    return prefixed.toUpperCase();
  }
  return null;
}

const BLOCK_OR_ROOT_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'UL',
  'OL',
  'BLOCKQUOTE',
  'DIV',
  'PRE',
]);

const SPLITTABLE_STYLE_TAGS = new Set(['SPAN', 'MARK', 'FONT']);
const PRUNABLE_INLINE_TAGS = new Set(['SPAN', 'MARK', 'FONT', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'STRIKE', 'DEL', 'A']);

function isStyleWrapperBoundary(el: HTMLElement, editor: HTMLElement): boolean {
  if (el === editor) return true;
  if (BLOCK_OR_ROOT_TAGS.has(el.tagName)) return true;
  if (el.classList.contains('atlas-check-text') || el.classList.contains('atlas-check-box')) {
    return true;
  }
  return false;
}

function hasInlineProp(el: HTMLElement, prop: 'color' | 'backgroundColor'): boolean {
  if (el.style[prop]) return true;
  if (prop === 'color' && el.tagName === 'FONT' && el.hasAttribute('color')) return true;
  return false;
}

function clearInlineProp(el: HTMLElement, prop: 'color' | 'backgroundColor'): void {
  el.style[prop] = '';
  if (prop === 'color' && el.tagName === 'FONT') {
    el.removeAttribute('color');
  }
  if (!el.getAttribute('style')?.trim()) {
    el.removeAttribute('style');
  }
}

function unwrapIfEmptyInlineWrapper(el: HTMLElement): void {
  if (!SPLITTABLE_STYLE_TAGS.has(el.tagName)) return;
  if (el.attributes.length > 0) return;
  const parent = el.parentNode;
  if (!parent) return;
  while (el.firstChild) {
    parent.insertBefore(el.firstChild, el);
  }
  el.remove();
}

function pruneEmptyInlineElements(root: DocumentFragment | HTMLElement): void {
  let changed = true;
  while (changed) {
    changed = false;
    const all = Array.from(root.querySelectorAll('*'));
    for (const node of all) {
      if (PRUNABLE_INLINE_TAGS.has(node.tagName) && node.childNodes.length === 0) {
        node.remove();
        changed = true;
      }
    }
  }
}

function fragmentHasMeaningfulContent(frag: DocumentFragment): boolean {
  if ((frag.textContent || '').length > 0) return true;
  return Boolean(frag.querySelector('br, input, img'));
}

function splitWrapperAroundSelected(
  wrapper: HTMLElement,
  selectedSet: Set<Node>,
  prop: 'color' | 'backgroundColor',
): void {
  const walker = document.createTreeWalker(wrapper, NodeFilter.SHOW_TEXT);
  let firstSelected: Text | null = null;
  let lastSelected: Text | null = null;
  let hasUnselected = false;

  let current = walker.nextNode() as Text | null;
  while (current) {
    if ((current.nodeValue || '').length > 0) {
      if (selectedSet.has(current)) {
        if (!firstSelected) firstSelected = current;
        lastSelected = current;
      } else {
        hasUnselected = true;
      }
    }
    current = walker.nextNode() as Text | null;
  }

  if (!firstSelected || !lastSelected) return;

  if (!hasUnselected) {
    clearInlineProp(wrapper, prop);
    unwrapIfEmptyInlineWrapper(wrapper);
    return;
  }

  const parent = wrapper.parentNode;
  if (!parent) return;

  // Extract prefix before firstSelected
  const beforeRange = document.createRange();
  beforeRange.setStart(wrapper, 0);
  beforeRange.setEndBefore(firstSelected);
  const beforeFrag = beforeRange.extractContents();
  pruneEmptyInlineElements(beforeFrag);

  // Extract suffix after lastSelected
  const afterRange = document.createRange();
  afterRange.setStartAfter(lastSelected);
  afterRange.setEnd(wrapper, wrapper.childNodes.length);
  const afterFrag = afterRange.extractContents();
  pruneEmptyInlineElements(afterFrag);

  if (fragmentHasMeaningfulContent(beforeFrag)) {
    const beforeClone = wrapper.cloneNode(false) as HTMLElement;
    beforeClone.appendChild(beforeFrag);
    parent.insertBefore(beforeClone, wrapper);
  }

  if (fragmentHasMeaningfulContent(afterFrag)) {
    const afterClone = wrapper.cloneNode(false) as HTMLElement;
    afterClone.appendChild(afterFrag);
    parent.insertBefore(afterClone, wrapper.nextSibling);
  }

  clearInlineProp(wrapper, prop);
  unwrapIfEmptyInlineWrapper(wrapper);
}

function mergeAdjacentCompatibleSpans(container: ParentNode): void {
  const spans = Array.from(container.querySelectorAll('span'));
  for (const span of spans) {
    if (!span.isConnected) continue;
    if (span.className || span.attributes.length > 1) continue;
    const styleText = span.getAttribute('style') || '';
    if (!styleText) continue;

    let next = span.nextSibling;
    while (
      next &&
      next.nodeType === Node.ELEMENT_NODE &&
      (next as HTMLElement).tagName === 'SPAN' &&
      !(next as HTMLElement).className &&
      (next as HTMLElement).attributes.length === 1 &&
      (next as HTMLElement).getAttribute('style') === styleText
    ) {
      const nextEl = next as HTMLElement;
      while (nextEl.firstChild) {
        span.appendChild(nextEl.firstChild);
      }
      next = nextEl.nextSibling;
      nextEl.remove();
    }
  }
}

export interface InlineStyleResult {
  changed: boolean;
  range: Range | null;
}

export function applyInlineStyleToRange(
  editor: HTMLElement,
  sourceRange: Range,
  prop: 'color' | 'backgroundColor',
  rawValue: string | null,
): InlineStyleResult {
  if (!editor.contains(sourceRange.commonAncestorContainer)) {
    return { changed: false, range: null };
  }

  const value = rawValue === null ? null : sanitizeCssColorValue(rawValue);
  if (rawValue !== null && !value) {
    return { changed: false, range: null };
  }

  // Collapsed caret handling
  if (sourceRange.collapsed) {
    if (value !== null) {
      const caretEl =
        sourceRange.startContainer instanceof HTMLElement
          ? sourceRange.startContainer
          : sourceRange.startContainer.parentElement;
      if (
        caretEl &&
        caretEl.tagName === 'SPAN' &&
        !caretEl.className &&
        caretEl.textContent === '\u200B' &&
        editor.contains(caretEl)
      ) {
        caretEl.style[prop] = value;
        const r = document.createRange();
        const t = caretEl.firstChild;
        if (t) {
          r.setStart(t, t.textContent?.length ?? 1);
          r.collapse(true);
        }
        return { changed: true, range: r };
      }

      const span = document.createElement('span');
      span.style[prop] = value;
      const zwsp = document.createTextNode('\u200B');
      span.appendChild(zwsp);

      const working = sourceRange.cloneRange();
      working.insertNode(span);
      const nextRange = document.createRange();
      nextRange.setStart(zwsp, 1);
      nextRange.collapse(true);
      return { changed: true, range: nextRange };
    }

    // Clearing at collapsed caret inside an empty placeholder span
    const caretEl =
      sourceRange.startContainer instanceof HTMLElement
        ? sourceRange.startContainer
        : sourceRange.startContainer.parentElement;
    if (
      caretEl &&
      caretEl.tagName === 'SPAN' &&
      !caretEl.className &&
      caretEl.textContent === '\u200B' &&
      editor.contains(caretEl) &&
      hasInlineProp(caretEl, prop)
    ) {
      clearInlineProp(caretEl, prop);
      const r = document.createRange();
      const t = caretEl.firstChild;
      if (t) {
        r.setStart(t, 1);
        r.collapse(true);
      }
      return { changed: true, range: r };
    }

    return { changed: false, range: sourceRange };
  }

  // 1. Collect all intersecting text nodes (excluding non-editable checkbox wrappers)
  const rawNodes: Text[] = [];
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode() as Text | null;
  while (node) {
    const parentEl = node.parentElement;
    if (
      parentEl &&
      !parentEl.closest('.atlas-check-box') &&
      (node.nodeValue || '').length > 0 &&
      sourceRange.intersectsNode(node)
    ) {
      rawNodes.push(node);
    }
    node = walker.nextNode() as Text | null;
  }

  const origStartContainer = sourceRange.startContainer;
  const origStartOffset = sourceRange.startOffset;
  const origEndContainer = sourceRange.endContainer;
  const origEndOffset = sourceRange.endOffset;

  const selectedTextNodes: Text[] = [];
  for (const textNode of rawNodes) {
    let startOff = textNode === origStartContainer ? origStartOffset : 0;
    let endOff = textNode === origEndContainer ? origEndOffset : textNode.length;
    if (startOff >= endOff) continue;

    let target: Text = textNode;
    if (endOff < target.length) {
      target.splitText(endOff);
    }
    if (startOff > 0) {
      target = target.splitText(startOff);
    }
    if (target.length > 0) {
      selectedTextNodes.push(target);
    }
  }

  if (selectedTextNodes.length === 0) {
    return { changed: false, range: sourceRange };
  }

  const selectedSet = new Set<Node>(selectedTextNodes);

  // 2. Collect all inline ancestors carrying `prop` from outermost to innermost
  const visitedWrappers = new Set<HTMLElement>();
  const wrappersToProcess: HTMLElement[] = [];

  for (const textNode of selectedTextNodes) {
    const chain: HTMLElement[] = [];
    let curr = textNode.parentElement;
    while (curr && !isStyleWrapperBoundary(curr, editor)) {
      if (hasInlineProp(curr, prop)) {
        chain.unshift(curr);
      }
      curr = curr.parentElement;
    }
    for (const el of chain) {
      if (!visitedWrappers.has(el)) {
        visitedWrappers.add(el);
        wrappersToProcess.push(el);
      }
    }
  }

  for (const wrapper of wrappersToProcess) {
    if (!wrapper.isConnected) continue;
    if (SPLITTABLE_STYLE_TAGS.has(wrapper.tagName)) {
      splitWrapperAroundSelected(wrapper, selectedSet, prop);
    } else if (wrapper.tagName !== 'A') {
      // Non-span semantic tag (e.g., pasted <strong style="color:...">): clear only if fully selected
      const wWalker = document.createTreeWalker(wrapper, NodeFilter.SHOW_TEXT);
      let hasUnselected = false;
      let t = wWalker.nextNode() as Text | null;
      while (t) {
        if ((t.nodeValue || '').length > 0 && !selectedSet.has(t)) {
          hasUnselected = true;
          break;
        }
        t = wWalker.nextNode() as Text | null;
      }
      if (!hasUnselected) {
        clearInlineProp(wrapper, prop);
      }
    }
  }

  // 3. Apply new style value if provided
  if (value !== null) {
    for (const textNode of selectedTextNodes) {
      const parent = textNode.parentElement;
      if (
        parent &&
        parent.tagName === 'SPAN' &&
        !parent.className &&
        parent.childNodes.length === 1
      ) {
        parent.style[prop] = value;
      } else {
        const span = document.createElement('span');
        span.style[prop] = value;
        textNode.parentNode?.insertBefore(span, textNode);
        span.appendChild(textNode);
      }
    }
  }

  mergeAdjacentCompatibleSpans(editor);

  // 4. Rebuild selection range spanning all selectedTextNodes
  const validNodes = selectedTextNodes.filter((n) => n.isConnected && n.length > 0);
  if (validNodes.length === 0) {
    return { changed: true, range: null };
  }
  const first = validNodes[0];
  const last = validNodes[validNodes.length - 1];
  const nextRange = document.createRange();
  nextRange.setStart(first, 0);
  nextRange.setEnd(last, last.length);

  return { changed: true, range: nextRange };
}

export function getSelectionInlineStyles(
  editor: HTMLElement,
  range: Range | null,
): { color: string | null; backgroundColor: string | null } {
  if (!range || !editor.contains(range.startContainer)) {
    return { color: null, backgroundColor: null };
  }

  let curr: HTMLElement | null =
    range.startContainer instanceof HTMLElement
      ? range.startContainer
      : range.startContainer.parentElement;
  let color: string | null = null;
  let backgroundColor: string | null = null;

  while (curr && curr !== editor) {
    if (!color && curr.style.color) {
      color = sanitizeCssColorValue(curr.style.color);
    }
    if (!backgroundColor && curr.style.backgroundColor) {
      backgroundColor = sanitizeCssColorValue(curr.style.backgroundColor);
    }
    if (isStyleWrapperBoundary(curr, editor)) break;
    curr = curr.parentElement;
  }

  return { color, backgroundColor };
}

export type MediaAlign = 'left' | 'center' | 'right';
export type DividerStyle = 'thin' | 'medium' | 'dashed';

export const ATLAS_MANAGED_BLOCK_SELECTOR =
  'figure.atlas-image-block, figure.atlas-video-block, div.atlas-divider-block';

export function isAtlasManagedBlock(el: Element | Node | null | undefined): boolean {
  return Boolean(el && el instanceof HTMLElement && el.matches(ATLAS_MANAGED_BLOCK_SELECTOR));
}

const EDITABLE_BLOCK_AFTER_MANAGED_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'UL',
  'OL',
  'BLOCKQUOTE',
]);

function createEmptyEditableParagraph(): HTMLParagraphElement {
  const p = document.createElement('p');
  p.appendChild(document.createElement('br'));
  return p;
}

function hasNonWhitespaceText(node: Node | null): boolean {
  return Boolean(node?.textContent && node.textContent.replace(/\u200B/g, '').trim().length > 0);
}

/**
 * Ensures every managed block (image, YouTube video, or divider) inside the editor:
 * 1) sits directly under the editor root (unwrapped from stray <p>/<div> wrappers),
 * 2) stays contenteditable="false", and
 * 3) has editable block neighbors before leading blocks, between consecutive blocks, and after trailing blocks.
 */
export function ensureImageSurroundingParagraphs(editor: HTMLElement): boolean {
  let changed = false;

  // Unwrap any managed block accidentally nested inside a paragraph or generic div
  const initialManaged = Array.from(
    editor.querySelectorAll<HTMLElement>(ATLAS_MANAGED_BLOCK_SELECTOR),
  );
  if (initialManaged.length === 0) return false;

  for (const block of initialManaged) {
    if (block.getAttribute('contenteditable') !== 'false') {
      block.setAttribute('contenteditable', 'false');
      changed = true;
    }

    let parent = block.parentElement;
    while (parent && parent !== editor) {
      if (parent.parentElement === editor && (parent.tagName === 'P' || parent.tagName === 'DIV')) {
        const wrapper = parent;
        const onlyManagedInside =
          wrapper.childNodes.length === 1 && wrapper.firstElementChild === block;
        if (onlyManagedInside) {
          wrapper.replaceWith(block);
        } else {
          wrapper.insertAdjacentElement('afterend', block);
        }
        changed = true;
        break;
      }
      parent = parent.parentElement;
    }
  }

  // Wrap any stray root-level text nodes adjacent to managed blocks into <p> elements
  const rootChildren = Array.from(editor.childNodes);
  for (const child of rootChildren) {
    if (child.nodeType === Node.TEXT_NODE) {
      if (hasNonWhitespaceText(child)) {
        const p = document.createElement('p');
        child.parentNode?.insertBefore(p, child);
        p.appendChild(child);
        changed = true;
      } else {
        child.remove();
        changed = true;
      }
    }
  }

  // Ensure every managed block is followed by an editable block (never null or another managed block)
  const refreshedBlocks = Array.from(
    editor.querySelectorAll<HTMLElement>(ATLAS_MANAGED_BLOCK_SELECTOR),
  );
  for (const block of refreshedBlocks) {
    const nextEl = block.nextElementSibling as HTMLElement | null;
    if (
      !nextEl ||
      isAtlasManagedBlock(nextEl) ||
      !EDITABLE_BLOCK_AFTER_MANAGED_TAGS.has(nextEl.tagName)
    ) {
      block.insertAdjacentElement('afterend', createEmptyEditableParagraph());
      changed = true;
    } else if (nextEl.tagName === 'P' && nextEl.childNodes.length === 0) {
      nextEl.appendChild(document.createElement('br'));
      changed = true;
    }
  }

  return changed;
}

export function isEmptyParagraphElement(el: Element | null | undefined): boolean {
  if (!el || el.tagName !== 'P') return false;
  if (el.querySelector('img, figure, iframe, hr, input, .atlas-divider-block, .atlas-video-block')) {
    return false;
  }
  return (el.textContent || '').replace(/\u00A0|\u200B/g, '').trim() === '';
}

export function moveFigureBlockToPosition(
  editor: HTMLElement,
  figure: HTMLElement,
  insertBeforeEl: Element | null,
): boolean {
  if (!editor.contains(figure) || figure.parentElement !== editor) return false;
  if (insertBeforeEl === figure) return false;
  if (insertBeforeEl && !editor.contains(insertBeforeEl)) return false;

  const prevBeforeMove = figure.previousElementSibling;
  const nextBeforeMove = figure.nextElementSibling;
  const hadLeadingEmptyParagraphBefore =
    prevBeforeMove === editor.firstElementChild && isEmptyParagraphElement(prevBeforeMove);

  // Check if dropping right back into the same position
  if (insertBeforeEl === nextBeforeMove) return false;
  if (
    insertBeforeEl === null &&
    (!nextBeforeMove ||
      (nextBeforeMove === editor.lastElementChild && isEmptyParagraphElement(nextBeforeMove)))
  ) {
    return false;
  }

  if (insertBeforeEl) {
    editor.insertBefore(figure, insertBeforeEl);
  } else {
    editor.appendChild(figure);
  }

  // If a block was moved directly above an empty leading paragraph, remove that redundant empty paragraph
  if (
    hadLeadingEmptyParagraphBefore &&
    prevBeforeMove &&
    prevBeforeMove.parentElement === editor &&
    insertBeforeEl === prevBeforeMove &&
    figure.nextElementSibling === prevBeforeMove &&
    prevBeforeMove.nextElementSibling &&
    !isAtlasManagedBlock(prevBeforeMove.nextElementSibling)
  ) {
    prevBeforeMove.remove();
  }

  // Clean up redundant auto-inserted empty paragraphs left behind at the old spot
  if (
    prevBeforeMove &&
    prevBeforeMove.parentElement === editor &&
    prevBeforeMove === editor.firstElementChild &&
    isEmptyParagraphElement(prevBeforeMove) &&
    prevBeforeMove.nextElementSibling !== figure
  ) {
    prevBeforeMove.remove();
  }

  if (
    nextBeforeMove &&
    nextBeforeMove.parentElement === editor &&
    isEmptyParagraphElement(nextBeforeMove) &&
    (nextBeforeMove === editor.lastElementChild || nextBeforeMove === editor.firstElementChild) &&
    nextBeforeMove.previousElementSibling !== figure
  ) {
    nextBeforeMove.remove();
  }

  ensureImageSurroundingParagraphs(editor);
  return true;
}

export const moveEditorBlockToPosition = moveFigureBlockToPosition;

const YOUTUBE_ALLOWED_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
]);

const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function isValidYouTubeVideoId(id: string | null | undefined): id is string {
  return typeof id === 'string' && YOUTUBE_VIDEO_ID_RE.test(id.trim());
}

export function buildYouTubeEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`;
}

export function buildYouTubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export function parseYouTubeVideoUrl(
  rawInput: string,
): { ok: true; videoId: string; embedUrl: string; watchUrl: string } | { ok: false; error: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'Lütfen bir YouTube video bağlantısı girin.' };
  }
  if (/[<>"'`\s]/.test(trimmed)) {
    return {
      ok: false,
      error: 'Yalnızca geçerli bir YouTube bağlantısı yapıştırın (HTML veya iframe kodu kabul edilmez).',
    };
  }
  if (/^(javascript|data|vbscript|file|blob|about):/i.test(trimmed)) {
    return { ok: false, error: 'Bu bağlantı türü güvenlik nedeniyle desteklenmiyor.' };
  }
  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return { ok: false, error: 'Yalnızca https:// veya http:// YouTube bağlantıları desteklenir.' };
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'Geçerli bir YouTube bağlantısı girin.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Yalnızca geçerli YouTube web bağlantıları kabul edilir.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_ALLOWED_HOSTS.has(host)) {
    return {
      ok: false,
      error: 'Yalnızca youtube.com ve youtu.be alan adlarından video eklenebilir.',
    };
  }

  let videoId: string | null = null;
  const pathSegments = parsed.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    videoId = pathSegments[0] || null;
  } else if (parsed.pathname === '/watch' || parsed.pathname === '/watch/') {
    videoId = parsed.searchParams.get('v');
  } else if (
    pathSegments.length >= 2 &&
    (pathSegments[0] === 'shorts' || pathSegments[0] === 'embed' || pathSegments[0] === 'live')
  ) {
    videoId = pathSegments[1] || null;
  }

  const cleanId = videoId ? videoId.trim() : '';
  if (!isValidYouTubeVideoId(cleanId)) {
    return {
      ok: false,
      error:
        'Geçerli bir YouTube video kimliği bulunamadı. watch?v=, youtu.be/, shorts/ veya embed/ bağlantısı kullanın.',
    };
  }

  return {
    ok: true,
    videoId: cleanId,
    embedUrl: buildYouTubeEmbedUrl(cleanId),
    watchUrl: buildYouTubeWatchUrl(cleanId),
  };
}

export function applyYouTubeIframeAttributes(iframe: HTMLIFrameElement, videoId: string): void {
  iframe.setAttribute('src', buildYouTubeEmbedUrl(videoId));
  iframe.setAttribute('title', 'YouTube video oynatıcı');
  iframe.setAttribute('loading', 'lazy');
  iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  iframe.setAttribute(
    'allow',
    'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
  );
  iframe.setAttribute('allowfullscreen', '');
  iframe.setAttribute(
    'sandbox',
    'allow-scripts allow-same-origin allow-presentation allow-popups',
  );
}

export function createYouTubeVideoFigureElement(
  videoId: string,
  align: MediaAlign = 'center',
  width = 100,
): HTMLElement {
  const safeWidth = Math.max(30, Math.min(100, Math.round(width)));
  const figure = document.createElement('figure');
  figure.className = 'atlas-video-block';
  figure.setAttribute('data-atlas-video', 'true');
  figure.setAttribute('data-youtube-id', videoId);
  figure.setAttribute('data-align', align);
  figure.setAttribute('data-width', String(safeWidth));
  figure.setAttribute('contenteditable', 'false');
  figure.style.width = `${safeWidth}%`;

  const frame = document.createElement('div');
  frame.className = 'atlas-video-frame';

  const iframe = document.createElement('iframe');
  applyYouTubeIframeAttributes(iframe, videoId);
  frame.appendChild(iframe);
  figure.appendChild(frame);
  return figure;
}

export function readYouTubeVideoFigureAttrs(figure: HTMLElement): {
  videoId: string;
  align: MediaAlign;
  width: number;
} {
  const videoId = (figure.getAttribute('data-youtube-id') || '').trim();
  const rawAlign = (figure.getAttribute('data-align') || 'center').toLowerCase();
  const align: MediaAlign =
    rawAlign === 'left' || rawAlign === 'right' || rawAlign === 'center' ? rawAlign : 'center';
  const rawWidth = Number.parseInt(
    (figure.getAttribute('data-width') || figure.style.width || '100').replace('%', ''),
    10,
  );
  const width = Number.isFinite(rawWidth) ? Math.max(30, Math.min(100, rawWidth)) : 100;
  return { videoId, align, width };
}

export function normalizeDividerStyle(raw: string | null | undefined): DividerStyle {
  const v = (raw || '').trim().toLowerCase();
  if (v === 'medium' || v === 'dashed') return v;
  return 'thin';
}

export function createDividerBlockElement(style: DividerStyle = 'thin'): HTMLElement {
  const safeStyle = normalizeDividerStyle(style);
  const wrapper = document.createElement('div');
  wrapper.className = 'atlas-divider-block';
  wrapper.setAttribute('data-atlas-divider', 'true');
  wrapper.setAttribute('data-divider-style', safeStyle);
  wrapper.setAttribute('contenteditable', 'false');

  const hr = document.createElement('hr');
  hr.className = 'atlas-divider-line';
  wrapper.appendChild(hr);
  return wrapper;
}

export function readDividerStyle(el: HTMLElement): DividerStyle {
  return normalizeDividerStyle(el.getAttribute('data-divider-style'));
}

export interface FigureSourceMetadata {
  provider: 'pixabay' | 'wikimedia';
  photographerName: string;
  photographerUrl?: string;
  sourceUrl?: string;
  licenseName?: string;
  licenseUrl?: string;
  fileName?: string;
  description?: string;
}

export function readFigureSourceMetadata(figure: HTMLElement): FigureSourceMetadata | undefined {
  const rawProvider = (figure.getAttribute('data-source-provider') || '').trim().toLowerCase();
  if (rawProvider !== 'pixabay' && rawProvider !== 'wikimedia') return undefined;
  const photographerName = (figure.getAttribute('data-photographer-name') || '').trim();
  if (!photographerName) return undefined;

  const sanitizeHttps = (raw: string | null): string | undefined => {
    if (!raw) return undefined;
    try {
      const parsed = new URL(raw.trim());
      return parsed.protocol === 'https:' ? parsed.toString() : undefined;
    } catch {
      return undefined;
    }
  };

  const cleanAttr = (name: string, maxLen: number): string | undefined => {
    const val = (figure.getAttribute(name) || '').trim().slice(0, maxLen);
    return val || undefined;
  };

  const photographerUrl = sanitizeHttps(figure.getAttribute('data-photographer-url'));
  const sourceUrl = sanitizeHttps(figure.getAttribute('data-source-url'));
  const licenseName = cleanAttr('data-license-name', 120);
  const licenseUrl = sanitizeHttps(figure.getAttribute('data-license-url'));
  const fileName = cleanAttr('data-source-filename', 180);
  const description = cleanAttr('data-source-description', 260);

  return {
    provider: rawProvider,
    photographerName,
    ...(photographerUrl ? { photographerUrl } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
    ...(licenseName ? { licenseName } : {}),
    ...(licenseUrl ? { licenseUrl } : {}),
    ...(fileName ? { fileName } : {}),
    ...(description ? { description } : {}),
  };
}

export function applyFigureSourceMetadata(
  figure: HTMLElement,
  metadata?: FigureSourceMetadata,
): void {
  figure.removeAttribute('data-source-provider');
  figure.removeAttribute('data-photographer-name');
  figure.removeAttribute('data-photographer-url');
  figure.removeAttribute('data-source-url');
  figure.removeAttribute('data-license-name');
  figure.removeAttribute('data-license-url');
  figure.removeAttribute('data-source-filename');
  figure.removeAttribute('data-source-description');

  if (!metadata) return;
  figure.setAttribute('data-source-provider', metadata.provider);
  figure.setAttribute('data-photographer-name', metadata.photographerName.slice(0, 140));
  if (metadata.photographerUrl) {
    figure.setAttribute('data-photographer-url', metadata.photographerUrl);
  }
  if (metadata.sourceUrl) {
    figure.setAttribute('data-source-url', metadata.sourceUrl);
  }
  if (metadata.licenseName) {
    figure.setAttribute('data-license-name', metadata.licenseName.slice(0, 120));
  }
  if (metadata.licenseUrl) {
    figure.setAttribute('data-license-url', metadata.licenseUrl);
  }
  if (metadata.fileName) {
    figure.setAttribute('data-source-filename', metadata.fileName.slice(0, 180));
  }
  if (metadata.description) {
    figure.setAttribute('data-source-description', metadata.description.slice(0, 260));
  }
}


