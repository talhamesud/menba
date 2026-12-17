import { APP_CONFIG } from '../config/appConfig';
import type { Folder } from '../types/models';
import {
  applyYouTubeIframeAttributes,
  isValidYouTubeVideoId,
  normalizeDividerStyle,
  parseYouTubeVideoUrl,
  sanitizeCssColorValue,
} from './editorFormatting';

export function createId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${randomPart}`;
}

export function formatTurkishDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(APP_CONFIG.locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatTurkishDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(APP_CONFIG.locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatRelativeTurkish(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHour = Math.floor(diffMs / 3600000);
  const diffDay = Math.floor(diffMs / 86400000);

  if (diffMin < 1) return 'Az önce';
  if (diffMin < 60) return `${diffMin} dk önce`;
  if (diffHour < 24) return `${diffHour} sa önce`;
  if (diffDay === 1) return 'Dün';
  if (diffDay < 7) return `${diffDay} gün önce`;

  return new Intl.DateTimeFormat(APP_CONFIG.locale, {
    day: 'numeric',
    month: 'short',
  }).format(date);
}

export function formatTodayHeading(): string {
  return new Intl.DateTimeFormat(APP_CONFIG.locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
}

export function toLocalDateKey(input: Date | string): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDateKey(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function formatCalendarMonthYear(year: number, monthIndex: number): string {
  const formatted = new Intl.DateTimeFormat(APP_CONFIG.locale, {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, monthIndex, 1));
  return formatted.charAt(0).toLocaleUpperCase(APP_CONFIG.locale) + formatted.slice(1);
}

export function formatLocalDateLong(dateKey: string): string {
  const date = parseLocalDateKey(dateKey);
  if (!date) return '';
  return new Intl.DateTimeFormat(APP_CONFIG.locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatReminderDateTime(dueDate: string, dueTime: string): string {
  if (!dueDate) return '';
  const combined = new Date(`${dueDate}T${dueTime || '09:00'}:00`);
  if (Number.isNaN(combined.getTime())) return `${dueDate} ${dueTime}`;
  const today = new Date();
  const isSameDay =
    combined.getFullYear() === today.getFullYear() &&
    combined.getMonth() === today.getMonth() &&
    combined.getDate() === today.getDate();

  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const isTomorrow =
    combined.getFullYear() === tomorrow.getFullYear() &&
    combined.getMonth() === tomorrow.getMonth() &&
    combined.getDate() === tomorrow.getDate();

  const timePart = dueTime || '09:00';
  if (isSameDay) return `Bugün, ${timePart}`;
  if (isTomorrow) return `Yarın, ${timePart}`;

  const datePart = new Intl.DateTimeFormat(APP_CONFIG.locale, {
    day: 'numeric',
    month: 'short',
  }).format(combined);
  return `${datePart}, ${timePart}`;
}

export function isReminderOverdue(dueDate: string, dueTime: string, isCompleted: boolean): boolean {
  if (isCompleted || !dueDate) return false;
  const target = new Date(`${dueDate}T${dueTime || '23:59'}:00`);
  return !Number.isNaN(target.getTime()) && target.getTime() < Date.now();
}

export function htmlToPlainText(html: string): string {
  if (!html) return '';
  if (typeof document !== 'undefined') {
    const template = document.createElement('template');
    template.innerHTML = html;
    return (template.content.textContent || '').replace(/\s+/g, ' ').trim();
  }
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function buildExcerpt(plainText: string, maxLength = 148): string {
  const clean = plainText.trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength).trimEnd()}…`;
}

const SUMMARY_BLOCK_TAGS = new Set([
  'P',
  'DIV',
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
  'PRE',
  'TR',
  'HR',
  'FIGCAPTION',
]);

const SUMMARY_IGNORED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'SVG']);

function stripHtmlSafelyToText(rawHtml: string): string {
  if (!rawHtml) return '';
  if (typeof document !== 'undefined') {
    const template = document.createElement('template');
    template.innerHTML = rawHtml;
    const parts: string[] = [];

    const collect = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.textContent) parts.push(node.textContent);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;

      const el = node as HTMLElement;
      if (SUMMARY_IGNORED_TAGS.has(el.tagName)) return;
      if (
        el.tagName === 'HR' ||
        el.classList?.contains('atlas-video-block') ||
        el.classList?.contains('atlas-divider-block')
      ) {
        return;
      }
      if (el.tagName === 'BR') {
        parts.push(' ');
        return;
      }

      const isBlock = SUMMARY_BLOCK_TAGS.has(el.tagName);
      if (isBlock) parts.push(' ');
      el.childNodes.forEach(collect);
      if (isBlock) parts.push(' ');
    };

    template.content.childNodes.forEach(collect);
    return parts
      .join('')
      .replace(/[\u00A0\u200B]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  return rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Derives a clean, HTML-free summary from note content for list/card display
 * without mutating stored notes or changing saved content structures.
 */
export function extractSafeNoteSummary(
  note: { contentHtml?: string; plainText?: string; excerpt?: string },
  maxLength = 140,
): string {
  const fromHtml = note.contentHtml ? stripHtmlSafelyToText(note.contentHtml) : '';
  if (fromHtml) {
    return buildExcerpt(fromHtml, maxLength);
  }
  const fallback = note.plainText || note.excerpt || '';
  const cleanFallback = fallback ? stripHtmlSafelyToText(fallback) : '';
  return cleanFallback ? buildExcerpt(cleanFallback, maxLength) : '';
}

/**
 * Ensures checklist items (including legacy saved notes) wrap their checkbox
 * in a non-editable container while preserving all text and checked states.
 */
export function normalizeChecklistDom(root: ParentNode): void {
  const lists = root.querySelectorAll('ul.atlas-checklist');
  lists.forEach((list) => {
    const items = Array.from(list.children).filter((child) => child.tagName === 'LI');
    items.forEach((li) => {
      const checkbox = li.querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (!checkbox) return;

      let wrapper = li.querySelector<HTMLElement>(':scope > span.atlas-check-box');
      if (!wrapper) {
        wrapper = document.createElement('span');
        wrapper.className = 'atlas-check-box';
        wrapper.setAttribute('contenteditable', 'false');
        li.insertBefore(wrapper, li.firstChild);
      } else {
        wrapper.setAttribute('contenteditable', 'false');
      }

      if (checkbox.parentElement !== wrapper) {
        wrapper.appendChild(checkbox);
      }

      let textSpan = li.querySelector<HTMLElement>(':scope > span.atlas-check-text');
      if (!textSpan) {
        textSpan = document.createElement('span');
        textSpan.className = 'atlas-check-text';
        li.appendChild(textSpan);
      }

      // Move any stray sibling nodes (outside wrapper & textSpan) into textSpan so no text is lost
      const strayNodes = Array.from(li.childNodes).filter(
        (node) => node !== wrapper && node !== textSpan,
      );
      strayNodes.forEach((node) => {
        if (node.nodeType === Node.TEXT_NODE && !(node.textContent || '').trim()) {
          node.remove();
        } else {
          textSpan!.appendChild(node);
        }
      });

      const isChecked = checkbox.checked || checkbox.hasAttribute('checked');
      li.setAttribute('data-checked', isChecked ? 'true' : 'false');
      if (isChecked) {
        checkbox.setAttribute('checked', 'checked');
      } else {
        checkbox.removeAttribute('checked');
      }
    });
  });
}

/**
 * Lightweight DOM sanitizer allowing only safe rich-text formatting elements
 * and safe http/https/mailto links.
 */
export function sanitizeRichHtml(dirtyHtml: string): string {
  if (typeof document === 'undefined' || !dirtyHtml) return dirtyHtml || '';

  const allowedTags = new Set([
    'P',
    'BR',
    'STRONG',
    'B',
    'EM',
    'I',
    'U',
    'S',
    'STRIKE',
    'DEL',
    'MARK',
    'H1',
    'H2',
    'H3',
    'UL',
    'OL',
    'LI',
    'A',
    'BLOCKQUOTE',
    'DIV',
    'SPAN',
    'INPUT',
    'FIGURE',
    'FIGCAPTION',
    'IMG',
    'IFRAME',
    'HR',
  ]);

  const allowedClasses = new Set([
    'atlas-checklist',
    'atlas-check-box',
    'atlas-check-text',
    'atlas-note-link',
    'atlas-image-block',
    'atlas-image-caption',
    'atlas-video-block',
    'atlas-video-frame',
    'atlas-divider-block',
    'atlas-divider-line',
  ]);

  const safeDataImageRe = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
  const safeImageIdRe = /^img_[a-zA-Z0-9_-]{4,80}$/;
  const validAligns = new Set(['left', 'center', 'right']);

  const template = document.createElement('template');
  template.innerHTML = dirtyHtml;

  const walk = (node: Node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        let el = child as HTMLElement;

        // Convert legacy <font color="..."> elements into safe <span> elements
        if (el.tagName === 'FONT') {
          const span = document.createElement('span');
          const safeFontColor = sanitizeCssColorValue(el.getAttribute('color') || el.style.color);
          const safeFontBg = sanitizeCssColorValue(el.style.backgroundColor);
          if (safeFontColor) span.style.color = safeFontColor;
          if (safeFontBg) span.style.backgroundColor = safeFontBg;
          while (el.firstChild) {
            span.appendChild(el.firstChild);
          }
          el.replaceWith(span);
          el = span;
        }

        if (!allowedTags.has(el.tagName) || el.tagName === 'IFRAME') {
          if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'IFRAME') {
            el.remove();
          } else {
            const text = document.createTextNode(el.textContent || '');
            el.replaceWith(text);
          }
          continue;
        }

        // Normalize standalone <hr> into a managed Atlas divider block
        if (el.tagName === 'HR') {
          const divider = document.createElement('div');
          divider.className = 'atlas-divider-block';
          divider.setAttribute('data-atlas-divider', 'true');
          divider.setAttribute('data-divider-style', 'thin');
          divider.setAttribute('contenteditable', 'false');
          const hr = document.createElement('hr');
          hr.className = 'atlas-divider-line';
          divider.appendChild(hr);
          el.replaceWith(divider);
          continue;
        }

        // Determine safe classes first so contenteditable allowlist can check them
        const rawClass = el.getAttribute('class') || '';
        const safeClassList = rawClass
          .split(/\s+/)
          .filter((c) => allowedClasses.has(c));

        // Handle managed horizontal divider blocks
        const isDividerBlock =
          el.tagName === 'DIV' &&
          (safeClassList.includes('atlas-divider-block') ||
            el.getAttribute('data-atlas-divider') === 'true');
        if (isDividerBlock) {
          const safeStyle = normalizeDividerStyle(el.getAttribute('data-divider-style'));
          for (const attr of Array.from(el.attributes)) {
            el.removeAttribute(attr.name);
          }
          el.setAttribute('class', 'atlas-divider-block');
          el.setAttribute('data-atlas-divider', 'true');
          el.setAttribute('data-divider-style', safeStyle);
          el.setAttribute('contenteditable', 'false');
          el.innerHTML = '';
          const hr = document.createElement('hr');
          hr.className = 'atlas-divider-line';
          el.appendChild(hr);
          continue;
        }

        // Handle managed YouTube video blocks (strict domain + 11-char ID allowlist)
        const isVideoFigure =
          el.tagName === 'FIGURE' &&
          (safeClassList.includes('atlas-video-block') ||
            el.getAttribute('data-atlas-video') === 'true');
        if (isVideoFigure) {
          const attrVideoId = (el.getAttribute('data-youtube-id') || '').trim();
          let resolvedVideoId = isValidYouTubeVideoId(attrVideoId) ? attrVideoId : '';
          if (!resolvedVideoId) {
            const iframeSrc = el.querySelector('iframe')?.getAttribute('src') || '';
            const parsed = iframeSrc ? parseYouTubeVideoUrl(iframeSrc) : null;
            if (parsed && parsed.ok) {
              resolvedVideoId = parsed.videoId;
            }
          }
          if (!resolvedVideoId) {
            el.remove();
            continue;
          }

          const rawVideoAlign = (el.getAttribute('data-align') || 'center').toLowerCase();
          const safeVideoAlign = validAligns.has(rawVideoAlign) ? rawVideoAlign : 'center';
          const rawVideoWidthAttr = el.getAttribute('data-width') || el.style.width || '100';
          const parsedVideoWidth = Number.parseInt(rawVideoWidthAttr.replace('%', ''), 10);
          const safeVideoWidth = Number.isFinite(parsedVideoWidth)
            ? Math.max(30, Math.min(100, parsedVideoWidth))
            : 100;

          for (const attr of Array.from(el.attributes)) {
            el.removeAttribute(attr.name);
          }
          el.setAttribute('class', 'atlas-video-block');
          el.setAttribute('data-atlas-video', 'true');
          el.setAttribute('data-youtube-id', resolvedVideoId);
          el.setAttribute('data-align', safeVideoAlign);
          el.setAttribute('data-width', String(safeVideoWidth));
          el.setAttribute('contenteditable', 'false');
          el.style.width = `${safeVideoWidth}%`;

          el.innerHTML = '';
          const frame = document.createElement('div');
          frame.className = 'atlas-video-frame';
          const iframe = document.createElement('iframe');
          applyYouTubeIframeAttributes(iframe, resolvedVideoId);
          frame.appendChild(iframe);
          el.appendChild(frame);
          continue;
        }

        if (el.tagName === 'FIGCAPTION') {
          const parentFigure = el.parentElement;
          const insideImageFigure =
            parentFigure?.tagName === 'FIGURE' &&
            parentFigure.classList.contains('atlas-image-block');
          const cleanCaption = (el.textContent || '')
            .replace(/[\r\n\u200B]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 400);

          if (!insideImageFigure) {
            if (cleanCaption) {
              el.replaceWith(document.createTextNode(cleanCaption));
            } else {
              el.remove();
            }
            continue;
          }

          if (!cleanCaption) {
            el.remove();
            continue;
          }

          for (const attr of Array.from(el.attributes)) {
            el.removeAttribute(attr.name);
          }
          el.setAttribute('class', 'atlas-image-caption');
          el.textContent = cleanCaption;
          continue;
        }

        const isCheckBoxWrapper =
          el.tagName === 'SPAN' && safeClassList.includes('atlas-check-box');
        const isImageFigure =
          el.tagName === 'FIGURE' && safeClassList.includes('atlas-image-block');

        if (el.tagName === 'FIGURE' && !isImageFigure) {
          const hasImgChild = Boolean(el.querySelector('img'));
          if (hasImgChild) {
            safeClassList.push('atlas-image-block');
          }
        }
        const isAtlasFigure = el.tagName === 'FIGURE' && safeClassList.includes('atlas-image-block');

        // Extract only safe color & background-color inline styles (never on INPUT, A, IMG, FIGURE, or checkbox box)
        const allowInlineStyle =
          el.tagName !== 'INPUT' &&
          el.tagName !== 'A' &&
          el.tagName !== 'IMG' &&
          el.tagName !== 'FIGURE' &&
          !isCheckBoxWrapper;
        const safeColor = allowInlineStyle ? sanitizeCssColorValue(el.style.color) : null;
        const safeBgColor = allowInlineStyle
          ? sanitizeCssColorValue(el.style.backgroundColor)
          : null;

        const rawNoteId =
          el.tagName === 'A' ? (el.getAttribute('data-note-id') || '').trim() : '';
        const rawHref = el.tagName === 'A' ? (el.getAttribute('href') || '').trim() : '';
        const hrefNoteMatch = /^#atlas-note:([a-zA-Z0-9_-]{1,120})$/.exec(rawHref);
        const internalNoteId =
          el.tagName === 'A' && /^[a-zA-Z0-9_-]{1,120}$/.test(rawNoteId)
            ? rawNoteId
            : hrefNoteMatch
              ? hrefNoteMatch[1]
              : '';
        const isInternalNoteLink = Boolean(internalNoteId);

        // Preserve sanitized figure image layout & optional stock attribution metadata
        const rawAlign = isAtlasFigure ? (el.getAttribute('data-align') || 'center').toLowerCase() : '';
        const safeAlign = validAligns.has(rawAlign) ? rawAlign : 'center';
        const rawWidthAttr = isAtlasFigure ? el.getAttribute('data-width') || el.style.width || '100' : '';
        const parsedWidth = Number.parseInt(rawWidthAttr.replace('%', ''), 10);
        const safeWidth = Number.isFinite(parsedWidth) ? Math.max(20, Math.min(100, parsedWidth)) : 100;
        const safeRadius = 'md';

        const rawSourceProvider = isAtlasFigure
          ? (el.getAttribute('data-source-provider') || '').trim().toLowerCase()
          : '';
        const safeSourceProvider =
          rawSourceProvider === 'pixabay' || rawSourceProvider === 'wikimedia'
            ? rawSourceProvider
            : '';
        const safePhotographerName =
          isAtlasFigure && safeSourceProvider
            ? (el.getAttribute('data-photographer-name') || '').trim().slice(0, 140)
            : '';
        const normalizeHttpsAttr = (rawVal: string | null): string => {
          if (!rawVal) return '';
          try {
            const parsed = new URL(rawVal.trim());
            return parsed.protocol === 'https:' ? parsed.toString() : '';
          } catch {
            return '';
          }
        };
        const safePhotographerUrl =
          isAtlasFigure && safeSourceProvider
            ? normalizeHttpsAttr(el.getAttribute('data-photographer-url'))
            : '';
        const safeSourceUrl =
          isAtlasFigure && safeSourceProvider
            ? normalizeHttpsAttr(el.getAttribute('data-source-url'))
            : '';
        const safeLicenseName =
          isAtlasFigure && safeSourceProvider
            ? (el.getAttribute('data-license-name') || '').trim().slice(0, 120)
            : '';
        const safeLicenseUrl =
          isAtlasFigure && safeSourceProvider
            ? normalizeHttpsAttr(el.getAttribute('data-license-url'))
            : '';
        const safeSourceFileName =
          isAtlasFigure && safeSourceProvider
            ? (el.getAttribute('data-source-filename') || '').trim().slice(0, 180)
            : '';
        const safeSourceDescription =
          isAtlasFigure && safeSourceProvider
            ? (el.getAttribute('data-source-description') || '').trim().slice(0, 260)
            : '';

        // Preserve sanitized img metadata
        const rawImageId = el.tagName === 'IMG' ? (el.getAttribute('data-atlas-image-id') || '').trim() : '';
        const safeImageId = safeImageIdRe.test(rawImageId) ? rawImageId : '';
        const rawImgSrc = el.tagName === 'IMG' ? (el.getAttribute('src') || '').trim() : '';
        const safeImgSrc = safeDataImageRe.test(rawImgSrc) ? rawImgSrc : '';
        const rawAlt = el.tagName === 'IMG' ? (el.getAttribute('alt') || '').trim().slice(0, 240) : '';
        const rawW = el.tagName === 'IMG' ? Number.parseInt(el.getAttribute('width') || '', 10) : NaN;
        const rawH = el.tagName === 'IMG' ? Number.parseInt(el.getAttribute('height') || '', 10) : NaN;

        // Clean attributes safely
        for (const attr of Array.from(el.attributes)) {
          const name = attr.name.toLowerCase();
          if (el.tagName === 'A') {
            if (isInternalNoteLink) {
              if (name !== 'href' && name !== 'class' && name !== 'data-note-id') {
                el.removeAttribute(attr.name);
              }
            } else if (name === 'href') {
              const val = attr.value.trim();
              if (!/^https?:\/\/|^mailto:/i.test(val)) {
                el.removeAttribute('href');
              }
            } else if (name !== 'target' && name !== 'rel') {
              el.removeAttribute(attr.name);
            }
          } else if (el.tagName === 'INPUT') {
            if (name === 'type') {
              el.setAttribute('type', 'checkbox');
            } else if (name !== 'checked') {
              el.removeAttribute(attr.name);
            }
          } else if (el.tagName === 'IMG' || el.tagName === 'FIGURE') {
            el.removeAttribute(attr.name);
          } else if (name === 'class') {
            if (safeClassList.length > 0) {
              el.setAttribute('class', safeClassList.join(' '));
            } else {
              el.removeAttribute('class');
            }
          } else if (name === 'data-checked') {
            el.setAttribute('data-checked', attr.value === 'true' ? 'true' : 'false');
          } else if (name === 'contenteditable' && isCheckBoxWrapper) {
            el.setAttribute('contenteditable', 'false');
          } else {
            el.removeAttribute(attr.name);
          }
        }

        if (isAtlasFigure) {
          el.setAttribute('class', 'atlas-image-block');
          el.setAttribute('data-atlas-image', 'true');
          el.setAttribute('data-align', safeAlign);
          el.setAttribute('data-width', String(safeWidth));
          el.setAttribute('data-radius', safeRadius);
          el.setAttribute('contenteditable', 'false');
          el.style.width = `${safeWidth}%`;
          if (safeSourceProvider) {
            el.setAttribute('data-source-provider', safeSourceProvider);
            if (safePhotographerName) {
              el.setAttribute('data-photographer-name', safePhotographerName);
            }
            if (safePhotographerUrl) {
              el.setAttribute('data-photographer-url', safePhotographerUrl);
            }
            if (safeSourceUrl) {
              el.setAttribute('data-source-url', safeSourceUrl);
            }
            if (safeLicenseName) {
              el.setAttribute('data-license-name', safeLicenseName);
            }
            if (safeLicenseUrl) {
              el.setAttribute('data-license-url', safeLicenseUrl);
            }
            if (safeSourceFileName) {
              el.setAttribute('data-source-filename', safeSourceFileName);
            }
            if (safeSourceDescription) {
              el.setAttribute('data-source-description', safeSourceDescription);
            }
          }
        } else if (el.tagName === 'IMG') {
          if (!safeImageId && !safeImgSrc) {
            el.remove();
            continue;
          }
          if (safeImageId) {
            el.setAttribute('data-atlas-image-id', safeImageId);
          }
          if (safeImgSrc) {
            el.setAttribute('src', safeImgSrc);
          }
          if (rawAlt) {
            el.setAttribute('alt', rawAlt);
          }
          if (Number.isFinite(rawW) && rawW > 0) {
            el.setAttribute('width', String(rawW));
          }
          if (Number.isFinite(rawH) && rawH > 0) {
            el.setAttribute('height', String(rawH));
          }
        }

        if (allowInlineStyle && (safeColor || safeBgColor)) {
          if (safeColor) el.style.color = safeColor;
          if (safeBgColor) el.style.backgroundColor = safeBgColor;
        }

        if (el.tagName === 'A') {
          if (isInternalNoteLink) {
            el.setAttribute('data-note-id', internalNoteId);
            el.setAttribute('href', `#atlas-note:${internalNoteId}`);
            el.setAttribute('class', 'atlas-note-link');
            el.removeAttribute('target');
            el.removeAttribute('rel');
          } else {
            el.setAttribute('target', '_blank');
            el.setAttribute('rel', 'noopener noreferrer');
          }
        }

        walk(el);
      }
    }
  };

  walk(template.content);
  normalizeChecklistDom(template.content);
  return template.innerHTML;
}

export interface OutlineHeading {
  index: number;
  level: 1 | 2 | 3;
  text: string;
}

export function extractOutlineHeadings(html: string): OutlineHeading[] {
  if (typeof document === 'undefined' || !html) return [];
  const template = document.createElement('template');
  template.innerHTML = html;
  const nodes = template.content.querySelectorAll('h1, h2, h3');
  const results: OutlineHeading[] = [];
  nodes.forEach((node, index) => {
    const text = (node.textContent || '').trim();
    if (text) {
      const level = Number(node.tagName.replace('H', '')) as 1 | 2 | 3;
      results.push({ index, level, text });
    }
  });
  return results;
}

export function getFolderPath(folderId: string | null, folders: Folder[]): Folder[] {
  if (!folderId) return [];
  const map = new Map(folders.map((f) => [f.id, f]));
  const trail: Folder[] = [];
  let current: Folder | undefined = map.get(folderId);
  let guard = 0;
  while (current && guard < 20) {
    trail.unshift(current);
    current = current.parentId ? map.get(current.parentId) : undefined;
    guard++;
  }
  return trail;
}

export function getDescendantFolderIds(folderId: string, folders: Folder[]): string[] {
  const result: string[] = [folderId];
  const queue: string[] = [folderId];
  while (queue.length > 0) {
    const currentId = queue.shift()!;
    for (const folder of folders) {
      if (folder.parentId === currentId && !result.includes(folder.id)) {
        result.push(folder.id);
        queue.push(folder.id);
      }
    }
  }
  return result;
}

export function countWords(plainText: string): number {
  const clean = plainText.trim();
  if (!clean) return 0;
  return clean.split(/\s+/).length;
}
