import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bell,
  BellPlus,
  Bold,
  Captions,
  Check,
  CheckSquare,
  Clock,
  Crop,
  Eraser,
  ExternalLink,
  FileText,
  Folder as FolderIcon,
  Heading1,
  Heading2,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  MoveVertical,
  Pencil,
  Pilcrow,
  Play,
  Plus,
  Quote,
  Redo2,
  RefreshCw,
  RemoveFormatting,
  Search,
  SeparatorHorizontal,
  SlidersHorizontal,
  Star,
  Strikethrough,
  Tag,
  Trash2,
  Undo2,
  Unlink,
  Video,
  X,
} from 'lucide-react';
import { getFolderIconClass } from '../config/folderColors';
import {
  type StoredImageLibraryEntry,
  collectWorkspaceImageIds,
  getImageObjectUrl,
  getImageRecord,
  hydrateImagesInElement,
  saveImageToStore,
  subscribeImageStoreUpdates,
} from '../services/imageStore';
import { downloadStockImageAsFile } from '../services/stockImageService';
import type {
  CoverAspectRatio,
  CoverImageSource,
  Folder,
  ImageAttribution,
  Note,
  Reminder,
  StockImageItem,
} from '../types/models';
import {
  getCoverEditorContainerClass,
  getCoverImageStyle,
  normalizeCoverAspectRatio,
} from '../utils/coverUtils';
import {
  ATLAS_MANAGED_BLOCK_SELECTOR,
  type DividerStyle,
  HIGHLIGHT_COLOR_PALETTE,
  type MediaAlign,
  TEXT_COLOR_PALETTE,
  applyFigureSourceMetadata,
  applyInlineStyleToRange,
  applyYouTubeIframeAttributes,
  buildYouTubeWatchUrl,
  createDividerBlockElement,
  createYouTubeVideoFigureElement,
  ensureImageSurroundingParagraphs,
  getSelectionInlineStyles,
  isAtlasManagedBlock,
  isEmptyParagraphElement,
  moveEditorBlockToPosition,
  normalizeDividerStyle,
  normalizeHexColorInput,
  parseYouTubeVideoUrl,
  readDividerStyle,
  readFigureSourceMetadata,
  readYouTubeVideoFigureAttrs,
} from '../utils/editorFormatting';
import {
  createId,
  extractOutlineHeadings,
  formatReminderDateTime,
  formatTurkishDateTime,
  getFolderPath,
  isReminderOverdue,
  normalizeChecklistDom,
  sanitizeRichHtml,
} from '../utils/formatters';
import {
  type CroppedImageResult,
  optimizeImageFile,
  validateImageFile,
} from '../utils/imageUtils';
import { ConfirmDialog } from './ConfirmDialog';
import { CoverEditorModal, type CoverCropPositionValue } from './CoverEditorModal';
import { EditorSearchHighlightOverlay } from './EditorSearchHighlightOverlay';
import { ImageCropModal } from './ImageCropModal';
import { ImageSourceModal } from './ImageSourceModal';

interface PageEditorViewProps {
  note: Note;
  allNotes: Note[];
  folders: Folder[];
  allTags: string[];
  noteReminders: Reminder[];
  inspectorOpen: boolean;
  onUpdateNote: (
    noteId: string,
    patch: {
      title?: string;
      contentHtml?: string;
      folderId?: string | null;
      tags?: string[];
      isFavorite?: boolean;
      coverImageId?: string | null;
      coverAspectRatio?: CoverAspectRatio;
      coverPositionX?: number;
      coverPositionY?: number;
      coverScale?: number;
      coverSource?: CoverImageSource;
      coverAttribution?: ImageAttribution | null;
    },
  ) => void;
  onOpenNote: (noteId: string) => void;
  onDeleteNote: (note: Note) => void;
  onSelectFolder: (folderId: string) => void;
  onAddReminderForNote: (noteId: string) => void;
  onEditReminder: (reminder: Reminder) => void;
  onDeleteReminder: (reminder: Reminder) => void;
  onToggleReminderComplete: (reminderId: string) => void;
  onNotify?: (message: string) => void;
  onMobileEditingChange?: (editing: boolean) => void;
  onMobileKeyboardChange?: (keyboardOpen: boolean) => void;
  exitMobileEditingSignal?: number;
  searchHighlight?: { query: string; seq: number } | null;
  onDismissSearchHighlight?: () => void;
}

interface SerializedSelection {
  startPath: number[];
  startOffset: number;
  endPath: number[];
  endOffset: number;
}

interface EditorHistoryEntry {
  html: string;
  selection: SerializedSelection | null;
}

interface LinkPreviewState {
  anchor: HTMLAnchorElement;
  kind: 'internal' | 'external';
  noteId?: string;
  href: string;
  label: string;
  targetTitle?: string;
  folderPath?: string;
  broken?: boolean;
  top: number;
  left: number;
  width: number;
}

type ColorPickerMode = 'text' | 'highlight';

interface ColorPickerState {
  mode: ColorPickerMode;
  left: number;
  top?: number;
  bottom?: number;
  width: number;
}

interface InlineFormattingPopupState {
  left: number;
  top: number;
  bold: boolean;
  italic: boolean;
  strikethrough: boolean;
  hasTextColor: boolean;
  hasHighlightColor: boolean;
}

type ImageAlign = MediaAlign;
type ManagedBlockType = 'image' | 'video' | 'divider';

interface SelectedBlockState {
  type: ManagedBlockType;
  el: HTMLElement;
}

interface SelectedImageAttrs {
  align: ImageAlign;
  width: number;
}

interface SelectedVideoAttrs {
  videoId: string;
  align: MediaAlign;
  width: number;
}

interface MediaOverlayRect {
  top: number;
  left: number;
  width: number;
  height: number;
  radiusPx: number;
  visible: boolean;
}

interface DividerPickerPosition {
  left: number;
  top?: number;
  bottom?: number;
  width: number;
}

interface DraggingBlockState {
  blockType: ManagedBlockType;
  blockEl: HTMLElement;
  previewSrc: string;
  label: string;
  ghostX: number;
  ghostY: number;
  indicatorTop: number;
  indicatorLeft: number;
  indicatorWidth: number;
  canDrop: boolean;
}

const TextColorIcon: React.FC<{ indicatorColor?: string | null; className?: string }> = ({
  indicatorColor,
  className = 'h-4 w-4',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M6.5 16 12 4l5.5 12" />
    <path d="M8.5 11.5h7" />
    <rect
      x="4"
      y="19"
      width="16"
      height="2.5"
      rx="1.25"
      fill={indicatorColor || 'currentColor'}
      stroke="none"
    />
  </svg>
);

const MAX_EDITOR_HISTORY = 120;
const DANGEROUS_URL_PROTOCOL_RE = /^(javascript|data|vbscript|file|blob|about):/i;

function normalizeExternalUrl(
  raw: string,
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed || /^https?:\/\/?$/i.test(trimmed)) {
    return { ok: false, error: 'Lütfen geçerli bir bağlantı adresi girin.' };
  }
  if (DANGEROUS_URL_PROTOCOL_RE.test(trimmed)) {
    return { ok: false, error: 'Bu bağlantı protokolü güvenlik nedeniyle kullanılamaz.' };
  }
  if (/^mailto:/i.test(trimmed)) {
    const addr = trimmed.slice('mailto:'.length).trim();
    if (!addr || !addr.includes('@') || /\s/.test(addr)) {
      return { ok: false, error: 'Geçerli bir e-posta adresi girin (ör. ornek@alan.com).' };
    }
    return { ok: true, url: `mailto:${addr}` };
  }
  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return { ok: false, error: 'Yalnızca http, https veya mailto bağlantıları desteklenir.' };
  }
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (/\s/.test(candidate)) {
    return { ok: false, error: 'Bağlantı adresi boşluk içeremez.' };
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Yalnızca http veya https bağlantıları desteklenir.' };
    }
    const host = parsed.hostname;
    if (!host || (!host.includes('.') && host.toLowerCase() !== 'localhost')) {
      return { ok: false, error: 'Geçerli bir alan adı girin (ör. https://ornek.com).' };
    }
    return { ok: true, url: parsed.href };
  } catch {
    return { ok: false, error: 'Geçerli bir URL girin (ör. https://ornek.com).' };
  }
}

function getNodePath(root: Node, target: Node): number[] | null {
  const path: number[] = [];
  let current: Node | null = target;
  while (current && current !== root) {
    const parent: Node | null = current.parentNode;
    if (!parent) return null;
    const index = Array.prototype.indexOf.call(parent.childNodes, current);
    if (index === -1) return null;
    path.unshift(index);
    current = parent;
  }
  return current === root ? path : null;
}

function resolveNodePath(root: Node, path: number[]): Node | null {
  let current: Node | null = root;
  for (const idx of path) {
    if (!current || idx < 0 || idx >= current.childNodes.length) {
      return null;
    }
    current = current.childNodes[idx];
  }
  return current;
}

function captureEditorSelection(editor: HTMLElement): SerializedSelection | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) {
    return null;
  }
  const startPath = getNodePath(editor, range.startContainer);
  const endPath = getNodePath(editor, range.endContainer);
  if (!startPath || !endPath) return null;
  return {
    startPath,
    startOffset: range.startOffset,
    endPath,
    endOffset: range.endOffset,
  };
}

function restoreEditorSelection(editor: HTMLElement, saved: SerializedSelection | null): void {
  const selection = window.getSelection();
  if (!selection) return;

  if (saved) {
    const startNode = resolveNodePath(editor, saved.startPath);
    const endNode = resolveNodePath(editor, saved.endPath);
    if (startNode && endNode) {
      const maxStart =
        startNode.nodeType === Node.TEXT_NODE
          ? (startNode.textContent?.length ?? 0)
          : startNode.childNodes.length;
      const maxEnd =
        endNode.nodeType === Node.TEXT_NODE
          ? (endNode.textContent?.length ?? 0)
          : endNode.childNodes.length;
      try {
        const range = document.createRange();
        range.setStart(startNode, Math.max(0, Math.min(saved.startOffset, maxStart)));
        range.setEnd(endNode, Math.max(0, Math.min(saved.endOffset, maxEnd)));
        selection.removeAllRanges();
        selection.addRange(range);
        return;
      } catch {
        // Fall back to end of editor
      }
    }
  }

  placeCaretAtEnd(editor, selection);
}

function getCleanNodeText(node: Node | null): string {
  return (node?.textContent || '').replace(/\u00A0|\u200B/g, '').trim();
}

function isCaretAtStartOfElement(range: Range, el: HTMLElement): boolean {
  if (!range.collapsed) return false;
  try {
    const beforeRange = document.createRange();
    beforeRange.selectNodeContents(el);
    beforeRange.setEnd(range.startContainer, range.startOffset);
    return beforeRange.toString().replace(/\u200B/g, '').length === 0;
  } catch {
    return false;
  }
}

function isCaretAtEndOfElement(range: Range, el: HTMLElement): boolean {
  if (!range.collapsed) return false;
  try {
    const afterRange = document.createRange();
    afterRange.selectNodeContents(el);
    afterRange.setStart(range.endContainer, range.endOffset);
    return afterRange.toString().replace(/\u200B/g, '').length === 0;
  } catch {
    return false;
  }
}

function placeCaretAtStart(el: HTMLElement, selection: Selection | null): void {
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

function placeCaretAtEnd(el: HTMLElement, selection: Selection | null): void {
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

function createChecklistItemElement(initialText = ''): HTMLLIElement {
  const li = document.createElement('li');
  li.setAttribute('data-checked', 'false');

  const boxWrapper = document.createElement('span');
  boxWrapper.className = 'atlas-check-box';
  boxWrapper.setAttribute('contenteditable', 'false');

  const cb = document.createElement('input');
  cb.type = 'checkbox';
  boxWrapper.appendChild(cb);

  const textSpan = document.createElement('span');
  textSpan.className = 'atlas-check-text';
  if (initialText) {
    textSpan.textContent = initialText;
  } else {
    textSpan.appendChild(document.createElement('br'));
  }

  li.appendChild(boxWrapper);
  li.appendChild(textSpan);
  return li;
}

function readImageFigureAttrs(figure: HTMLElement): SelectedImageAttrs {
  const rawAlign = (figure.getAttribute('data-align') || 'center').toLowerCase();
  const align: ImageAlign =
    rawAlign === 'left' || rawAlign === 'right' || rawAlign === 'center' ? rawAlign : 'center';
  const rawWidth = Number.parseInt(
    (figure.getAttribute('data-width') || figure.style.width || '100').replace('%', ''),
    10,
  );
  const width = Number.isFinite(rawWidth) ? Math.max(20, Math.min(100, rawWidth)) : 100;
  return { align, width };
}

function normalizeImageCaptionText(raw: string): string {
  return raw
    .replace(/[\r\n\u200B]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
}

function readImageFigureCaption(figure: HTMLElement): string {
  const captionEl = figure.querySelector('figcaption.atlas-image-caption');
  return captionEl ? normalizeImageCaptionText(captionEl.textContent || '') : '';
}

function writeImageFigureCaption(figure: HTMLElement, rawCaption: string): boolean {
  const clean = normalizeImageCaptionText(rawCaption);
  const existing = figure.querySelector('figcaption.atlas-image-caption');
  const prevText = existing ? normalizeImageCaptionText(existing.textContent || '') : '';

  if (!clean) {
    if (!existing) return false;
    existing.remove();
    return true;
  }

  if (existing && prevText === clean) {
    return false;
  }

  const target = existing || document.createElement('figcaption');
  target.className = 'atlas-image-caption';
  target.textContent = clean;
  if (!existing) {
    const img = figure.querySelector('img');
    if (img) {
      img.insertAdjacentElement('afterend', target);
    } else {
      figure.appendChild(target);
    }
  }
  return true;
}

function insertFigureBlockAtRange(
  editor: HTMLElement,
  sourceRange: Range | null,
  figure: HTMLElement,
): HTMLElement {
  const ensureParagraphAfter = (target: HTMLElement): HTMLElement => {
    const next = target.nextElementSibling as HTMLElement | null;
    if (
      next &&
      !isAtlasManagedBlock(next) &&
      /^(P|H1|H2|H3|UL|OL|BLOCKQUOTE)$/i.test(next.tagName)
    ) {
      return next;
    }
    const p = document.createElement('p');
    p.appendChild(document.createElement('br'));
    target.insertAdjacentElement('afterend', p);
    return p;
  };

  if (!sourceRange || !editor.contains(sourceRange.commonAncestorContainer)) {
    const lastChild = editor.lastElementChild as HTMLElement | null;
    if (
      lastChild &&
      lastChild.tagName === 'P' &&
      getCleanNodeText(lastChild) === '' &&
      !lastChild.querySelector('img, figure, iframe, hr, .atlas-divider-block, .atlas-video-block')
    ) {
      lastChild.replaceWith(figure);
    } else {
      editor.appendChild(figure);
    }
    return ensureParagraphAfter(figure);
  }

  const working = sourceRange.cloneRange();
  if (!working.collapsed) {
    working.deleteContents();
  }

  const startEl =
    working.startContainer instanceof HTMLElement
      ? working.startContainer
      : working.startContainer.parentElement;
  const blockEl = startEl?.closest('p, h1, h2, h3, blockquote, div, ul, ol, figure') as
    | HTMLElement
    | null;

  if (!blockEl || blockEl === editor) {
    // Insert directly at top-level offset inside editor
    if (working.startContainer === editor) {
      const refNode = editor.childNodes[working.startOffset] ?? null;
      editor.insertBefore(figure, refNode);
    } else {
      working.insertNode(figure);
    }
    return ensureParagraphAfter(figure);
  }

  // Never nest inside managed block, list, or heading
  if (isAtlasManagedBlock(blockEl) || blockEl.tagName === 'FIGURE') {
    blockEl.insertAdjacentElement('afterend', figure);
    return ensureParagraphAfter(figure);
  }

  if (blockEl.tagName === 'UL' || blockEl.tagName === 'OL') {
    blockEl.insertAdjacentElement('afterend', figure);
    return ensureParagraphAfter(figure);
  }

  if (
    blockEl.tagName === 'P' &&
    getCleanNodeText(blockEl) === '' &&
    !blockEl.querySelector('img, figure, iframe, hr')
  ) {
    blockEl.replaceWith(figure);
    return ensureParagraphAfter(figure);
  }

  // Split paragraph at caret if caret is in the middle of text
  if (blockEl.tagName === 'P' && !isCaretAtEndOfElement(working, blockEl)) {
    if (isCaretAtStartOfElement(working, blockEl)) {
      blockEl.insertAdjacentElement('beforebegin', figure);
      return blockEl;
    }
    try {
      const afterRange = document.createRange();
      afterRange.setStart(working.startContainer, working.startOffset);
      afterRange.setEnd(blockEl, blockEl.childNodes.length);
      const afterFrag = afterRange.extractContents();
      const afterP = document.createElement('p');
      afterP.appendChild(afterFrag);
      if (getCleanNodeText(afterP) === '' && !afterP.querySelector('br, img')) {
        afterP.appendChild(document.createElement('br'));
      }
      blockEl.insertAdjacentElement('afterend', figure);
      figure.insertAdjacentElement('afterend', afterP);
      return afterP;
    } catch {
      // Fallback below
    }
  }

  blockEl.insertAdjacentElement('afterend', figure);
  return ensureParagraphAfter(figure);
}

export const PageEditorView: React.FC<PageEditorViewProps> = ({
  note,
  allNotes,
  folders,
  allTags,
  noteReminders,
  inspectorOpen,
  onUpdateNote,
  onOpenNote,
  onDeleteNote,
  onSelectFolder,
  onAddReminderForNote,
  onEditReminder,
  onDeleteReminder,
  onToggleReminderComplete,
  onNotify,
  onMobileEditingChange,
  onMobileKeyboardChange,
  exitMobileEditingSignal = 0,
  searchHighlight = null,
  onDismissSearchHighlight,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const titleTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const mobileToolScrollRef = useRef<HTMLDivElement | null>(null);
  const internalSearchInputRef = useRef<HTMLInputElement | null>(null);
  const externalUrlInputRef = useRef<HTMLInputElement | null>(null);
  const linkPreviewPopoverRef = useRef<HTMLDivElement | null>(null);
  const colorPickerPopoverRef = useRef<HTMLDivElement | null>(null);
  const textColorBtnRef = useRef<HTMLButtonElement | null>(null);
  const highlightColorBtnRef = useRef<HTMLButtonElement | null>(null);
  const inlinePopupRef = useRef<HTMLDivElement | null>(null);
  const inlinePopupTextColorBtnRef = useRef<HTMLButtonElement | null>(null);
  const inlinePopupHighlightBtnRef = useRef<HTMLButtonElement | null>(null);
  const inlinePopupRangeRef = useRef<Range | null>(null);
  const videoBtnRef = useRef<HTMLButtonElement | null>(null);
  const videoUrlInputRef = useRef<HTMLInputElement | null>(null);
  const dividerBtnRef = useRef<HTMLButtonElement | null>(null);
  const dividerPopoverRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const savedStyleRangeRef = useRef<Range | null>(null);
  const savedMediaRangeRef = useRef<Range | null>(null);
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);
  const imagePickerPurposeRef = useRef<'inline' | 'cover'>('inline');
  const replacingImageFigureRef = useRef<HTMLElement | null>(null);
  const editingVideoFigureRef = useRef<HTMLElement | null>(null);
  const blockControlsRef = useRef<HTMLDivElement | null>(null);
  const mediaOverlayRef = useRef<HTMLDivElement | null>(null);
  const captionEditorRef = useRef<HTMLDivElement | null>(null);
  const captionInputRef = useRef<HTMLTextAreaElement | null>(null);
  const mouseDragSelectRef = useRef<{ active: boolean; startX: number; startY: number } | null>(null);
  const mediaResizeDragRef = useRef<{
    blockType: 'image' | 'video';
    figure: HTMLElement;
    corner: 'nw' | 'ne' | 'sw' | 'se';
    startX: number;
    startWidthPx: number;
    editorWidthPx: number;
    align: MediaAlign;
    minWidthPct: number;
    moved: boolean;
  } | null>(null);
  const reorderDragRef = useRef<{
    phase: 'pending' | 'active';
    pointerType: string;
    blockType: ManagedBlockType;
    blockEl: HTMLElement;
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    insertBeforeEl: Element | null;
    canDrop: boolean;
  } | null>(null);
  const reorderAutoScrollRafRef = useRef<number | null>(null);
  const editingLinkAnchorRef = useRef<HTMLAnchorElement | null>(null);
  const lastSyncedNoteIdRef = useRef<string | null>(null);

  // Unified Undo/Redo history refs & state
  const historyEntriesRef = useRef<EditorHistoryEntry[]>([]);
  const historyIndexRef = useRef<number>(0);
  const historyTypingTimerRef = useRef<number | null>(null);
  const isApplyingHistoryRef = useRef<boolean>(false);
  const lastObservedSelectionRef = useRef<SerializedSelection | null>(null);
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });

  // Link hover / long-press preview refs
  const hoverOpenTimerRef = useRef<number | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const hoveredAnchorRef = useRef<HTMLAnchorElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number; anchor: HTMLAnchorElement } | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);
  const isTouchInteractionRef = useRef<boolean>(false);

  const [title, setTitle] = useState(note.title);
  const [tagInput, setTagInput] = useState('');
  const [showTagInput, setShowTagInput] = useState(false);

  // Mobile Reading vs Editing mode & separate virtual keyboard tracking
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024,
  );
  const [isMobileEditing, setIsMobileEditing] = useState(false);
  const [isMobileKeyboardOpen, setIsMobileKeyboardOpen] = useState(false);
  const [mobileToolbarCanScrollRight, setMobileToolbarCanScrollRight] = useState(false);
  const isMobileEditingRef = useRef(isMobileEditing);
  isMobileEditingRef.current = isMobileEditing;
  const latestContentHtmlRef = useRef(note.contentHtml);
  latestContentHtmlRef.current = note.contentHtml;
  const lastExitSignalRef = useRef(exitMobileEditingSignal);
  const baselineViewportRef = useRef<{
    orientation: 'portrait' | 'landscape';
    width: number;
    height: number;
  } | null>(null);
  const keyboardHasOpenedRef = useRef(false);
  const keyboardCloseTimerRef = useRef<number | null>(null);
  const lastAppResumeAtRef = useRef(0);
  const lastToolbarInteractionAtRef = useRef(0);
  const enteredMobileEditingAtRef = useRef(0);
  const wasBackgroundedRef = useRef(false);
  const hasActiveOverlayRef = useRef(false);
  const evaluateViewportRef = useRef<(() => void) | null>(null);
  const finishMobileEditingRef = useRef<(() => void) | null>(null);
  const canEditCanvas = isDesktopViewport || isMobileEditing;
  const [inlineFormattingPopup, setInlineFormattingPopup] =
    useState<InlineFormattingPopupState | null>(null);
  const inlineFormattingPopupRef = useRef<InlineFormattingPopupState | null>(null);
  inlineFormattingPopupRef.current = inlineFormattingPopup;

  // Link popover state (avoiding window.prompt)
  const [showLinkPopover, setShowLinkPopover] = useState(false);
  const [isEditingLink, setIsEditingLink] = useState(false);
  const [linkMode, setLinkMode] = useState<'external' | 'internal'>('external');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [internalNoteQuery, setInternalNoteQuery] = useState('');
  const [linkPreview, setLinkPreview] = useState<LinkPreviewState | null>(null);

  // Text color & highlight palette state
  const [colorPicker, setColorPicker] = useState<ColorPickerState | null>(null);
  const [activeStyles, setActiveStyles] = useState<{
    color: string | null;
    backgroundColor: string | null;
  }>({ color: null, backgroundColor: null });
  const [customHexInput, setCustomHexInput] = useState('');
  const [customHexError, setCustomHexError] = useState<string | null>(null);

  // Selected embedded block state & controls (image, YouTube video, horizontal divider)
  const [selectedBlock, setSelectedBlock] = useState<SelectedBlockState | null>(null);
  const selectedBlockRef = useRef<SelectedBlockState | null>(null);
  selectedBlockRef.current = selectedBlock;
  const selectedImageEl = selectedBlock?.type === 'image' ? selectedBlock.el : null;
  const selectedVideoEl = selectedBlock?.type === 'video' ? selectedBlock.el : null;
  const selectedDividerEl = selectedBlock?.type === 'divider' ? selectedBlock.el : null;

  const [isImagePanelOpen, setIsImagePanelOpen] = useState(false);
  const [isCaptionEditing, setIsCaptionEditing] = useState(false);
  const [captionDraft, setCaptionDraft] = useState('');
  const isCaptionEditingRef = useRef(isCaptionEditing);
  isCaptionEditingRef.current = isCaptionEditing;
  const captionDraftRef = useRef(captionDraft);
  captionDraftRef.current = captionDraft;
  const [playingVideoEl, setPlayingVideoEl] = useState<HTMLElement | null>(null);
  const playingVideoElRef = useRef<HTMLElement | null>(null);
  playingVideoElRef.current = playingVideoEl;

  const [selectedImageMetaTick, setSelectedImageMetaTick] = useState(0);
  const selectedImageCaption = useMemo(() => {
    if (!selectedImageEl) return '';
    return readImageFigureCaption(selectedImageEl);
  }, [selectedImageEl, selectedImageMetaTick]);
  const [imageAttrs, setImageAttrs] = useState<SelectedImageAttrs>({
    align: 'center',
    width: 100,
  });
  const [videoAttrs, setVideoAttrs] = useState<SelectedVideoAttrs>({
    videoId: '',
    align: 'center',
    width: 100,
  });
  const [dividerStyleAttr, setDividerStyleAttr] = useState<DividerStyle>('thin');
  const [mediaOverlayRect, setMediaOverlayRect] = useState<MediaOverlayRect | null>(null);
  const [isImageProcessing, setIsImageProcessing] = useState(false);
  const [imageSourceModal, setImageSourceModal] = useState<{
    open: boolean;
    purpose: 'inline' | 'cover';
    mode: 'insert' | 'replace';
    targetFigure: HTMLElement | null;
  }>({ open: false, purpose: 'inline', mode: 'insert', targetFigure: null });
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(null);
  const [coverLoadMissing, setCoverLoadMissing] = useState(false);
  const [coverEditorTarget, setCoverEditorTarget] = useState<{
    imageSource: Blob | string;
    existingImageId?: string;
    mimeType?: string;
    width?: number;
    height?: number;
    aspectRatio: CoverAspectRatio;
    positionX: number;
    positionY: number;
    scale: number;
    source: CoverImageSource;
    attribution?: ImageAttribution;
    isNewSelection: boolean;
  } | null>(null);
  const [isCoverSaving, setIsCoverSaving] = useState(false);
  const [confirmRemoveCoverOpen, setConfirmRemoveCoverOpen] = useState(false);
  const [draggingBlockState, setDraggingBlockState] = useState<DraggingBlockState | null>(null);
  const [cropTarget, setCropTarget] = useState<{
    figure: HTMLElement;
    imageSource: Blob | string;
    imageAlt: string;
    mimeType?: string;
  } | null>(null);

  // YouTube video popover state
  const [showVideoPopover, setShowVideoPopover] = useState(false);
  const [isEditingVideo, setIsEditingVideo] = useState(false);
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [videoError, setVideoError] = useState<string | null>(null);

  // Horizontal divider popover state
  const [dividerPicker, setDividerPicker] = useState<DividerPickerPosition | null>(null);

  const hasActiveOverlay = Boolean(
    showLinkPopover ||
      showVideoPopover ||
      colorPicker ||
      dividerPicker ||
      imageSourceModal.open ||
      cropTarget ||
      coverEditorTarget ||
      isImagePanelOpen ||
      isCaptionEditing ||
      confirmRemoveCoverOpen ||
      selectedBlock,
  );
  hasActiveOverlayRef.current = hasActiveOverlay;

  // Network status (for non-destructive YouTube offline notice)
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const noteMap = useMemo(() => new Map(allNotes.map((n) => [n.id, n])), [allNotes]);
  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const currentFolderIconClass = useMemo(
    () => getFolderIconClass(note.folderId ? folderMap.get(note.folderId)?.color : undefined),
    [note.folderId, folderMap],
  );
  const folderOptions = useMemo(() => {
    return folders
      .map((f) => ({
        id: f.id,
        color: f.color,
        label: getFolderPath(f.id, folders)
          .map((p) => p.name)
          .join(' / '),
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'tr'));
  }, [folders]);
  const outlineHeadings = useMemo(
    () => extractOutlineHeadings(note.contentHtml),
    [note.contentHtml],
  );
  const workspaceImageIds = useMemo(() => collectWorkspaceImageIds(allNotes), [allNotes]);
  const selectedImageSource = useMemo(
    () => (selectedImageEl ? readFigureSourceMetadata(selectedImageEl) : undefined),
    [selectedImageEl, selectedImageMetaTick],
  );

  useEffect(() => {
    setConfirmRemoveCoverOpen(false);
  }, [note.id]);

  // Hydrate page cover image URL from IndexedDB (and re-hydrate when cloud media downloads complete)
  useEffect(() => {
    const coverId = note.coverImageId;
    if (!coverId) {
      setCoverImageUrl(null);
      setCoverLoadMissing(false);
      return;
    }

    let cancelled = false;
    const resolveCover = () => {
      setCoverLoadMissing(false);
      void getImageObjectUrl(coverId).then((url) => {
        if (cancelled) return;
        if (url) {
          setCoverImageUrl(url);
          setCoverLoadMissing(false);
        } else {
          setCoverImageUrl(null);
          setCoverLoadMissing(true);
        }
      });
    };

    resolveCover();
    const unsubscribe = subscribeImageStoreUpdates((updatedId) => {
      if (updatedId === coverId) {
        resolveCover();
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [note.coverImageId]);

  // Re-hydrate inline editor images whenever Drive downloads a missing img_* blob
  useEffect(() => {
    return subscribeImageStoreUpdates(() => {
      if (editorRef.current) {
        void hydrateImagesInElement(editorRef.current);
      }
    });
  }, []);

  const syncInternalNoteLinks = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const anchors = editor.querySelectorAll<HTMLAnchorElement>('a[data-note-id]');
    anchors.forEach((anchor) => {
      const targetId = (anchor.getAttribute('data-note-id') || '').trim();
      const targetNote = targetId ? noteMap.get(targetId) : undefined;
      anchor.removeAttribute('title');
      if (targetNote) {
        anchor.removeAttribute('data-note-broken');
      } else {
        anchor.setAttribute('data-note-broken', 'true');
      }
    });
  }, [noteMap]);

  const syncHistoryMeta = useCallback(() => {
    setHistoryMeta({
      canUndo: historyIndexRef.current > 0,
      canRedo: historyIndexRef.current < historyEntriesRef.current.length - 1,
    });
  }, []);

  const syncCheckboxDomAttributes = useCallback((editor: HTMLElement) => {
    const checkboxes = editor.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    checkboxes.forEach((cb) => {
      if (cb.checked) {
        cb.setAttribute('checked', 'checked');
      } else {
        cb.removeAttribute('checked');
      }
      const li = cb.closest('li');
      if (li) {
        li.setAttribute('data-checked', cb.checked ? 'true' : 'false');
      }
    });
  }, []);

  // Sync editor DOM only when switching notes
  useEffect(() => {
    if (lastSyncedNoteIdRef.current !== note.id) {
      if (historyTypingTimerRef.current) {
        window.clearTimeout(historyTypingTimerRef.current);
        historyTypingTimerRef.current = null;
      }
      setTitle(note.title);
      if (editorRef.current) {
        editorRef.current.innerHTML = note.contentHtml || '<p><br></p>';
        normalizeChecklistDom(editorRef.current);
        ensureImageSurroundingParagraphs(editorRef.current);
        syncInternalNoteLinks();
        syncCheckboxDomAttributes(editorRef.current);
        void hydrateImagesInElement(editorRef.current);
        historyEntriesRef.current = [
          {
            html: editorRef.current.innerHTML,
            selection: null,
          },
        ];
        historyIndexRef.current = 0;
        syncHistoryMeta();
      }
      lastSyncedNoteIdRef.current = note.id;
      lastObservedSelectionRef.current = null;
      savedStyleRangeRef.current = null;
      savedMediaRangeRef.current = null;
      imagePickerPurposeRef.current = 'inline';
      replacingImageFigureRef.current = null;
      editingVideoFigureRef.current = null;
      editingLinkAnchorRef.current = null;
      inlinePopupRangeRef.current = null;
      setInlineFormattingPopup(null);
      setShowLinkPopover(false);
      setIsEditingLink(false);
      setLinkError(null);
      setLinkPreview(null);
      setColorPicker(null);
      setShowVideoPopover(false);
      setIsEditingVideo(false);
      setVideoUrlInput('');
      setVideoError(null);
      setDividerPicker(null);
      setSelectedBlock(null);
      setIsImagePanelOpen(false);
      setIsCaptionEditing(false);
      setCaptionDraft('');
      setPlayingVideoEl(null);
      setMediaOverlayRect(null);
      setImageSourceModal({ open: false, purpose: 'inline', mode: 'insert', targetFigure: null });
      setCoverEditorTarget(null);
      setDraggingBlockState(null);
      setCropTarget(null);
      setActiveStyles({ color: null, backgroundColor: null });
      if (keyboardCloseTimerRef.current !== null) {
        window.clearTimeout(keyboardCloseTimerRef.current);
        keyboardCloseTimerRef.current = null;
      }
      keyboardHasOpenedRef.current = false;
      wasBackgroundedRef.current = false;
      setIsMobileEditing(false);
      setIsMobileKeyboardOpen(false);
    }
  }, [note.id, note.title, note.contentHtml, syncInternalNoteLinks, syncCheckboxDomAttributes, syncHistoryMeta]);

  // Keep internal link broken states synced as notes are renamed or deleted
  useEffect(() => {
    syncInternalNoteLinks();
  }, [syncInternalNoteLinks]);

  const closeLinkPopover = useCallback(() => {
    setShowLinkPopover(false);
    setIsEditingLink(false);
    setLinkError(null);
    editingLinkAnchorRef.current = null;
  }, []);

  useEffect(() => {
    if (!showLinkPopover) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeLinkPopover();
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [showLinkPopover, closeLinkPopover]);

  useEffect(() => {
    if (!showLinkPopover) return;
    const timer = window.setTimeout(() => {
      if (linkMode === 'internal') {
        internalSearchInputRef.current?.focus();
      } else {
        externalUrlInputRef.current?.focus();
      }
    }, 20);
    return () => window.clearTimeout(timer);
  }, [showLinkPopover, linkMode]);

  // Auto-grow multiline page title without resetting caret
  const resizeTitleTextarea = useCallback(() => {
    const el = titleTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  useLayoutEffect(() => {
    resizeTitleTextarea();
  }, [title, note.id, resizeTitleTextarea]);

  useEffect(() => {
    window.addEventListener('resize', resizeTitleTextarea);
    return () => window.removeEventListener('resize', resizeTitleTextarea);
  }, [resizeTitleTextarea]);

  const ensureCaretVisibleAboveToolbar = useCallback((behavior: ScrollBehavior = 'auto') => {
    if (typeof window === 'undefined' || window.innerWidth >= 1024) return;
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || selection.rangeCount === 0) return;
    if (!editor.contains(selection.anchorNode)) return;

    const range = selection.getRangeAt(0);
    const rects = range.getClientRects();
    let caretRect: DOMRect | null =
      rects.length > 0 && rects[rects.length - 1].height > 0 ? rects[rects.length - 1] : null;

    if (!caretRect) {
      const boundRect = range.getBoundingClientRect();
      if (boundRect.height > 0 || boundRect.top !== 0 || boundRect.bottom !== 0) {
        caretRect = boundRect;
      }
    }

    if (!caretRect) {
      const anchorEl =
        range.startContainer instanceof HTMLElement
          ? range.startContainer
          : range.startContainer.parentElement;
      if (anchorEl && editor.contains(anchorEl)) {
        caretRect = anchorEl.getBoundingClientRect();
      }
    }

    if (!caretRect) return;

    const safeTop = 64;
    const toolbarTop =
      toolbarRef.current?.getBoundingClientRect().top ??
      (window.visualViewport ? window.visualViewport.offsetTop + window.visualViewport.height : window.innerHeight);
    const safeBottom = toolbarTop - 16;
    if (safeBottom <= safeTop + 24) return;

    if (caretRect.bottom > safeBottom) {
      window.scrollBy({
        top: Math.ceil(caretRect.bottom - safeBottom + 14),
        behavior,
      });
    } else if (caretRect.top < safeTop) {
      window.scrollBy({
        top: Math.floor(caretRect.top - safeTop - 14),
        behavior,
      });
    }
  }, []);

  // Keep viewport breakpoint, mobile toolbar scroll fade, and parent callbacks synced
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleViewportWidth = () => {
      const desktop = window.innerWidth >= 1024;
      setIsDesktopViewport(desktop);
      if (desktop) {
        setIsMobileEditing(false);
        setIsMobileKeyboardOpen(false);
      }
    };
    window.addEventListener('resize', handleViewportWidth);
    return () => window.removeEventListener('resize', handleViewportWidth);
  }, []);

  useEffect(() => {
    onMobileEditingChange?.(!isDesktopViewport && isMobileEditing);
  }, [isDesktopViewport, isMobileEditing, onMobileEditingChange]);

  useEffect(() => {
    onMobileKeyboardChange?.(!isDesktopViewport && isMobileKeyboardOpen);
  }, [isDesktopViewport, isMobileKeyboardOpen, onMobileKeyboardChange]);

  const updateMobileToolbarFade = useCallback(() => {
    const el = mobileToolScrollRef.current;
    if (!el) {
      setMobileToolbarCanScrollRight(false);
      return;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    setMobileToolbarCanScrollRight(maxScroll > 4 && el.scrollLeft < maxScroll - 4);
  }, []);

  useEffect(() => {
    if (!isMobileEditing || isDesktopViewport) return;
    const raf = window.requestAnimationFrame(updateMobileToolbarFade);
    window.addEventListener('resize', updateMobileToolbarFade);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateMobileToolbarFade);
    };
  }, [isMobileEditing, isDesktopViewport, updateMobileToolbarFade]);

  const commitHtml = useCallback(() => {
    if (!editorRef.current) return;
    syncCheckboxDomAttributes(editorRef.current);

    const sanitized = sanitizeRichHtml(editorRef.current.innerHTML);
    onUpdateNote(note.id, { contentHtml: sanitized });
  }, [note.id, onUpdateNote, syncCheckboxDomAttributes]);

  const finishMobileEditing = useCallback(() => {
    if (keyboardCloseTimerRef.current !== null) {
      window.clearTimeout(keyboardCloseTimerRef.current);
      keyboardCloseTimerRef.current = null;
    }
    keyboardHasOpenedRef.current = false;
    wasBackgroundedRef.current = false;
    const hadPendingTyping = historyTypingTimerRef.current !== null;
    if (historyTypingTimerRef.current) {
      window.clearTimeout(historyTypingTimerRef.current);
      historyTypingTimerRef.current = null;
    }
    const editor = editorRef.current;
    if (editor) {
      syncCheckboxDomAttributes(editor);
      const currentSanitized = sanitizeRichHtml(editor.innerHTML);
      if (hadPendingTyping || currentSanitized !== latestContentHtmlRef.current) {
        commitHtml();
      }
      editor.blur();
    }
    titleTextareaRef.current?.blur();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      sel.removeAllRanges();
    }
    setShowLinkPopover(false);
    setShowVideoPopover(false);
    setColorPicker(null);
    setDividerPicker(null);
    setLinkPreview(null);
    setSelectedBlock(null);
    setIsImagePanelOpen(false);
    setIsMobileKeyboardOpen(false);
    setIsMobileEditing(false);
  }, [syncCheckboxDomAttributes, commitHtml]);
  finishMobileEditingRef.current = finishMobileEditing;

  useEffect(() => {
    if (exitMobileEditingSignal !== lastExitSignalRef.current) {
      lastExitSignalRef.current = exitMobileEditingSignal;
      if (isMobileEditingRef.current) {
        finishMobileEditing();
      }
    }
  }, [exitMobileEditingSignal, finishMobileEditing]);

  useEffect(() => {
    if (isMobileEditing && !isDesktopViewport) {
      enteredMobileEditingAtRef.current = Date.now();
      wasBackgroundedRef.current = false;
      const raf = window.requestAnimationFrame(() => evaluateViewportRef.current?.());
      return () => window.cancelAnimationFrame(raf);
    }
  }, [isMobileEditing, isDesktopViewport]);

  // Keep mobile bottom editor toolbar positioned above virtual keyboard & auto-return to Reading mode when keyboard truly closes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;

    const clearKeyboardCloseTimer = () => {
      if (keyboardCloseTimerRef.current !== null) {
        window.clearTimeout(keyboardCloseTimerRef.current);
        keyboardCloseTimerRef.current = null;
      }
    };

    const measureViewport = () => {
      const visibleHeight = vv ? vv.height : window.innerHeight;
      const occludedBottom = vv
        ? Math.max(0, window.innerHeight - (vv.height + vv.offsetTop))
        : 0;
      const orientation: 'portrait' | 'landscape' =
        window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
      const baseline = baselineViewportRef.current;

      if (
        !baseline ||
        baseline.orientation !== orientation ||
        Math.abs(window.innerWidth - baseline.width) > 40
      ) {
        baselineViewportRef.current = {
          orientation,
          width: window.innerWidth,
          height: Math.max(window.innerHeight, visibleHeight),
        };
      } else if (!isMobileEditingRef.current && occludedBottom <= 40) {
        baseline.height = Math.max(window.innerHeight, visibleHeight);
      } else if (visibleHeight > baseline.height) {
        baseline.height = visibleHeight;
      }

      const baselineHeight = baselineViewportRef.current?.height ?? visibleHeight;
      const heightShrink = baselineHeight - visibleHeight;
      // Distinguish real virtual keyboards (~220-400px) from Firefox Android address/bottom toolbar toggling (~56-130px)
      const shrinkThreshold =
        orientation === 'landscape'
          ? Math.max(120, Math.round(baselineHeight * 0.25))
          : Math.max(160, Math.round(baselineHeight * 0.22));
      const keyboardVisible = occludedBottom > 80 || heightShrink >= shrinkThreshold;
      return { occludedBottom, keyboardVisible };
    };

    const isFocusDroppedToDocument = () => {
      const active = document.activeElement;
      if (!active || active === document.body || active === document.documentElement) {
        return true;
      }
      return false;
    };

    const canConfirmKeyboardClosed = (keyboardVisible: boolean) => {
      if (!isMobileEditingRef.current || keyboardVisible) {
        return false;
      }
      if (document.visibilityState !== 'visible' || !document.hasFocus()) {
        return false;
      }
      if (hasActiveOverlayRef.current) {
        return false;
      }
      const now = Date.now();
      if (now - lastAppResumeAtRef.current < 500) {
        return false;
      }
      if (now - lastToolbarInteractionAtRef.current < 450) {
        return false;
      }
      if (
        toolbarRef.current &&
        document.activeElement &&
        toolbarRef.current.contains(document.activeElement)
      ) {
        return false;
      }
      if (keyboardHasOpenedRef.current) {
        return true;
      }
      // Fallback for floating/no-resize keyboards where dismissing keyboard blurs editor/title back to body
      return (
        !wasBackgroundedRef.current &&
        now - enteredMobileEditingAtRef.current >= 700 &&
        isFocusDroppedToDocument()
      );
    };

    const evaluateViewport = () => {
      const bar = toolbarRef.current;
      if (window.innerWidth >= 1024) {
        clearKeyboardCloseTimer();
        keyboardHasOpenedRef.current = false;
        wasBackgroundedRef.current = false;
        bar?.style.removeProperty('--atlas-editor-bottom');
        setIsMobileKeyboardOpen(false);
        return;
      }

      const { occludedBottom, keyboardVisible } = measureViewport();
      setIsMobileKeyboardOpen(keyboardVisible);

      if (bar) {
        if (keyboardVisible) {
          bar.style.setProperty('--atlas-editor-bottom', `${Math.round(occludedBottom)}px`);
          window.requestAnimationFrame(() => ensureCaretVisibleAboveToolbar('auto'));
        } else {
          bar.style.removeProperty('--atlas-editor-bottom');
        }
      }

      if (!isMobileEditingRef.current) {
        clearKeyboardCloseTimer();
        keyboardHasOpenedRef.current = false;
        wasBackgroundedRef.current = false;
        return;
      }

      if (keyboardVisible) {
        keyboardHasOpenedRef.current = true;
        wasBackgroundedRef.current = false;
        clearKeyboardCloseTimer();
        return;
      }

      if (canConfirmKeyboardClosed(keyboardVisible)) {
        if (keyboardCloseTimerRef.current === null) {
          keyboardCloseTimerRef.current = window.setTimeout(() => {
            keyboardCloseTimerRef.current = null;
            const fresh = measureViewport();
            if (canConfirmKeyboardClosed(fresh.keyboardVisible)) {
              finishMobileEditingRef.current?.();
            } else if (
              isMobileEditingRef.current &&
              !fresh.keyboardVisible
            ) {
              evaluateViewportRef.current?.();
            }
          }, 220);
        }
      } else if (
        !keyboardVisible &&
        isMobileEditingRef.current &&
        document.visibilityState === 'visible' &&
        document.hasFocus() &&
        !hasActiveOverlayRef.current &&
        keyboardCloseTimerRef.current === null &&
        (keyboardHasOpenedRef.current || (!wasBackgroundedRef.current && isFocusDroppedToDocument()))
      ) {
        const now = Date.now();
        const resumeWait = Math.max(0, 500 - (now - lastAppResumeAtRef.current));
        const toolbarWait = Math.max(0, 450 - (now - lastToolbarInteractionAtRef.current));
        const entryWait = keyboardHasOpenedRef.current
          ? 0
          : Math.max(0, 700 - (now - enteredMobileEditingAtRef.current));
        const waitMs = Math.max(220, resumeWait, toolbarWait, entryWait) + 20;
        keyboardCloseTimerRef.current = window.setTimeout(() => {
          keyboardCloseTimerRef.current = null;
          evaluateViewportRef.current?.();
        }, waitMs);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        wasBackgroundedRef.current = true;
        clearKeyboardCloseTimer();
        keyboardHasOpenedRef.current = false;
      } else {
        lastAppResumeAtRef.current = Date.now();
        window.requestAnimationFrame(evaluateViewport);
      }
    };

    const handleWindowBlur = () => {
      // Do not treat brief window blur (IME/autofill sheet/system gesture) as keyboard close,
      // and do not wipe keyboardHasOpenedRef so recovery still completes on focus return.
      clearKeyboardCloseTimer();
    };

    const handleWindowFocus = () => {
      lastAppResumeAtRef.current = Date.now();
      window.requestAnimationFrame(evaluateViewport);
    };

    const handleDocumentFocusOut = () => {
      if (isMobileEditingRef.current && window.innerWidth < 1024) {
        window.requestAnimationFrame(evaluateViewport);
      }
    };

    evaluateViewportRef.current = evaluateViewport;
    evaluateViewport();
    vv?.addEventListener('resize', evaluateViewport);
    vv?.addEventListener('scroll', evaluateViewport);
    window.addEventListener('resize', evaluateViewport);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('focusout', handleDocumentFocusOut);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      evaluateViewportRef.current = null;
      clearKeyboardCloseTimer();
      vv?.removeEventListener('resize', evaluateViewport);
      vv?.removeEventListener('scroll', evaluateViewport);
      window.removeEventListener('resize', evaluateViewport);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('focusout', handleDocumentFocusOut);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [ensureCaretVisibleAboveToolbar]);

  useEffect(() => {
    if (!hasActiveOverlay && isMobileEditing && !isDesktopViewport) {
      window.requestAnimationFrame(() => evaluateViewportRef.current?.());
    }
  }, [hasActiveOverlay, isMobileEditing, isDesktopViewport]);

  // Unified Undo/Redo helpers
  const commitSnapshotToHistory = useCallback(
    (selectionOverride?: SerializedSelection | null) => {
      const editor = editorRef.current;
      if (!editor || isApplyingHistoryRef.current) return;
      if (historyTypingTimerRef.current) {
        window.clearTimeout(historyTypingTimerRef.current);
        historyTypingTimerRef.current = null;
      }
      syncCheckboxDomAttributes(editor);
      const html = editor.innerHTML;
      const entries = historyEntriesRef.current;
      const index = historyIndexRef.current;
      const currentEntry = entries[index];

      if (currentEntry && currentEntry.html === html) {
        if (selectionOverride !== undefined) {
          currentEntry.selection = selectionOverride;
        }
        return;
      }

      const selection =
        selectionOverride !== undefined ? selectionOverride : captureEditorSelection(editor);
      const nextEntries = entries.slice(0, index + 1);
      nextEntries.push({ html, selection });
      if (nextEntries.length > MAX_EDITOR_HISTORY) {
        nextEntries.shift();
      }
      historyEntriesRef.current = nextEntries;
      historyIndexRef.current = nextEntries.length - 1;
      syncHistoryMeta();
    },
    [syncCheckboxDomAttributes, syncHistoryMeta],
  );

  const flushPendingTypingSnapshot = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (historyTypingTimerRef.current !== null) {
      window.clearTimeout(historyTypingTimerRef.current);
      historyTypingTimerRef.current = null;
      commitSnapshotToHistory(
        lastObservedSelectionRef.current ?? captureEditorSelection(editor),
      );
      return;
    }
    // Also capture any untracked DOM diff before a structural action
    syncCheckboxDomAttributes(editor);
    const currentEntry = historyEntriesRef.current[historyIndexRef.current];
    if (!currentEntry || currentEntry.html !== editor.innerHTML) {
      commitSnapshotToHistory(
        lastObservedSelectionRef.current ?? captureEditorSelection(editor),
      );
    }
  }, [commitSnapshotToHistory, syncCheckboxDomAttributes]);

  const handleUndo = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    flushPendingTypingSnapshot();
    if (historyIndexRef.current <= 0) return;

    const nextIndex = historyIndexRef.current - 1;
    const targetEntry = historyEntriesRef.current[nextIndex];
    if (!targetEntry) return;

    isApplyingHistoryRef.current = true;
    editor.innerHTML = targetEntry.html;
    normalizeChecklistDom(editor);
    ensureImageSurroundingParagraphs(editor);
    syncInternalNoteLinks();
    void hydrateImagesInElement(editor);
    historyIndexRef.current = nextIndex;
    syncHistoryMeta();
    setLinkPreview(null);
    setSelectedBlock(null);
    setIsImagePanelOpen(false);
    setPlayingVideoEl(null);
    editor.focus({ preventScroll: true });
    restoreEditorSelection(editor, targetEntry.selection);
    lastObservedSelectionRef.current = captureEditorSelection(editor);
    commitHtml();
    isApplyingHistoryRef.current = false;
  }, [flushPendingTypingSnapshot, syncInternalNoteLinks, syncHistoryMeta, commitHtml]);

  const handleRedo = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (historyTypingTimerRef.current !== null) {
      window.clearTimeout(historyTypingTimerRef.current);
      historyTypingTimerRef.current = null;
    }
    if (historyIndexRef.current >= historyEntriesRef.current.length - 1) return;

    const nextIndex = historyIndexRef.current + 1;
    const targetEntry = historyEntriesRef.current[nextIndex];
    if (!targetEntry) return;

    isApplyingHistoryRef.current = true;
    editor.innerHTML = targetEntry.html;
    normalizeChecklistDom(editor);
    ensureImageSurroundingParagraphs(editor);
    syncInternalNoteLinks();
    void hydrateImagesInElement(editor);
    historyIndexRef.current = nextIndex;
    syncHistoryMeta();
    setLinkPreview(null);
    setSelectedBlock(null);
    setIsImagePanelOpen(false);
    setPlayingVideoEl(null);
    editor.focus({ preventScroll: true });
    restoreEditorSelection(editor, targetEntry.selection);
    lastObservedSelectionRef.current = captureEditorSelection(editor);
    commitHtml();
    isApplyingHistoryRef.current = false;
  }, [syncInternalNoteLinks, syncHistoryMeta, commitHtml]);

  const handleEditorInput = useCallback(() => {
    const editor = editorRef.current;
    if (!editor || isApplyingHistoryRef.current) return;
    if (editor.querySelector(ATLAS_MANAGED_BLOCK_SELECTOR)) {
      ensureImageSurroundingParagraphs(editor);
    }
    lastObservedSelectionRef.current = captureEditorSelection(editor);
    commitHtml();
    window.requestAnimationFrame(() => ensureCaretVisibleAboveToolbar('auto'));

    if (historyTypingTimerRef.current !== null) {
      window.clearTimeout(historyTypingTimerRef.current);
    }
    historyTypingTimerRef.current = window.setTimeout(() => {
      historyTypingTimerRef.current = null;
      commitSnapshotToHistory(
        lastObservedSelectionRef.current ?? captureEditorSelection(editor),
      );
    }, 320);
  }, [commitHtml, commitSnapshotToHistory, ensureCaretVisibleAboveToolbar]);

  useEffect(() => {
    return () => {
      if (historyTypingTimerRef.current) window.clearTimeout(historyTypingTimerRef.current);
      if (hoverOpenTimerRef.current) window.clearTimeout(hoverOpenTimerRef.current);
      if (hoverCloseTimerRef.current) window.clearTimeout(hoverCloseTimerRef.current);
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    };
  }, []);

  const handleTitleChange = (rawTitle: string) => {
    const nextTitle = rawTitle.replace(/\r?\n/g, ' ');
    setTitle(nextTitle);
    onUpdateNote(note.id, { title: nextTitle });
  };

  const execCommand = (command: string, value?: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    flushPendingTypingSnapshot();
    document.execCommand(command, false, value);
    commitSnapshotToHistory();
    commitHtml();
  };

  const insertChecklist = () => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    flushPendingTypingSnapshot();

    const selection = window.getSelection();
    const checklistHtml =
      '<ul class="atlas-checklist"><li data-checked="false"><span class="atlas-check-box" contenteditable="false"><input type="checkbox" /></span><span class="atlas-check-text">Görev maddesi…</span></li></ul><p><br></p>';

    if (selection && selection.rangeCount > 0 && editor.contains(selection.anchorNode)) {
      document.execCommand('insertHTML', false, checklistHtml);
    } else {
      editor.insertAdjacentHTML('beforeend', checklistHtml);
    }
    normalizeChecklistDom(editor);
    commitSnapshotToHistory();
    commitHtml();
  };

  const openExternalUrlSafely = useCallback(
    (rawUrl: string) => {
      const checked = normalizeExternalUrl(rawUrl);
      if (!checked.ok) {
        onNotify?.(checked.error);
        return;
      }
      const a = document.createElement('a');
      a.href = checked.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    },
    [onNotify],
  );

  const computeLinkPreview = useCallback(
    (anchor: HTMLAnchorElement): LinkPreviewState => {
      const rect = anchor.getBoundingClientRect();
      const popoverWidth = Math.min(320, window.innerWidth - 16);
      const estimatedHeight = 140;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - popoverWidth - 8));

      const bottomReserve = window.innerWidth < 1024 ? 116 : 16;
      const spaceBelow = window.innerHeight - bottomReserve - rect.bottom;
      const spaceAbove = rect.top - 64;
      const placeAbove = spaceBelow < estimatedHeight + 10 && spaceAbove > spaceBelow;
      const top = placeAbove
        ? Math.max(64, rect.top - estimatedHeight - 8)
        : Math.min(window.innerHeight - bottomReserve - estimatedHeight, rect.bottom + 8);

      const noteId = (anchor.getAttribute('data-note-id') || '').trim();
      const label = (anchor.textContent || '').trim() || 'Bağlantı';

      if (noteId) {
        const targetNote = noteMap.get(noteId);
        if (targetNote) {
          const trail = getFolderPath(targetNote.folderId, folders);
          const folderPath =
            trail.length > 0 ? trail.map((f) => f.name).join(' / ') : 'Klasörsüz (Genel)';
          return {
            anchor,
            kind: 'internal',
            noteId,
            href: `#atlas-note:${noteId}`,
            label,
            targetTitle: targetNote.title.trim() || 'Başlıksız Sayfa',
            folderPath,
            broken: false,
            top,
            left,
            width: popoverWidth,
          };
        }
        return {
          anchor,
          kind: 'internal',
          noteId,
          href: `#atlas-note:${noteId}`,
          label,
          targetTitle: 'Sayfa bulunamadı',
          broken: true,
          top,
          left,
          width: popoverWidth,
        };
      }

      const rawHref = anchor.getAttribute('href') || anchor.href || '';
      return {
        anchor,
        kind: 'external',
        href: rawHref,
        label,
        top,
        left,
        width: popoverWidth,
      };
    },
    [noteMap, folders],
  );

  const openEditLinkForAnchor = useCallback((anchor: HTMLAnchorElement) => {
    editingLinkAnchorRef.current = anchor;
    savedRangeRef.current = null;
    setIsEditingLink(true);
    setLinkError(null);

    const noteId = (anchor.getAttribute('data-note-id') || '').trim();
    const rawHref = anchor.getAttribute('href') || anchor.href || '';
    setLinkText(anchor.textContent || '');

    if (noteId) {
      setLinkMode('internal');
      setLinkUrl('');
      setInternalNoteQuery('');
    } else {
      setLinkMode('external');
      setLinkUrl(rawHref);
      setInternalNoteQuery('');
    }
    setLinkPreview(null);
    setShowLinkPopover(true);
  }, []);

  const handleUnlinkAnchor = useCallback(
    (anchor: HTMLAnchorElement) => {
      const editor = editorRef.current;
      if (!editor || !editor.contains(anchor)) {
        setLinkPreview(null);
        return;
      }
      flushPendingTypingSnapshot();

      const parent = anchor.parentNode;
      if (parent) {
        const fragment = document.createDocumentFragment();
        let lastInserted: Node | null = null;
        while (anchor.firstChild) {
          lastInserted = anchor.firstChild;
          fragment.appendChild(anchor.firstChild);
        }
        parent.insertBefore(fragment, anchor);
        anchor.remove();
        parent.normalize();

        const selection = window.getSelection();
        if (selection && lastInserted && editor.contains(lastInserted)) {
          const range = document.createRange();
          if (lastInserted.nodeType === Node.TEXT_NODE) {
            range.setStart(lastInserted, lastInserted.textContent?.length ?? 0);
          } else {
            range.setStartAfter(lastInserted);
          }
          range.collapse(true);
          selection.removeAllRanges();
          selection.addRange(range);
        }
      }

      setLinkPreview(null);
      syncInternalNoteLinks();
      commitSnapshotToHistory();
      commitHtml();
      onNotify?.('Bağlantı kaldırıldı.');
    },
    [flushPendingTypingSnapshot, syncInternalNoteLinks, commitSnapshotToHistory, commitHtml, onNotify],
  );

  // Track latest valid editor selection so opening color/highlight palettes or typing HEX never loses target range
  const lastEditorRangeRef = useRef<Range | null>(null);

  const syncActiveStylesFromRange = useCallback((range: Range | null) => {
    const editor = editorRef.current;
    if (!editor || !range || !editor.contains(range.commonAncestorContainer)) {
      setActiveStyles({ color: null, backgroundColor: null });
      return;
    }
    setActiveStyles(getSelectionInlineStyles(editor, range));
  }, []);

  useEffect(() => {
    const handleSelectionChange = () => {
      const editor = editorRef.current;
      if (!editor) return;
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return;
      const range = selection.getRangeAt(0);
      if (editor.contains(range.commonAncestorContainer)) {
        const cloned = range.cloneRange();
        lastEditorRangeRef.current = cloned;
        syncActiveStylesFromRange(cloned);
      }
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [syncActiveStylesFromRange]);

  const computeColorPickerPosition = useCallback(
    (mode: ColorPickerMode, customAnchorEl?: HTMLElement | null): ColorPickerState => {
      const width =
        mode === 'text' ? Math.min(264, window.innerWidth - 16) : Math.min(244, window.innerWidth - 16);
      const toolbarRect = toolbarRef.current?.getBoundingClientRect();
      const customRect = customAnchorEl?.getBoundingClientRect();
      const btnRect =
        customRect ??
        (mode === 'text' ? textColorBtnRef.current : highlightColorBtnRef.current)?.getBoundingClientRect();

      const left = btnRect
        ? Math.max(8, Math.min(btnRect.left, window.innerWidth - width - 8))
        : Math.max(8, Math.round((window.innerWidth - width) / 2));

      if (customRect) {
        const estimatedHeight = mode === 'text' ? 250 : 140;
        const spaceBelow = window.innerHeight - customRect.bottom - 12;
        if (spaceBelow < estimatedHeight && customRect.top - 64 > spaceBelow) {
          const bottom = Math.max(12, Math.round(window.innerHeight - customRect.top + 8));
          return { mode, left, bottom, width };
        }
        const top = Math.max(60, Math.round(customRect.bottom + 8));
        return { mode, left, top, width };
      }

      if (window.innerWidth < 1024 && toolbarRect) {
        const bottom = Math.max(8, Math.round(window.innerHeight - toolbarRect.top + 8));
        return { mode, left, bottom, width };
      }

      const top = toolbarRect ? Math.max(60, Math.round(toolbarRect.bottom + 8)) : 112;
      return { mode, left, top, width };
    },
    [],
  );

  const toggleColorPicker = useCallback(
    (mode: ColorPickerMode, customAnchorEl?: HTMLElement | null) => {
      if (colorPicker?.mode === mode && !customAnchorEl) {
        setColorPicker(null);
        return;
      }

      const editor = editorRef.current;
      const selection = window.getSelection();
      let rangeToSave: Range | null = null;

      if (
        editor &&
        selection &&
        selection.rangeCount > 0 &&
        editor.contains(selection.getRangeAt(0).commonAncestorContainer)
      ) {
        rangeToSave = selection.getRangeAt(0).cloneRange();
      } else if (
        editor &&
        inlinePopupRangeRef.current &&
        editor.contains(inlinePopupRangeRef.current.commonAncestorContainer)
      ) {
        rangeToSave = inlinePopupRangeRef.current.cloneRange();
      } else if (
        editor &&
        lastEditorRangeRef.current &&
        editor.contains(lastEditorRangeRef.current.commonAncestorContainer)
      ) {
        rangeToSave = lastEditorRangeRef.current.cloneRange();
      }

      savedStyleRangeRef.current = rangeToSave;
      syncActiveStylesFromRange(rangeToSave);

      const currentStyles =
        editor && rangeToSave
          ? getSelectionInlineStyles(editor, rangeToSave)
          : { color: null, backgroundColor: null };
      setCustomHexInput(
        currentStyles.color && currentStyles.color.startsWith('#') ? currentStyles.color : '',
      );
      setCustomHexError(null);
      setShowLinkPopover(false);
      setShowVideoPopover(false);
      setDividerPicker(null);
      setLinkPreview(null);
      setColorPicker(computeColorPickerPosition(mode, customAnchorEl));
    },
    [colorPicker, computeColorPickerPosition, syncActiveStylesFromRange],
  );

  // Close color picker on outside click/escape and reposition on viewport resize
  useEffect(() => {
    if (!colorPicker) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (colorPickerPopoverRef.current?.contains(target)) return;
      if (textColorBtnRef.current?.contains(target)) return;
      if (highlightColorBtnRef.current?.contains(target)) return;
      if (inlinePopupTextColorBtnRef.current?.contains(target)) return;
      if (inlinePopupHighlightBtnRef.current?.contains(target)) return;
      setColorPicker(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setColorPicker(null);
      }
    };

    const handleResize = () => {
      setColorPicker((prev) => (prev ? computeColorPickerPosition(prev.mode) : null));
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
    };
  }, [colorPicker, computeColorPickerPosition]);

  const applyColorOrHighlight = useCallback(
    (prop: 'color' | 'backgroundColor', value: string | null) => {
      const editor = editorRef.current;
      if (!editor) return;

      const selection = window.getSelection();
      let targetRange: Range | null = null;
      if (
        savedStyleRangeRef.current &&
        editor.contains(savedStyleRangeRef.current.commonAncestorContainer)
      ) {
        targetRange = savedStyleRangeRef.current.cloneRange();
      } else if (
        selection &&
        selection.rangeCount > 0 &&
        editor.contains(selection.getRangeAt(0).commonAncestorContainer)
      ) {
        targetRange = selection.getRangeAt(0).cloneRange();
      } else if (
        lastEditorRangeRef.current &&
        editor.contains(lastEditorRangeRef.current.commonAncestorContainer)
      ) {
        targetRange = lastEditorRangeRef.current.cloneRange();
      }

      if (!targetRange) {
        onNotify?.('Önce renk veya vurgu uygulamak istediğiniz metni seçin.');
        return;
      }

      flushPendingTypingSnapshot();
      const result = applyInlineStyleToRange(editor, targetRange, prop, value);

      if (!result.changed) {
        if (value === null && targetRange.collapsed) {
          onNotify?.('Önce biçimlendirmesini temizlemek istediğiniz metni seçin.');
        }
        setColorPicker(null);
        return;
      }

      editor.focus({ preventScroll: true });
      if (selection && result.range) {
        selection.removeAllRanges();
        selection.addRange(result.range);
        savedStyleRangeRef.current = result.range.cloneRange();
        lastEditorRangeRef.current = result.range.cloneRange();
        if (inlineFormattingPopupRef.current) {
          inlinePopupRangeRef.current = result.range.cloneRange();
          const nextStyles = getSelectionInlineStyles(editor, result.range);
          setInlineFormattingPopup((prev) =>
            prev
              ? {
                  ...prev,
                  hasTextColor: Boolean(nextStyles.color),
                  hasHighlightColor: Boolean(nextStyles.backgroundColor),
                }
              : null,
          );
        }
      }
      lastObservedSelectionRef.current = captureEditorSelection(editor);
      syncActiveStylesFromRange(result.range);
      commitSnapshotToHistory();
      commitHtml();
      setColorPicker(null);
    },
    [
      flushPendingTypingSnapshot,
      syncActiveStylesFromRange,
      commitSnapshotToHistory,
      commitHtml,
      onNotify,
    ],
  );

  const handleApplyCustomHex = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeHexColorInput(customHexInput);
    if (!normalized) {
      setCustomHexError('Geçerli bir HEX kodu girin (ör. #1D4E42).');
      return;
    }
    setCustomHexError(null);
    applyColorOrHighlight('color', normalized);
  };

  // Sync data-selected and data-playing DOM attributes purely as transient UI indicators
  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.querySelectorAll('[data-selected="true"]').forEach((node) => {
      if (node !== selectedBlock?.el) {
        node.removeAttribute('data-selected');
      }
    });
    if (selectedBlock?.el && editor.contains(selectedBlock.el)) {
      selectedBlock.el.setAttribute('data-selected', 'true');
    }
  }, [selectedBlock]);

  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.querySelectorAll('[data-playing="true"]').forEach((node) => {
      if (node !== playingVideoEl) {
        node.removeAttribute('data-playing');
      }
    });
    if (playingVideoEl && editor.contains(playingVideoEl)) {
      playingVideoEl.setAttribute('data-playing', 'true');
    }
  }, [playingVideoEl]);

  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.querySelectorAll('[data-caption-editing="true"]').forEach((node) => {
      if (!(isCaptionEditing && node === selectedImageEl)) {
        node.removeAttribute('data-caption-editing');
      }
    });
    if (isCaptionEditing && selectedImageEl && editor.contains(selectedImageEl)) {
      selectedImageEl.setAttribute('data-caption-editing', 'true');
    }
  }, [isCaptionEditing, selectedImageEl]);

  // Embedded block (image, video, divider) selection overlay, alignment, proportional resize & deletion
  const refreshSelectedBlockOverlay = useCallback(() => {
    const editor = editorRef.current;
    if (
      !editor ||
      !selectedBlock ||
      !selectedBlock.el.isConnected ||
      !editor.contains(selectedBlock.el)
    ) {
      setMediaOverlayRect(null);
      return;
    }

    const { type, el } = selectedBlock;
    let targetEl: Element = el;
    let radiusPx = 8;

    if (type === 'image') {
      targetEl = el.querySelector('img') || el;
      const attrs = readImageFigureAttrs(el);
      setImageAttrs(attrs);
      radiusPx = 12;
    } else if (type === 'video') {
      targetEl = el.querySelector('.atlas-video-frame') || el;
      setVideoAttrs(readYouTubeVideoFigureAttrs(el));
      radiusPx = 12;
    } else {
      setDividerStyleAttr(readDividerStyle(el));
      radiusPx = 8;
    }

    const rect = targetEl.getBoundingClientRect();
    const toolbarTop = toolbarRef.current?.getBoundingClientRect().top ?? window.innerHeight;
    const toolbarBottom = toolbarRef.current?.getBoundingClientRect().bottom ?? 56;
    const topClip = window.innerWidth >= 1024 ? toolbarBottom : 56;
    const bottomClip = window.innerWidth >= 1024 ? window.innerHeight : toolbarTop;
    const visible =
      rect.width > 12 && rect.height > 12 && rect.bottom > topClip && rect.top < bottomClip;

    setMediaOverlayRect({
      top: Math.round(rect.top),
      left: Math.round(rect.left),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      radiusPx,
      visible,
    });
  }, [selectedBlock]);

  useLayoutEffect(() => {
    refreshSelectedBlockOverlay();
  }, [selectedBlock, refreshSelectedBlockOverlay]);

  useEffect(() => {
    if (!selectedBlock) {
      setMediaOverlayRect(null);
      return;
    }

    const update = () => {
      window.requestAnimationFrame(refreshSelectedBlockOverlay);
    };

    const handlePointerDownOutside = (e: PointerEvent) => {
      // Never clear selection mid-drag or mid-resize
      if (reorderDragRef.current || mediaResizeDragRef.current) return;
      const target = e.target as Node | null;
      if (!target) return;
      if (captionEditorRef.current?.contains(target)) return;
      if (selectedBlock.el.contains(target)) return;
      if (blockControlsRef.current?.contains(target)) return;
      if (mediaOverlayRef.current?.contains(target)) return;
      if (toolbarRef.current?.contains(target)) return;

      if (isCaptionEditingRef.current && selectedBlock.type === 'image') {
        const changed = writeImageFigureCaption(selectedBlock.el, captionDraftRef.current);
        if (changed) {
          flushPendingTypingSnapshot();
          setSelectedImageMetaTick((v) => v + 1);
          commitSnapshotToHistory();
          commitHtml();
        }
      }

      setSelectedBlock(null);
      setIsImagePanelOpen(false);
      setIsCaptionEditing(false);
      setCaptionDraft('');
      setPlayingVideoEl(null);
    };

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(selectedBlock.el);
    if (editorRef.current) observer?.observe(editorRef.current);

    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    document.addEventListener('pointerdown', handlePointerDownOutside, true);

    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
      document.removeEventListener('pointerdown', handlePointerDownOutside, true);
    };
  }, [
    selectedBlock,
    refreshSelectedBlockOverlay,
    flushPendingTypingSnapshot,
    commitSnapshotToHistory,
    commitHtml,
  ]);

  const openCaptionEditorForImage = useCallback(
    (figure?: HTMLElement | null) => {
      const targetFigure = figure || selectedImageEl;
      if (!targetFigure || !editorRef.current?.contains(targetFigure)) return;
      setSelectedBlock({ type: 'image', el: targetFigure });
      setPlayingVideoEl(null);
      setIsImagePanelOpen(false);
      setCaptionDraft(readImageFigureCaption(targetFigure));
      setIsCaptionEditing(true);
      window.requestAnimationFrame(() => {
        refreshSelectedBlockOverlay();
        const input = captionInputRef.current;
        if (input) {
          input.focus({ preventScroll: true });
          const len = input.value.length;
          input.setSelectionRange(len, len);
          input.style.height = 'auto';
          input.style.height = `${Math.min(120, Math.max(32, input.scrollHeight))}px`;
          captionEditorRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      });
    },
    [selectedImageEl, refreshSelectedBlockOverlay],
  );

  const saveCaptionEdit = useCallback(
    (nextValue?: string) => {
      const targetFigure = selectedImageEl;
      const valueToSave = nextValue !== undefined ? nextValue : captionDraftRef.current;
      if (targetFigure && editorRef.current?.contains(targetFigure)) {
        const changed = writeImageFigureCaption(targetFigure, valueToSave);
        if (changed) {
          flushPendingTypingSnapshot();
          setSelectedImageMetaTick((v) => v + 1);
          commitSnapshotToHistory();
          commitHtml();
        }
      }
      setIsCaptionEditing(false);
      setCaptionDraft('');
      window.requestAnimationFrame(refreshSelectedBlockOverlay);
    },
    [
      selectedImageEl,
      flushPendingTypingSnapshot,
      commitSnapshotToHistory,
      commitHtml,
      refreshSelectedBlockOverlay,
    ],
  );

  const applySelectedImageUpdate = useCallback(
    (patch: Partial<SelectedImageAttrs>, commit = true) => {
      if (!selectedImageEl || !editorRef.current?.contains(selectedImageEl)) return;
      const current = readImageFigureAttrs(selectedImageEl);
      const next: SelectedImageAttrs = {
        align: patch.align ?? current.align,
        width:
          patch.width !== undefined
            ? Math.max(20, Math.min(100, Math.round(patch.width)))
            : current.width,
      };

      if (commit) {
        flushPendingTypingSnapshot();
      }
      selectedImageEl.setAttribute('data-align', next.align);
      selectedImageEl.setAttribute('data-width', String(next.width));
      selectedImageEl.setAttribute('data-radius', 'md');
      selectedImageEl.style.width = `${next.width}%`;
      setImageAttrs(next);
      window.requestAnimationFrame(refreshSelectedBlockOverlay);

      if (commit) {
        commitSnapshotToHistory();
        commitHtml();
      }
    },
    [selectedImageEl, flushPendingTypingSnapshot, refreshSelectedBlockOverlay, commitSnapshotToHistory, commitHtml],
  );

  const applySelectedVideoUpdate = useCallback(
    (patch: { align?: MediaAlign; width?: number }, commit = true) => {
      if (!selectedVideoEl || !editorRef.current?.contains(selectedVideoEl)) return;
      const current = readYouTubeVideoFigureAttrs(selectedVideoEl);
      const next: SelectedVideoAttrs = {
        videoId: current.videoId,
        align: patch.align ?? current.align,
        width:
          patch.width !== undefined
            ? Math.max(30, Math.min(100, Math.round(patch.width)))
            : current.width,
      };

      if (commit) {
        flushPendingTypingSnapshot();
      }
      selectedVideoEl.setAttribute('data-align', next.align);
      selectedVideoEl.setAttribute('data-width', String(next.width));
      selectedVideoEl.style.width = `${next.width}%`;
      setVideoAttrs(next);
      window.requestAnimationFrame(refreshSelectedBlockOverlay);

      if (commit) {
        commitSnapshotToHistory();
        commitHtml();
      }
    },
    [selectedVideoEl, flushPendingTypingSnapshot, refreshSelectedBlockOverlay, commitSnapshotToHistory, commitHtml],
  );

  const applySelectedDividerStyle = useCallback(
    (style: DividerStyle) => {
      if (!selectedDividerEl || !editorRef.current?.contains(selectedDividerEl)) return;
      const nextStyle = normalizeDividerStyle(style);
      flushPendingTypingSnapshot();
      selectedDividerEl.setAttribute('data-divider-style', nextStyle);
      setDividerStyleAttr(nextStyle);
      commitSnapshotToHistory();
      commitHtml();
      window.requestAnimationFrame(refreshSelectedBlockOverlay);
    },
    [selectedDividerEl, flushPendingTypingSnapshot, commitSnapshotToHistory, commitHtml, refreshSelectedBlockOverlay],
  );

  const deleteSelectedBlock = useCallback(() => {
    const editor = editorRef.current;
    const current = selectedBlock;
    if (!editor || !current || !editor.contains(current.el)) return;
    flushPendingTypingSnapshot();

    const { type, el } = current;
    const nextEl = el.nextElementSibling as HTMLElement | null;
    const prevEl = el.previousElementSibling as HTMLElement | null;
    el.remove();

    let caretTarget: HTMLElement | null = null;
    if (editor.children.length === 0 && getCleanNodeText(editor) === '') {
      const p = document.createElement('p');
      p.appendChild(document.createElement('br'));
      editor.appendChild(p);
      caretTarget = p;
    } else {
      ensureImageSurroundingParagraphs(editor);
      if (nextEl && editor.contains(nextEl) && !isAtlasManagedBlock(nextEl)) {
        caretTarget = nextEl;
      } else if (prevEl && editor.contains(prevEl) && !isAtlasManagedBlock(prevEl)) {
        caretTarget = prevEl;
      }
    }

    setSelectedBlock(null);
    setIsImagePanelOpen(false);
    setIsCaptionEditing(false);
    setCaptionDraft('');
    setPlayingVideoEl(null);
    setMediaOverlayRect(null);

    const selection = window.getSelection();
    if (caretTarget && selection) {
      editor.focus({ preventScroll: true });
      if (caretTarget === nextEl) {
        placeCaretAtStart(caretTarget, selection);
      } else {
        placeCaretAtEnd(caretTarget, selection);
      }
    }

    commitSnapshotToHistory();
    commitHtml();
    onNotify?.(
      type === 'image' ? 'Görsel silindi.' : type === 'video' ? 'Video silindi.' : 'Ayırıcı silindi.',
    );
  }, [selectedBlock, flushPendingTypingSnapshot, commitSnapshotToHistory, commitHtml, onNotify]);

  // Delete/Backspace/Enter/Escape keyboard shortcuts when a managed block is selected
  useEffect(() => {
    if (!selectedBlock) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (selectedBlock.type === 'image' && isImagePanelOpen) {
          setIsImagePanelOpen(false);
        } else {
          setSelectedBlock(null);
          setIsImagePanelOpen(false);
          setPlayingVideoEl(null);
        }
      } else if (e.key === 'ArrowUp' && !selectedBlock.el.previousElementSibling) {
        const editor = editorRef.current;
        if (!editor || !editor.contains(selectedBlock.el)) return;
        e.preventDefault();
        flushPendingTypingSnapshot();
        const p = document.createElement('p');
        p.appendChild(document.createElement('br'));
        selectedBlock.el.insertAdjacentElement('beforebegin', p);
        setSelectedBlock(null);
        setIsImagePanelOpen(false);
        setPlayingVideoEl(null);
        setMediaOverlayRect(null);
        editor.focus({ preventScroll: true });
        const sel = window.getSelection();
        placeCaretAtStart(p, sel);
        if (sel && sel.rangeCount > 0) {
          lastEditorRangeRef.current = sel.getRangeAt(0).cloneRange();
        }
        lastObservedSelectionRef.current = captureEditorSelection(editor);
        commitSnapshotToHistory();
        commitHtml();
        window.requestAnimationFrame(() => ensureCaretVisibleAboveToolbar('smooth'));
      } else if (e.key === 'Enter') {
        const editor = editorRef.current;
        if (!editor || !editor.contains(selectedBlock.el)) return;
        e.preventDefault();
        flushPendingTypingSnapshot();

        const nextEl = selectedBlock.el.nextElementSibling as HTMLElement | null;
        let targetParagraph: HTMLElement;
        if (
          nextEl &&
          nextEl.tagName === 'P' &&
          getCleanNodeText(nextEl) === '' &&
          !nextEl.querySelector('img, figure, iframe, hr')
        ) {
          targetParagraph = nextEl;
        } else {
          const p = document.createElement('p');
          p.appendChild(document.createElement('br'));
          selectedBlock.el.insertAdjacentElement('afterend', p);
          targetParagraph = p;
        }

        setSelectedBlock(null);
        setIsImagePanelOpen(false);
        setPlayingVideoEl(null);
        setMediaOverlayRect(null);
        editor.focus({ preventScroll: true });
        const sel = window.getSelection();
        placeCaretAtStart(targetParagraph, sel);
        if (sel && sel.rangeCount > 0) {
          lastEditorRangeRef.current = sel.getRangeAt(0).cloneRange();
        }
        lastObservedSelectionRef.current = captureEditorSelection(editor);
        commitSnapshotToHistory();
        commitHtml();
        window.requestAnimationFrame(() => ensureCaretVisibleAboveToolbar('smooth'));
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || !editorRef.current?.contains(sel.anchorNode)) {
          e.preventDefault();
          deleteSelectedBlock();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    selectedBlock,
    isImagePanelOpen,
    deleteSelectedBlock,
    flushPendingTypingSnapshot,
    commitSnapshotToHistory,
    commitHtml,
    ensureCaretVisibleAboveToolbar,
  ]);

  // Pointer drag resizing for corner handles (images & YouTube videos)
  const startMediaCornerResize = (
    corner: 'nw' | 'ne' | 'sw' | 'se',
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const editor = editorRef.current;
    if (!editor || !selectedBlock || (selectedBlock.type !== 'image' && selectedBlock.type !== 'video')) {
      return;
    }

    const figure = selectedBlock.el;
    const figureRect = figure.getBoundingClientRect();
    const editorWidthPx = Math.max(200, editor.clientWidth || 720);
    const align: MediaAlign =
      selectedBlock.type === 'image'
        ? readImageFigureAttrs(figure).align
        : readYouTubeVideoFigureAttrs(figure).align;
    const minWidthPct = selectedBlock.type === 'video' ? 30 : 20;
    if (isCaptionEditingRef.current) {
      setIsCaptionEditing(false);
    }
    flushPendingTypingSnapshot();

    mediaResizeDragRef.current = {
      blockType: selectedBlock.type,
      figure,
      corner,
      startX: e.clientX,
      startWidthPx: figureRect.width,
      editorWidthPx,
      align,
      minWidthPct,
      moved: false,
    };
  };

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = mediaResizeDragRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      if (Math.abs(dx) > 2) drag.moved = true;

      const isLeftHandle = drag.corner === 'nw' || drag.corner === 'sw';
      let widthDeltaPx = isLeftHandle ? -dx : dx;
      if (drag.align === 'center') {
        widthDeltaPx *= 2;
      }

      const targetWidthPx = Math.max(
        drag.editorWidthPx * (drag.minWidthPct / 100),
        Math.min(drag.editorWidthPx, drag.startWidthPx + widthDeltaPx),
      );
      const nextPct = Math.max(
        drag.minWidthPct,
        Math.min(100, Math.round((targetWidthPx / drag.editorWidthPx) * 100)),
      );

      drag.figure.setAttribute('data-width', String(nextPct));
      drag.figure.style.width = `${nextPct}%`;
      if (drag.blockType === 'image') {
        setImageAttrs((prev) => ({ ...prev, width: nextPct }));
      } else {
        setVideoAttrs((prev) => ({ ...prev, width: nextPct }));
      }
      window.requestAnimationFrame(refreshSelectedBlockOverlay);
    };

    const handlePointerUp = () => {
      const drag = mediaResizeDragRef.current;
      if (!drag) return;
      mediaResizeDragRef.current = null;
      if (drag.moved) {
        commitSnapshotToHistory();
        commitHtml();
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [refreshSelectedBlockOverlay, commitSnapshotToHistory, commitHtml]);

  const insertOrReplaceImageFile = useCallback(
    async (
      file: File,
      targetFigure: HTMLElement | null = null,
      attribution?: ImageAttribution,
    ): Promise<boolean> => {
      const editor = editorRef.current;
      if (!editor) return false;

      const check = validateImageFile(file);
      if (!check.ok) {
        onNotify?.(check.error);
        return false;
      }

      setIsImageProcessing(true);
      try {
        const optimized = await optimizeImageFile(file);
        const imageId = createId('img');
        const stored = await saveImageToStore({
          id: imageId,
          blob: optimized.blob,
          mimeType: optimized.mimeType,
          width: optimized.width,
          height: optimized.height,
          attribution,
        });

        const imgSrc = stored.storedInIdb
          ? stored.objectUrl
          : stored.fallbackDataUrl || stored.objectUrl;

        flushPendingTypingSnapshot();

        if (targetFigure && editor.contains(targetFigure)) {
          const existingImg = targetFigure.querySelector('img');
          const img = existingImg || document.createElement('img');
          img.setAttribute('data-atlas-image-id', imageId);
          img.setAttribute('src', imgSrc);
          img.setAttribute('alt', optimized.alt);
          img.setAttribute('width', String(optimized.width));
          img.setAttribute('height', String(optimized.height));
          img.removeAttribute('data-image-missing');
          if (!existingImg) {
            targetFigure.appendChild(img);
          }
          applyFigureSourceMetadata(targetFigure, attribution);
          setSelectedBlock({ type: 'image', el: targetFigure });
          setPlayingVideoEl(null);
          setSelectedImageMetaTick((v) => v + 1);
          window.requestAnimationFrame(refreshSelectedBlockOverlay);
        } else {
          const editorWidth = Math.max(320, editor.clientWidth || 756);
          const naturalPct = Math.round((optimized.width / editorWidth) * 100);
          const initialWidthPct =
            optimized.width >= editorWidth * 0.85 ? 100 : Math.max(30, Math.min(100, naturalPct));

          const figure = document.createElement('figure');
          figure.className = 'atlas-image-block';
          figure.setAttribute('data-atlas-image', 'true');
          figure.setAttribute('data-align', 'center');
          figure.setAttribute('data-width', String(initialWidthPct));
          figure.setAttribute('data-radius', 'md');
          figure.setAttribute('contenteditable', 'false');
          figure.style.width = `${initialWidthPct}%`;
          applyFigureSourceMetadata(figure, attribution);

          const img = document.createElement('img');
          img.setAttribute('data-atlas-image-id', imageId);
          img.setAttribute('src', imgSrc);
          img.setAttribute('alt', optimized.alt);
          img.setAttribute('width', String(optimized.width));
          img.setAttribute('height', String(optimized.height));
          figure.appendChild(img);

          const rangeToUse =
            savedMediaRangeRef.current &&
            editor.contains(savedMediaRangeRef.current.commonAncestorContainer)
              ? savedMediaRangeRef.current
              : lastEditorRangeRef.current &&
                  editor.contains(lastEditorRangeRef.current.commonAncestorContainer)
                ? lastEditorRangeRef.current
                : null;

          const followingParagraph = insertFigureBlockAtRange(editor, rangeToUse, figure);
          ensureImageSurroundingParagraphs(editor);
          savedMediaRangeRef.current = null;

          const selection = window.getSelection();
          if (selection) {
            editor.focus({ preventScroll: true });
            placeCaretAtStart(followingParagraph, selection);
            if (selection.rangeCount > 0) {
              lastEditorRangeRef.current = selection.getRangeAt(0).cloneRange();
            }
          }
          setSelectedBlock(null);
          setIsImagePanelOpen(false);
          setPlayingVideoEl(null);
          figure.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }

        commitSnapshotToHistory();
        commitHtml();
        return true;
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Görsel eklenirken bir sorun oluştu.',
        );
        return false;
      } finally {
        replacingImageFigureRef.current = null;
        setIsImageProcessing(false);
      }
    },
    [flushPendingTypingSnapshot, refreshSelectedBlockOverlay, commitSnapshotToHistory, commitHtml, onNotify],
  );

  const openCropModalForSelectedImage = useCallback(async () => {
    const editor = editorRef.current;
    const figure = selectedImageEl;
    if (!editor || !figure || !editor.contains(figure)) return;
    const img = figure.querySelector('img');
    if (!img) return;

    const imageId = (img.getAttribute('data-atlas-image-id') || '').trim();
    const record = imageId ? await getImageRecord(imageId) : null;
    const imageSource: Blob | string | null =
      record?.blob instanceof Blob ? record.blob : img.getAttribute('src') || null;

    if (!imageSource) {
      onNotify?.('Görsel kırpma için yüklenemedi.');
      return;
    }

    setColorPicker(null);
    setShowLinkPopover(false);
    setShowVideoPopover(false);
    setDividerPicker(null);
    setLinkPreview(null);
    setSelectedBlock(null);
    setPlayingVideoEl(null);
    setMediaOverlayRect(null);
    setCropTarget({
      figure,
      imageSource,
      imageAlt: img.getAttribute('alt') || 'Not görseli',
      mimeType: record?.mimeType,
    });
  }, [selectedImageEl, onNotify]);

  const handleApplyCrop = useCallback(
    async (result: CroppedImageResult) => {
      const editor = editorRef.current;
      const target = cropTarget;
      if (!editor || !target || !editor.contains(target.figure)) {
        setCropTarget(null);
        return;
      }

      const figure = target.figure;
      const img = figure.querySelector('img');
      if (!img) {
        setCropTarget(null);
        return;
      }

      setIsImageProcessing(true);
      try {
        const existingImageId = (img.getAttribute('data-atlas-image-id') || '').trim();
        const existingRecord = existingImageId ? await getImageRecord(existingImageId) : null;
        const preservedAttribution =
          readFigureSourceMetadata(figure) ?? existingRecord?.attribution;

        const newImageId = createId('img');
        const stored = await saveImageToStore({
          id: newImageId,
          blob: result.blob,
          mimeType: result.mimeType,
          width: result.width,
          height: result.height,
          attribution: preservedAttribution,
        });
        const imgSrc = stored.storedInIdb
          ? stored.objectUrl
          : stored.fallbackDataUrl || stored.objectUrl;

        flushPendingTypingSnapshot();

        img.setAttribute('data-atlas-image-id', newImageId);
        img.setAttribute('src', imgSrc);
        img.setAttribute('width', String(result.width));
        img.setAttribute('height', String(result.height));
        img.removeAttribute('data-image-missing');
        applyFigureSourceMetadata(figure, preservedAttribution);

        // Keep cropped image sharp by preventing upscaling beyond its natural width
        const currentAttrs = readImageFigureAttrs(figure);
        const editorWidth = Math.max(320, editor.clientWidth || 756);
        const maxSharpPct = Math.max(20, Math.min(100, Math.round((result.width / editorWidth) * 100)));
        const nextWidthPct = Math.max(20, Math.min(currentAttrs.width, maxSharpPct));
        figure.setAttribute('data-width', String(nextWidthPct));
        figure.style.width = `${nextWidthPct}%`;

        setCropTarget(null);
        setImageAttrs({ ...currentAttrs, width: nextWidthPct });
        setSelectedBlock({ type: 'image', el: figure });
        setPlayingVideoEl(null);
        setSelectedImageMetaTick((v) => v + 1);
        window.requestAnimationFrame(refreshSelectedBlockOverlay);

        commitSnapshotToHistory();
        commitHtml();
        onNotify?.('Görsel kırpıldı.');
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Görsel kırpılırken bir sorun oluştu.',
        );
      } finally {
        setIsImageProcessing(false);
      }
    },
    [
      cropTarget,
      flushPendingTypingSnapshot,
      refreshSelectedBlockOverlay,
      commitSnapshotToHistory,
      commitHtml,
      onNotify,
    ],
  );

  const captureCurrentInsertRange = useCallback(() => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (
      editor &&
      selection &&
      selection.rangeCount > 0 &&
      editor.contains(selection.getRangeAt(0).commonAncestorContainer)
    ) {
      savedMediaRangeRef.current = selection.getRangeAt(0).cloneRange();
    } else if (
      editor &&
      lastEditorRangeRef.current &&
      editor.contains(lastEditorRangeRef.current.commonAncestorContainer)
    ) {
      savedMediaRangeRef.current = lastEditorRangeRef.current.cloneRange();
    } else {
      savedMediaRangeRef.current = null;
    }
  }, []);

  const openImagePicker = useCallback(
    (replaceTarget: HTMLElement | null = null) => {
      if (!replaceTarget) {
        captureCurrentInsertRange();
      }
      imagePickerPurposeRef.current = 'inline';
      replacingImageFigureRef.current = replaceTarget;
      setColorPicker(null);
      setShowLinkPopover(false);
      setShowVideoPopover(false);
      setDividerPicker(null);
      setLinkPreview(null);
      setImageSourceModal({
        open: true,
        purpose: 'inline',
        mode: replaceTarget ? 'replace' : 'insert',
        targetFigure: replaceTarget,
      });
    },
    [captureCurrentInsertRange],
  );

  const openCoverPicker = useCallback(() => {
    imagePickerPurposeRef.current = 'cover';
    replacingImageFigureRef.current = null;
    setColorPicker(null);
    setShowLinkPopover(false);
    setShowVideoPopover(false);
    setDividerPicker(null);
    setLinkPreview(null);
    setSelectedBlock(null);
    setPlayingVideoEl(null);
    setImageSourceModal({
      open: true,
      purpose: 'cover',
      mode: note.coverImageId ? 'replace' : 'insert',
      targetFigure: null,
    });
  }, [note.coverImageId]);

  // YouTube Video popover open/submit/close
  const closeVideoPopover = useCallback(() => {
    setShowVideoPopover(false);
    setIsEditingVideo(false);
    setVideoError(null);
    editingVideoFigureRef.current = null;
  }, []);

  const openVideoPopover = useCallback(
    (editFigure: HTMLElement | null = null) => {
      if (!editFigure) {
        captureCurrentInsertRange();
        editingVideoFigureRef.current = null;
        setIsEditingVideo(false);
        setVideoUrlInput('');
      } else {
        const attrs = readYouTubeVideoFigureAttrs(editFigure);
        editingVideoFigureRef.current = editFigure;
        setIsEditingVideo(true);
        setVideoUrlInput(attrs.videoId ? buildYouTubeWatchUrl(attrs.videoId) : '');
      }
      setVideoError(null);
      setColorPicker(null);
      setShowLinkPopover(false);
      setDividerPicker(null);
      setLinkPreview(null);
      setShowVideoPopover(true);
    },
    [captureCurrentInsertRange],
  );

  useEffect(() => {
    if (!showVideoPopover) return;
    const timer = window.setTimeout(() => videoUrlInputRef.current?.focus(), 20);
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeVideoPopover();
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [showVideoPopover, closeVideoPopover]);

  const handleInsertOrUpdateVideo = (e: React.FormEvent) => {
    e.preventDefault();
    const editor = editorRef.current;
    if (!editor) return;

    const parsed = parseYouTubeVideoUrl(videoUrlInput);
    if (!parsed.ok) {
      setVideoError(parsed.error);
      videoUrlInputRef.current?.focus();
      return;
    }

    flushPendingTypingSnapshot();
    const editFigure = editingVideoFigureRef.current;

    if (editFigure && editor.contains(editFigure)) {
      editFigure.setAttribute('data-youtube-id', parsed.videoId);
      const iframe = editFigure.querySelector('iframe');
      if (iframe) {
        applyYouTubeIframeAttributes(iframe, parsed.videoId);
      } else {
        const fresh = createYouTubeVideoFigureElement(parsed.videoId);
        editFigure.innerHTML = fresh.innerHTML;
      }
      setPlayingVideoEl(null);
      setSelectedBlock({ type: 'video', el: editFigure });
      setVideoAttrs(readYouTubeVideoFigureAttrs(editFigure));
      window.requestAnimationFrame(refreshSelectedBlockOverlay);
      onNotify?.('YouTube videosu güncellendi.');
    } else {
      const figure = createYouTubeVideoFigureElement(parsed.videoId, 'center', 100);
      const rangeToUse =
        savedMediaRangeRef.current &&
        editor.contains(savedMediaRangeRef.current.commonAncestorContainer)
          ? savedMediaRangeRef.current
          : lastEditorRangeRef.current &&
              editor.contains(lastEditorRangeRef.current.commonAncestorContainer)
            ? lastEditorRangeRef.current
            : null;
      const followingParagraph = insertFigureBlockAtRange(editor, rangeToUse, figure);
      ensureImageSurroundingParagraphs(editor);
      savedMediaRangeRef.current = null;

      const selection = window.getSelection();
      if (selection) {
        editor.focus({ preventScroll: true });
        placeCaretAtStart(followingParagraph, selection);
        if (selection.rangeCount > 0) {
          lastEditorRangeRef.current = selection.getRangeAt(0).cloneRange();
        }
      }
      setSelectedBlock(null);
      setPlayingVideoEl(null);
      figure.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      onNotify?.('YouTube videosu eklendi.');
    }

    commitSnapshotToHistory();
    commitHtml();
    closeVideoPopover();
    setVideoUrlInput('');
  };

  // Horizontal divider popover open/insert/close
  const computeDividerPickerPosition = useCallback((): DividerPickerPosition => {
    const width = Math.min(232, window.innerWidth - 16);
    const toolbarRect = toolbarRef.current?.getBoundingClientRect();
    const btnRect = dividerBtnRef.current?.getBoundingClientRect();

    const left = btnRect
      ? Math.max(8, Math.min(btnRect.left, window.innerWidth - width - 8))
      : Math.max(8, Math.round((window.innerWidth - width) / 2));

    if (window.innerWidth < 1024 && toolbarRect) {
      const bottom = Math.max(8, Math.round(window.innerHeight - toolbarRect.top + 8));
      return { left, bottom, width };
    }

    const top = toolbarRect ? Math.max(60, Math.round(toolbarRect.bottom + 8)) : 112;
    return { left, top, width };
  }, []);

  const toggleDividerPicker = useCallback(() => {
    if (dividerPicker) {
      setDividerPicker(null);
      return;
    }
    captureCurrentInsertRange();
    setColorPicker(null);
    setShowLinkPopover(false);
    setShowVideoPopover(false);
    setLinkPreview(null);
    setDividerPicker(computeDividerPickerPosition());
  }, [dividerPicker, captureCurrentInsertRange, computeDividerPickerPosition]);

  useEffect(() => {
    if (!dividerPicker) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (dividerPopoverRef.current?.contains(target)) return;
      if (dividerBtnRef.current?.contains(target)) return;
      setDividerPicker(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setDividerPicker(null);
      }
    };
    const handleResize = () => {
      setDividerPicker(computeDividerPickerPosition());
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
    };
  }, [dividerPicker, computeDividerPickerPosition]);

  const handleInsertDivider = useCallback(
    (style: DividerStyle) => {
      const editor = editorRef.current;
      if (!editor) return;
      flushPendingTypingSnapshot();

      const divider = createDividerBlockElement(style);
      const rangeToUse =
        savedMediaRangeRef.current &&
        editor.contains(savedMediaRangeRef.current.commonAncestorContainer)
          ? savedMediaRangeRef.current
          : lastEditorRangeRef.current &&
              editor.contains(lastEditorRangeRef.current.commonAncestorContainer)
            ? lastEditorRangeRef.current
            : null;
      const followingParagraph = insertFigureBlockAtRange(editor, rangeToUse, divider);
      ensureImageSurroundingParagraphs(editor);
      savedMediaRangeRef.current = null;

      const selection = window.getSelection();
      if (selection) {
        editor.focus({ preventScroll: true });
        placeCaretAtStart(followingParagraph, selection);
        if (selection.rangeCount > 0) {
          lastEditorRangeRef.current = selection.getRangeAt(0).cloneRange();
        }
      }
      setDividerPicker(null);
      setSelectedBlock(null);
      setPlayingVideoEl(null);
      commitSnapshotToHistory();
      commitHtml();
    },
    [flushPendingTypingSnapshot, commitSnapshotToHistory, commitHtml],
  );

  const prepareCoverFromFile = useCallback(
    async (
      file: File,
      source: CoverImageSource,
      attribution?: ImageAttribution,
    ): Promise<boolean> => {
      const check = validateImageFile(file);
      if (!check.ok) {
        onNotify?.(check.error);
        return false;
      }

      setIsImageProcessing(true);
      try {
        const optimized = await optimizeImageFile(file);
        setImageSourceModal({
          open: false,
          purpose: 'inline',
          mode: 'insert',
          targetFigure: null,
        });
        setCoverEditorTarget({
          imageSource: optimized.blob,
          mimeType: optimized.mimeType,
          width: optimized.width,
          height: optimized.height,
          aspectRatio: normalizeCoverAspectRatio(note.coverAspectRatio),
          positionX: 50,
          positionY: 50,
          scale: 1,
          source,
          attribution,
          isNewSelection: true,
        });
        return true;
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Kapak görseli hazırlanırken bir sorun oluştu.',
        );
        return false;
      } finally {
        setIsImageProcessing(false);
      }
    },
    [note.coverAspectRatio, onNotify],
  );

  const handleImageFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const purpose = imagePickerPurposeRef.current;
    if (!file) {
      replacingImageFigureRef.current = null;
      return;
    }
    if (purpose === 'cover') {
      void prepareCoverFromFile(file, 'device');
      return;
    }
    const target = replacingImageFigureRef.current ?? imageSourceModal.targetFigure;
    setImageSourceModal({ open: false, purpose: 'inline', mode: 'insert', targetFigure: null });
    void insertOrReplaceImageFile(file, target);
  };

  const handlePickDeviceFileFromModal = useCallback(() => {
    imagePickerPurposeRef.current = imageSourceModal.purpose;
    replacingImageFigureRef.current =
      imageSourceModal.purpose === 'inline' ? imageSourceModal.targetFigure : null;
    imageFileInputRef.current?.click();
  }, [imageSourceModal.purpose, imageSourceModal.targetFigure]);

  const handleDropDeviceFileFromModal = useCallback(
    (file: File) => {
      if (imageSourceModal.purpose === 'cover') {
        void prepareCoverFromFile(file, 'device');
        return;
      }
      const target = imageSourceModal.targetFigure;
      setImageSourceModal({ open: false, purpose: 'inline', mode: 'insert', targetFigure: null });
      void insertOrReplaceImageFile(file, target);
    },
    [imageSourceModal.purpose, imageSourceModal.targetFigure, prepareCoverFromFile, insertOrReplaceImageFile],
  );

  const handleSelectExistingImageForCover = useCallback(
    (entry: StoredImageLibraryEntry) => {
      setImageSourceModal({ open: false, purpose: 'inline', mode: 'insert', targetFigure: null });
      setCoverEditorTarget({
        imageSource: entry.record.blob,
        existingImageId: entry.record.id,
        mimeType: entry.record.mimeType,
        width: entry.record.width,
        height: entry.record.height,
        aspectRatio: normalizeCoverAspectRatio(note.coverAspectRatio),
        positionX: 50,
        positionY: 50,
        scale: 1,
        source: 'atlas',
        attribution: entry.record.attribution,
        isNewSelection: true,
      });
    },
    [note.coverAspectRatio],
  );

  const handleSelectStockImage = useCallback(
    async (item: StockImageItem) => {
      const { file, attribution } = await downloadStockImageAsFile(item);
      if (imageSourceModal.purpose === 'cover') {
        await prepareCoverFromFile(file, item.provider, attribution);
        return;
      }
      const target = imageSourceModal.targetFigure;
      const saved = await insertOrReplaceImageFile(file, target, attribution);
      if (saved) {
        setImageSourceModal({ open: false, purpose: 'inline', mode: 'insert', targetFigure: null });
      }
    },
    [imageSourceModal.purpose, imageSourceModal.targetFigure, prepareCoverFromFile, insertOrReplaceImageFile],
  );

  const openCoverPositionEditor = useCallback(async () => {
    if (!note.coverImageId) return;
    const record = await getImageRecord(note.coverImageId);
    const source: Blob | string | null =
      record?.blob instanceof Blob ? record.blob : coverImageUrl;
    if (!source) {
      onNotify?.('Kapak görseli düzenleme için yüklenemedi.');
      return;
    }

    setCoverEditorTarget({
      imageSource: source,
      existingImageId: note.coverImageId,
      mimeType: record?.mimeType,
      width: record?.width,
      height: record?.height,
      aspectRatio: normalizeCoverAspectRatio(note.coverAspectRatio),
      positionX: typeof note.coverPositionX === 'number' ? note.coverPositionX : 50,
      positionY: typeof note.coverPositionY === 'number' ? note.coverPositionY : 50,
      scale: typeof note.coverScale === 'number' ? note.coverScale : 1,
      source: note.coverSource ?? 'device',
      attribution: note.coverAttribution ?? record?.attribution,
      isNewSelection: false,
    });
  }, [
    note.coverImageId,
    note.coverAspectRatio,
    note.coverPositionX,
    note.coverPositionY,
    note.coverScale,
    note.coverSource,
    note.coverAttribution,
    coverImageUrl,
    onNotify,
  ]);

  const handleApplyCoverEditor = useCallback(
    async (value: CoverCropPositionValue) => {
      const target = coverEditorTarget;
      if (!target) return;

      setIsCoverSaving(true);
      try {
        let finalImageId = target.existingImageId;

        if (!finalImageId) {
          if (!(target.imageSource instanceof Blob)) {
            throw new Error('Kapak görseli verisi okunamadı.');
          }
          finalImageId = createId('img');
          await saveImageToStore({
            id: finalImageId,
            blob: target.imageSource,
            mimeType: target.mimeType || target.imageSource.type || 'image/webp',
            width: target.width || 0,
            height: target.height || 0,
            attribution: target.attribution,
          });
        }

        const hadCover = Boolean(note.coverImageId);
        onUpdateNote(note.id, {
          coverImageId: finalImageId,
          coverAspectRatio: value.aspectRatio,
          coverPositionX: value.positionX,
          coverPositionY: value.positionY,
          coverScale: value.scale,
          ...(target.isNewSelection
            ? {
                coverSource: target.source,
                coverAttribution: target.attribution ?? null,
              }
            : {}),
        });
        setCoverEditorTarget(null);
        onNotify?.(
          target.isNewSelection
            ? hadCover
              ? 'Sayfa kapağı değiştirildi.'
              : 'Sayfa kapağı eklendi.'
            : 'Kapak konumu güncellendi.',
        );
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Sayfa kapağı kaydedilemedi.',
        );
      } finally {
        setIsCoverSaving(false);
      }
    },
    [coverEditorTarget, note.id, note.coverImageId, onUpdateNote, onNotify],
  );

  const handleRemoveCover = useCallback(() => {
    if (!note.coverImageId) return;
    onUpdateNote(note.id, {
      coverImageId: null,
      coverAttribution: null,
    });
    onNotify?.('Sayfa kapağı kaldırıldı.');
  }, [note.id, note.coverImageId, onUpdateNote, onNotify]);

  // Two-step Drag-and-Drop Reordering for Managed Blocks (Images, YouTube Videos, Dividers)
  // Step 1: First tap/click selects the block and opens controls.
  // Step 2: While selected, pressing anywhere on the block and dragging > threshold moves it.
  const computeDropTargetForPointer = useCallback(
    (editor: HTMLElement, blockEl: HTMLElement, clientY: number) => {
      const editorRect = editor.getBoundingClientRect();
      const children = Array.from(editor.children);
      const prevEl = blockEl.previousElementSibling;
      const nextEl = blockEl.nextElementSibling;

      const candidates = children.filter((el) => {
        if (el === blockEl) return false;
        if (
          el === nextEl &&
          el === editor.lastElementChild &&
          isEmptyParagraphElement(el)
        ) {
          return false;
        }
        if (
          el === prevEl &&
          isEmptyParagraphElement(el) &&
          isAtlasManagedBlock(el.previousElementSibling)
        ) {
          return false;
        }
        return true;
      });

      let insertBeforeEl: Element | null = null;
      let indicatorTop = editorRect.bottom;

      if (candidates.length === 0) {
        return {
          insertBeforeEl: null,
          indicatorTop: Math.round(editorRect.top),
          indicatorLeft: Math.round(editorRect.left),
          indicatorWidth: Math.round(editorRect.width),
          canDrop: false,
        };
      }

      let found = false;
      for (let i = 0; i < candidates.length; i += 1) {
        const cand = candidates[i];
        const rect = cand.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        if (clientY < midY) {
          insertBeforeEl = cand;
          if (i === 0) {
            indicatorTop = rect.top - 5;
          } else {
            const prevCandRect = candidates[i - 1].getBoundingClientRect();
            indicatorTop = (prevCandRect.bottom + rect.top) / 2;
          }
          found = true;
          break;
        }
      }

      if (!found) {
        insertBeforeEl = null;
        const lastRect = candidates[candidates.length - 1].getBoundingClientRect();
        indicatorTop = lastRect.bottom + 5;
      }

      const isNoOp =
        insertBeforeEl === nextEl ||
        (insertBeforeEl === null &&
          (!nextEl || (nextEl === editor.lastElementChild && isEmptyParagraphElement(nextEl)))) ||
        (insertBeforeEl === prevEl &&
          isEmptyParagraphElement(prevEl) &&
          isAtlasManagedBlock(prevEl?.previousElementSibling));

      const minVisibleTop =
        window.innerWidth >= 1024
          ? (toolbarRef.current?.getBoundingClientRect().bottom ?? 56) + 4
          : 60;
      const maxVisibleTop =
        window.innerWidth >= 1024
          ? window.innerHeight - 12
          : (toolbarRef.current?.getBoundingClientRect().top ?? window.innerHeight) - 8;

      const clampedTop = Math.max(minVisibleTop, Math.min(maxVisibleTop, Math.round(indicatorTop)));

      return {
        insertBeforeEl,
        indicatorTop: clampedTop,
        indicatorLeft: Math.round(editorRect.left),
        indicatorWidth: Math.round(editorRect.width),
        canDrop: !isNoOp,
      };
    },
    [],
  );

  const stopReorderAutoScroll = useCallback(() => {
    if (reorderAutoScrollRafRef.current !== null) {
      window.cancelAnimationFrame(reorderAutoScrollRafRef.current);
      reorderAutoScrollRafRef.current = null;
    }
  }, []);

  const updateActiveBlockDragPosition = useCallback(
    (clientX: number, clientY: number) => {
      const drag = reorderDragRef.current;
      const editor = editorRef.current;
      if (!drag || drag.phase !== 'active' || !editor) return;

      drag.lastX = clientX;
      drag.lastY = clientY;
      const target = computeDropTargetForPointer(editor, drag.blockEl, clientY);
      drag.insertBeforeEl = target.insertBeforeEl;
      drag.canDrop = target.canDrop;

      setDraggingBlockState((prev) =>
        prev
          ? {
              ...prev,
              ghostX: clientX,
              ghostY: clientY,
              indicatorTop: target.indicatorTop,
              indicatorLeft: target.indicatorLeft,
              indicatorWidth: target.indicatorWidth,
              canDrop: target.canDrop,
            }
          : null,
      );
    },
    [computeDropTargetForPointer],
  );

  const beginActiveBlockDrag = useCallback(
    (blockEl: HTMLElement, clientX: number, clientY: number) => {
      const editor = editorRef.current;
      const drag = reorderDragRef.current;
      if (!editor || !drag || !editor.contains(blockEl)) return;

      drag.phase = 'active';
      drag.lastX = clientX;
      drag.lastY = clientY;
      suppressNextClickRef.current = true;
      if (isCaptionEditingRef.current) {
        setIsCaptionEditing(false);
      }

      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(10);
        } catch {
          // Ignore unsupported vibration errors
        }
      }

      blockEl.setAttribute('data-dragging', 'true');
      blockEl.style.opacity = '0.42';
      document.body.style.userSelect = 'none';
      setSelectedBlock(null);
      setIsImagePanelOpen(false);
      setPlayingVideoEl(null);
      setMediaOverlayRect(null);
      setColorPicker(null);
      setShowLinkPopover(false);
      setShowVideoPopover(false);
      setDividerPicker(null);
      setLinkPreview(null);

      const img = drag.blockType === 'image' ? blockEl.querySelector('img') : null;
      const label =
        drag.blockType === 'image'
          ? img?.getAttribute('alt') || 'Görseli taşı'
          : drag.blockType === 'video'
            ? 'Videoyu taşı'
            : 'Ayırıcıyı taşı';
      const target = computeDropTargetForPointer(editor, blockEl, clientY);
      drag.insertBeforeEl = target.insertBeforeEl;
      drag.canDrop = target.canDrop;

      setDraggingBlockState({
        blockType: drag.blockType,
        blockEl,
        previewSrc: img?.getAttribute('src') || '',
        label,
        ghostX: clientX,
        ghostY: clientY,
        indicatorTop: target.indicatorTop,
        indicatorLeft: target.indicatorLeft,
        indicatorWidth: target.indicatorWidth,
        canDrop: target.canDrop,
      });

      stopReorderAutoScroll();
      const stepAutoScroll = () => {
        const current = reorderDragRef.current;
        const ed = editorRef.current;
        if (!current || current.phase !== 'active' || !ed) {
          reorderAutoScrollRafRef.current = null;
          return;
        }
        const topEdge = window.innerWidth >= 1024 ? 128 : 96;
        const bottomEdge =
          window.innerWidth >= 1024
            ? window.innerHeight - 86
            : (toolbarRef.current?.getBoundingClientRect().top ?? window.innerHeight) - 34;

        let scrollDelta = 0;
        if (current.lastY < topEdge) {
          scrollDelta = -Math.max(3, Math.round(((topEdge - current.lastY) / topEdge) * 14));
        } else if (current.lastY > bottomEdge) {
          scrollDelta = Math.max(3, Math.round(((current.lastY - bottomEdge) / 96) * 14));
        }

        if (scrollDelta !== 0) {
          window.scrollBy(0, scrollDelta);
          const refreshed = computeDropTargetForPointer(ed, current.blockEl, current.lastY);
          current.insertBeforeEl = refreshed.insertBeforeEl;
          current.canDrop = refreshed.canDrop;
          setDraggingBlockState((prev) =>
            prev
              ? {
                  ...prev,
                  indicatorTop: refreshed.indicatorTop,
                  indicatorLeft: refreshed.indicatorLeft,
                  indicatorWidth: refreshed.indicatorWidth,
                  canDrop: refreshed.canDrop,
                }
              : null,
          );
        }

        reorderAutoScrollRafRef.current = window.requestAnimationFrame(stepAutoScroll);
      };
      reorderAutoScrollRafRef.current = window.requestAnimationFrame(stepAutoScroll);
    },
    [computeDropTargetForPointer, stopReorderAutoScroll],
  );

  const finishBlockReorderDrag = useCallback(
    (commitMove: boolean) => {
      const drag = reorderDragRef.current;
      if (!drag) return;
      reorderDragRef.current = null;

      stopReorderAutoScroll();

      const wasActive = drag.phase === 'active';
      drag.blockEl.removeAttribute('data-dragging');
      drag.blockEl.style.opacity = '';
      document.body.style.userSelect = '';

      if (wasActive) {
        setDraggingBlockState(null);
        const editor = editorRef.current;
        if (commitMove && editor && editor.contains(drag.blockEl) && drag.canDrop) {
          flushPendingTypingSnapshot();
          const moved = moveEditorBlockToPosition(editor, drag.blockEl, drag.insertBeforeEl);
          if (moved) {
            commitSnapshotToHistory();
            commitHtml();
            setSelectedBlock({ type: drag.blockType, el: drag.blockEl });
            setSelectedImageMetaTick((v) => v + 1);
            onNotify?.(
              drag.blockType === 'image'
                ? 'Görsel konumu güncellendi.'
                : drag.blockType === 'video'
                  ? 'Video konumu güncellendi.'
                  : 'Ayırıcı konumu güncellendi.',
            );
          }
        }
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 120);
      }
    },
    [stopReorderAutoScroll, flushPendingTypingSnapshot, commitSnapshotToHistory, commitHtml, onNotify],
  );

  // Keep latest callbacks in refs so React re-renders during drag NEVER trigger cleanup abort
  const beginActiveBlockDragRef = useRef(beginActiveBlockDrag);
  beginActiveBlockDragRef.current = beginActiveBlockDrag;
  const updateActiveBlockDragPositionRef = useRef(updateActiveBlockDragPosition);
  updateActiveBlockDragPositionRef.current = updateActiveBlockDragPosition;
  const finishBlockReorderDragRef = useRef(finishBlockReorderDrag);
  finishBlockReorderDragRef.current = finishBlockReorderDrag;

  const handleEditorPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (mediaResizeDragRef.current || reorderDragRef.current) return;
    const editor = editorRef.current;
    if (!editor) return;

    const target = e.target as HTMLElement;
    const blockEl = target.closest(ATLAS_MANAGED_BLOCK_SELECTOR) as HTMLElement | null;
    if (!blockEl || !editor.contains(blockEl)) return;

    if (blockEl.parentElement !== editor) {
      ensureImageSurroundingParagraphs(editor);
      if (blockEl.parentElement !== editor) return;
    }

    // Step 1 vs Step 2: Only allow drag if this block is ALREADY selected
    if (selectedBlockRef.current?.el !== blockEl) {
      return;
    }

    // While a selected video is in play mode, let iframe receive taps cleanly
    if (playingVideoElRef.current === blockEl) {
      return;
    }

    const blockType: ManagedBlockType = blockEl.matches('figure.atlas-image-block')
      ? 'image'
      : blockEl.matches('figure.atlas-video-block')
        ? 'video'
        : 'divider';

    reorderDragRef.current = {
      phase: 'pending',
      pointerType: e.pointerType || 'mouse',
      blockType,
      blockEl,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      insertBeforeEl: null,
      canDrop: false,
    };
  };

  const handleEditorDragStart = (e: React.DragEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest(ATLAS_MANAGED_BLOCK_SELECTOR)) {
      e.preventDefault();
    }
  };

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = reorderDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;

      drag.lastX = e.clientX;
      drag.lastY = e.clientY;

      if (drag.phase === 'pending') {
        const threshold = drag.pointerType === 'mouse' ? 6 : 9;
        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) >= threshold) {
          beginActiveBlockDragRef.current(drag.blockEl, e.clientX, e.clientY);
        }
        return;
      }

      if (drag.phase === 'active') {
        updateActiveBlockDragPositionRef.current(e.clientX, e.clientY);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const drag = reorderDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      finishBlockReorderDragRef.current(drag.phase === 'active');
    };

    const handlePointerCancel = (e: PointerEvent) => {
      const drag = reorderDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      finishBlockReorderDragRef.current(false);
    };

    const handleTouchMove = (e: TouchEvent) => {
      const drag = reorderDragRef.current;
      if (!drag || drag.pointerType === 'mouse') return;
      // Prevent Android page scroll on selected block press+drag
      e.preventDefault();
      if (drag.phase === 'active' && e.touches.length > 0) {
        updateActiveBlockDragPositionRef.current(e.touches[0].clientX, e.touches[0].clientY);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    document.addEventListener('touchmove', handleTouchMove, { passive: false });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      document.removeEventListener('touchmove', handleTouchMove);
    };
  }, []);

  useEffect(() => {
    return () => {
      finishBlockReorderDragRef.current(false);
    };
  }, []);

  // Close link preview popover when clicking outside or scrolling
  useEffect(() => {
    if (!linkPreview) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (linkPreviewPopoverRef.current?.contains(target)) return;
      if (linkPreview.anchor.contains(target)) return;
      setLinkPreview(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLinkPreview(null);
      }
    };

    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && linkPreviewPopoverRef.current?.contains(target)) return;
      setLinkPreview(null);
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [linkPreview]);

  const openLinkPopover = () => {
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0 && editorRef.current?.contains(selection.anchorNode)) {
      const existingAnchor = (
        selection.anchorNode instanceof HTMLElement
          ? selection.anchorNode
          : selection.anchorNode?.parentElement
      )?.closest('a') as HTMLAnchorElement | null;
      if (existingAnchor && editorRef.current.contains(existingAnchor)) {
        openEditLinkForAnchor(existingAnchor);
        return;
      }
      savedRangeRef.current = selection.getRangeAt(0).cloneRange();
      setLinkText(selection.toString());
    } else {
      savedRangeRef.current = null;
      setLinkText('');
    }
    editingLinkAnchorRef.current = null;
    setIsEditingLink(false);
    setLinkError(null);
    setLinkUrl('');
    setInternalNoteQuery('');
    setLinkPreview(null);
    setColorPicker(null);
    setShowVideoPopover(false);
    setDividerPicker(null);
    setShowLinkPopover(true);
  };

  const placeCaretAfterNode = (node: Node) => {
    const editor = editorRef.current;
    if (!editor) return;
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    const next = node.nextSibling;
    if (next && next.nodeType === Node.TEXT_NODE) {
      range.setStart(next, 0);
    } else {
      range.setStartAfter(node);
    }
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  };

  const insertAnchorAtSelection = (anchor: HTMLAnchorElement) => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    flushPendingTypingSnapshot();

    const selection = window.getSelection();
    if (
      savedRangeRef.current &&
      selection &&
      editor.contains(savedRangeRef.current.commonAncestorContainer)
    ) {
      selection.removeAllRanges();
      selection.addRange(savedRangeRef.current);
    }

    if (selection && selection.rangeCount > 0 && editor.contains(selection.anchorNode)) {
      const range = selection.getRangeAt(0);
      range.deleteContents();
      range.insertNode(anchor);

      const next = anchor.nextSibling;
      if (next && next.nodeType === Node.TEXT_NODE) {
        range.setStart(next, 0);
      } else {
        const spacer = document.createTextNode('\u00A0');
        anchor.after(spacer);
        range.setStart(spacer, spacer.length);
      }
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    } else {
      editor.appendChild(anchor);
      editor.appendChild(document.createTextNode('\u00A0'));
    }

    savedRangeRef.current = null;
    syncInternalNoteLinks();
    commitSnapshotToHistory();
    commitHtml();
  };

  const handleInsertLink = (e: React.FormEvent) => {
    e.preventDefault();
    const validated = normalizeExternalUrl(linkUrl);
    if (!validated.ok) {
      setLinkError(validated.error);
      externalUrlInputRef.current?.focus();
      return;
    }

    const label = linkText.trim() || validated.url;
    const editingAnchor = editingLinkAnchorRef.current;

    if (editingAnchor && editorRef.current?.contains(editingAnchor)) {
      editorRef.current.focus();
      flushPendingTypingSnapshot();
      editingAnchor.removeAttribute('data-note-id');
      editingAnchor.removeAttribute('data-note-broken');
      editingAnchor.removeAttribute('title');
      editingAnchor.classList.remove('atlas-note-link');
      if (editingAnchor.classList.length === 0) {
        editingAnchor.removeAttribute('class');
      }
      editingAnchor.setAttribute('href', validated.url);
      editingAnchor.setAttribute('target', '_blank');
      editingAnchor.setAttribute('rel', 'noopener noreferrer');
      editingAnchor.textContent = label;
      placeCaretAfterNode(editingAnchor);
      syncInternalNoteLinks();
      commitSnapshotToHistory();
      commitHtml();
    } else {
      const anchor = document.createElement('a');
      anchor.setAttribute('href', validated.url);
      anchor.setAttribute('target', '_blank');
      anchor.setAttribute('rel', 'noopener noreferrer');
      anchor.textContent = label;
      insertAnchorAtSelection(anchor);
    }

    closeLinkPopover();
    setLinkUrl('');
    setLinkText('');
  };

  const handleInsertInternalLink = (targetNote: Note) => {
    const label = linkText.trim() || targetNote.title.trim() || 'Başlıksız Sayfa';
    const editingAnchor = editingLinkAnchorRef.current;

    if (editingAnchor && editorRef.current?.contains(editingAnchor)) {
      editorRef.current.focus();
      flushPendingTypingSnapshot();
      editingAnchor.className = 'atlas-note-link';
      editingAnchor.setAttribute('data-note-id', targetNote.id);
      editingAnchor.setAttribute('href', `#atlas-note:${targetNote.id}`);
      editingAnchor.removeAttribute('target');
      editingAnchor.removeAttribute('rel');
      editingAnchor.textContent = label;
      placeCaretAfterNode(editingAnchor);
      syncInternalNoteLinks();
      commitSnapshotToHistory();
      commitHtml();
    } else {
      const anchor = document.createElement('a');
      anchor.className = 'atlas-note-link';
      anchor.setAttribute('data-note-id', targetNote.id);
      anchor.setAttribute('href', `#atlas-note:${targetNote.id}`);
      anchor.textContent = label;
      insertAnchorAtSelection(anchor);
    }

    closeLinkPopover();
    setLinkUrl('');
    setLinkText('');
    setInternalNoteQuery('');
  };

  const linkableNotes = useMemo(() => {
    const q = internalNoteQuery.trim().toLowerCase();
    const candidates = allNotes.filter((n) => {
      if (n.id === note.id) return false;
      if (!q) return true;
      const displayTitle = (n.title || 'Başlıksız Sayfa').toLowerCase();
      return displayTitle.includes(q);
    });

    const sorted = [...candidates].sort((a, b) => {
      if (q) {
        const aStarts = (a.title || 'Başlıksız Sayfa').toLowerCase().startsWith(q);
        const bStarts = (b.title || 'Başlıksız Sayfa').toLowerCase().startsWith(q);
        if (aStarts !== bStarts) return aStarts ? -1 : 1;
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

    return sorted.map((n) => {
      const trail = getFolderPath(n.folderId, folders);
      const leafFolder = n.folderId ? folderMap.get(n.folderId) : undefined;
      return {
        note: n,
        folderPath: trail.length > 0 ? trail.map((f) => f.name).join(' / ') : 'Genel',
        folderIconClass: getFolderIconClass(leafFolder?.color),
      };
    });
  }, [allNotes, note.id, internalNoteQuery, folders, folderMap]);

  const handleEditorMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    isTouchInteractionRef.current = false;
    const target = e.target as HTMLElement;
    const checkBoxWrapper = target.closest('.atlas-check-box');
    const isCheckboxInput =
      target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'checkbox';
    const managedBlock = target.closest(ATLAS_MANAGED_BLOCK_SELECTOR) as HTMLElement | null;

    if (checkBoxWrapper || isCheckboxInput || managedBlock) {
      mouseDragSelectRef.current = null;
      // Prevent contentEditable from placing a text caret inside checkbox or managed block wrapper
      e.preventDefault();
      return;
    }

    if (isDesktopViewport && canEditCanvas && e.button === 0) {
      mouseDragSelectRef.current = { active: true, startX: e.clientX, startY: e.clientY };
    } else {
      mouseDragSelectRef.current = null;
    }
  };

  const handleEditorMouseOver = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isTouchInteractionRef.current) return;
    const anchor = (e.target as HTMLElement).closest('a') as HTMLAnchorElement | null;
    if (!anchor || !editorRef.current?.contains(anchor)) return;

    if (hoverCloseTimerRef.current) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }

    if (hoveredAnchorRef.current === anchor && linkPreview?.anchor === anchor) {
      return;
    }

    if (hoverOpenTimerRef.current) {
      window.clearTimeout(hoverOpenTimerRef.current);
    }
    hoveredAnchorRef.current = anchor;
    hoverOpenTimerRef.current = window.setTimeout(() => {
      hoverOpenTimerRef.current = null;
      if (editorRef.current?.contains(anchor)) {
        setLinkPreview(computeLinkPreview(anchor));
      }
    }, 950);
  };

  const handleEditorMouseOut = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isTouchInteractionRef.current) return;
    const anchor = (e.target as HTMLElement).closest('a') as HTMLAnchorElement | null;
    if (!anchor) return;
    const related = e.relatedTarget as Node | null;
    if (related && anchor.contains(related)) return;
    if (related && linkPreviewPopoverRef.current?.contains(related)) {
      if (hoverOpenTimerRef.current) {
        window.clearTimeout(hoverOpenTimerRef.current);
        hoverOpenTimerRef.current = null;
      }
      return;
    }

    if (hoverOpenTimerRef.current) {
      window.clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    hoveredAnchorRef.current = null;

    if (linkPreview?.anchor === anchor) {
      if (hoverCloseTimerRef.current) window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = window.setTimeout(() => {
        hoverCloseTimerRef.current = null;
        setLinkPreview(null);
      }, 220);
    }
  };

  const handleEditorTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    isTouchInteractionRef.current = true;
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (e.touches.length !== 1) {
      longPressStartRef.current = null;
      return;
    }

    const anchor = (e.target as HTMLElement).closest('a') as HTMLAnchorElement | null;
    if (!anchor || !editorRef.current?.contains(anchor)) {
      longPressStartRef.current = null;
      return;
    }

    const touch = e.touches[0];
    longPressStartRef.current = { x: touch.clientX, y: touch.clientY, anchor };
    suppressNextClickRef.current = false;

    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      suppressNextClickRef.current = true;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) {
        sel.removeAllRanges();
      }
      if (editorRef.current?.contains(anchor)) {
        setLinkPreview(computeLinkPreview(anchor));
      }
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 800);
    }, 550);
  };

  const handleEditorTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!longPressStartRef.current || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dist = Math.hypot(
      touch.clientX - longPressStartRef.current.x,
      touch.clientY - longPressStartRef.current.y,
    );
    if (dist > 10) {
      if (longPressTimerRef.current) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      longPressStartRef.current = null;
    }
  };

  const handleEditorTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
    if (suppressNextClickRef.current) {
      e.preventDefault();
    }
  };

  const handleEditorContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const anchor = target.closest('a');
    const managedBlock = target.closest(ATLAS_MANAGED_BLOCK_SELECTOR);
    if ((anchor && isTouchInteractionRef.current) || (managedBlock && isTouchInteractionRef.current)) {
      e.preventDefault();
    }
  };

  const focusEditableBlockNearTap = useCallback(
    (clientY: number) => {
      const editor = editorRef.current;
      if (!editor) return;

      let changed = ensureImageSurroundingParagraphs(editor);

      // Allow tapping above a leading managed block (when no paragraph sits above it) to write text before it
      const firstChild = editor.firstElementChild as HTMLElement | null;
      if (
        firstChild &&
        isAtlasManagedBlock(firstChild) &&
        clientY < firstChild.getBoundingClientRect().top + 4
      ) {
        const p = document.createElement('p');
        p.appendChild(document.createElement('br'));
        editor.insertBefore(p, firstChild);
        const selection = window.getSelection();
        editor.focus({ preventScroll: true });
        if (selection) {
          placeCaretAtStart(p, selection);
          if (selection.rangeCount > 0) {
            lastEditorRangeRef.current = selection.getRangeAt(0).cloneRange();
          }
        }
        lastObservedSelectionRef.current = captureEditorSelection(editor);
        commitSnapshotToHistory();
        commitHtml();
        window.setTimeout(() => ensureCaretVisibleAboveToolbar('smooth'), 160);
        return;
      }

      const blocks = Array.from(editor.children).filter(
        (el): el is HTMLElement => el instanceof HTMLElement && !isAtlasManagedBlock(el),
      );
      if (blocks.length === 0) return;

      let targetBlock: HTMLElement = blocks[blocks.length - 1];
      for (const block of blocks) {
        const rect = block.getBoundingClientRect();
        if (clientY <= rect.bottom + 8) {
          targetBlock = block;
          break;
        }
      }

      const selection = window.getSelection();
      editor.focus({ preventScroll: true });
      if (selection) {
        if (getCleanNodeText(targetBlock) === '') {
          placeCaretAtStart(targetBlock, selection);
        } else {
          placeCaretAtEnd(targetBlock, selection);
        }
        if (selection.rangeCount > 0) {
          lastEditorRangeRef.current = selection.getRangeAt(0).cloneRange();
        }
      }
      lastObservedSelectionRef.current = captureEditorSelection(editor);
      if (changed) {
        commitSnapshotToHistory();
        commitHtml();
      }
      window.setTimeout(() => ensureCaretVisibleAboveToolbar('smooth'), 160);
    },
    [commitHtml, commitSnapshotToHistory, ensureCaretVisibleAboveToolbar],
  );

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    const editor = editorRef.current;
    const target = e.target as HTMLElement;

    // 1. Checkboxes always toggle cleanly (even in mobile Reading mode without opening keyboard)
    const checkBoxWrapper = target.closest('.atlas-check-box');
    const isCheckboxInput =
      target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'checkbox';

    if (isCheckboxInput || checkBoxWrapper) {
      const checkbox = isCheckboxInput
        ? (target as HTMLInputElement)
        : checkBoxWrapper?.querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (checkbox) {
        flushPendingTypingSnapshot();
        if (!isCheckboxInput) {
          checkbox.checked = !checkbox.checked;
        }
        const li = checkbox.closest('li');
        if (li) {
          li.setAttribute('data-checked', checkbox.checked ? 'true' : 'false');
        }
        if (checkbox.checked) {
          checkbox.setAttribute('checked', 'checked');
        } else {
          checkbox.removeAttribute('checked');
        }
        const selection = window.getSelection();
        if (selection && checkBoxWrapper && selection.anchorNode && checkBoxWrapper.contains(selection.anchorNode)) {
          selection.removeAllRanges();
        }
        commitSnapshotToHistory();
        commitHtml();
      }
      return;
    }

    // 2. Links always navigate cleanly (even in mobile Reading mode without opening keyboard)
    const anchor = target.closest('a') as HTMLAnchorElement | null;
    if (anchor && editor?.contains(anchor)) {
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) {
        return;
      }

      const internalNoteId = (anchor.getAttribute('data-note-id') || '').trim();
      if (internalNoteId) {
        e.preventDefault();
        const targetNote = noteMap.get(internalNoteId);
        if (targetNote) {
          setLinkPreview(null);
          editor.blur();
          onOpenNote(targetNote.id);
        } else {
          setLinkPreview(computeLinkPreview(anchor));
          onNotify?.('Hedef sayfa artık bulunamıyor. İlgili not silinmiş olabilir.');
        }
        return;
      }

      const rawHref = anchor.getAttribute('href') || anchor.href || '';
      if (rawHref) {
        e.preventDefault();
        setLinkPreview(null);
        openExternalUrlSafely(rawHref);
      }
      return;
    }

    const managedBlock = target.closest(ATLAS_MANAGED_BLOCK_SELECTOR) as HTMLElement | null;

    // 3. Mobile Reading Mode -> Video plays cleanly without keyboard; tapping text/blocks enters Editing Mode
    if (!canEditCanvas && editor) {
      if (managedBlock && editor.contains(managedBlock) && managedBlock.matches('figure.atlas-video-block')) {
        e.preventDefault();
        setPlayingVideoEl((prev) => (prev === managedBlock ? null : managedBlock));
        return;
      }

      // Synchronously enable contentEditable inside user tap gesture so Android Firefox/Chrome opens keyboard
      editor.contentEditable = 'true';
      setIsMobileEditing(true);

      if (managedBlock && editor.contains(managedBlock)) {
        e.preventDefault();
        if (managedBlock.matches('figure.atlas-image-block')) {
          setImageAttrs(readImageFigureAttrs(managedBlock));
          setPlayingVideoEl(null);
          setIsImagePanelOpen(false);
          setSelectedBlock({ type: 'image', el: managedBlock });
          if (target.closest('figcaption.atlas-image-caption')) {
            openCaptionEditorForImage(managedBlock);
          } else {
            setIsCaptionEditing(false);
          }
        } else {
          setIsImagePanelOpen(false);
          setIsCaptionEditing(false);
          setDividerStyleAttr(readDividerStyle(managedBlock));
          setPlayingVideoEl(null);
          setSelectedBlock({ type: 'divider', el: managedBlock });
        }
        return;
      }

      let tappedRange: Range | null = null;
      const docWithCaret = document as Document & {
        caretRangeFromPoint?: (x: number, y: number) => Range | null;
        caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
      };
      if (typeof docWithCaret.caretRangeFromPoint === 'function') {
        tappedRange = docWithCaret.caretRangeFromPoint(e.clientX, e.clientY);
      } else if (typeof docWithCaret.caretPositionFromPoint === 'function') {
        const pos = docWithCaret.caretPositionFromPoint(e.clientX, e.clientY);
        if (pos?.offsetNode) {
          tappedRange = document.createRange();
          const maxOffset =
            pos.offsetNode.nodeType === Node.TEXT_NODE
              ? (pos.offsetNode.textContent?.length ?? 0)
              : pos.offsetNode.childNodes.length;
          tappedRange.setStart(pos.offsetNode, Math.min(pos.offset, maxOffset));
          tappedRange.collapse(true);
        }
      }

      const rangeNode = tappedRange?.startContainer ?? null;
      const rangeEl = rangeNode instanceof HTMLElement ? rangeNode : rangeNode?.parentElement ?? null;
      const rangeValidInText =
        tappedRange &&
        rangeNode &&
        editor.contains(rangeNode) &&
        rangeNode !== editor &&
        !rangeEl?.closest(ATLAS_MANAGED_BLOCK_SELECTOR) &&
        !rangeEl?.closest('.atlas-check-box');

      if (rangeValidInText && tappedRange) {
        editor.focus({ preventScroll: true });
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(tappedRange);
        }
        lastEditorRangeRef.current = tappedRange.cloneRange();
        lastObservedSelectionRef.current = captureEditorSelection(editor);
        window.setTimeout(() => ensureCaretVisibleAboveToolbar('smooth'), 180);
      } else {
        focusEditableBlockNearTap(e.clientY);
      }
      return;
    }

    if (managedBlock && editor?.contains(managedBlock)) {
      e.preventDefault();
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0) {
        selection.removeAllRanges();
      }
      setColorPicker(null);
      setLinkPreview(null);
      setShowLinkPopover(false);
      setShowVideoPopover(false);
      setDividerPicker(null);

      const blockType: ManagedBlockType = managedBlock.matches('figure.atlas-image-block')
        ? 'image'
        : managedBlock.matches('figure.atlas-video-block')
          ? 'video'
          : 'divider';

      if (blockType === 'image') {
        setImageAttrs(readImageFigureAttrs(managedBlock));
        setPlayingVideoEl(null);
        if (selectedBlockRef.current?.el !== managedBlock) {
          setIsImagePanelOpen(false);
        }
        setSelectedBlock({ type: 'image', el: managedBlock });
        if (target.closest('figcaption.atlas-image-caption')) {
          openCaptionEditorForImage(managedBlock);
        } else if (selectedBlockRef.current?.el !== managedBlock) {
          setIsCaptionEditing(false);
        }
      } else if (blockType === 'video') {
        setIsImagePanelOpen(false);
        setIsCaptionEditing(false);
        setVideoAttrs(readYouTubeVideoFigureAttrs(managedBlock));
        if (selectedBlockRef.current?.el === managedBlock && playingVideoElRef.current !== managedBlock) {
          // 2nd tap without dragging activates interactive playback
          setPlayingVideoEl(managedBlock);
        } else if (playingVideoElRef.current !== managedBlock) {
          setPlayingVideoEl(null);
        }
        setSelectedBlock({ type: 'video', el: managedBlock });
      } else {
        setIsImagePanelOpen(false);
        setIsCaptionEditing(false);
        setDividerStyleAttr(readDividerStyle(managedBlock));
        setPlayingVideoEl(null);
        setSelectedBlock({ type: 'divider', el: managedBlock });
      }
      return;
    }

    const hadSelectedBlock = Boolean(selectedBlock);
    if (hadSelectedBlock) {
      if (isCaptionEditingRef.current && selectedBlock?.type === 'image') {
        saveCaptionEdit();
      } else {
        setIsCaptionEditing(false);
      }
      setSelectedBlock(null);
      setIsImagePanelOpen(false);
      setPlayingVideoEl(null);
    }

    // Ensure mobile & desktop taps below or around a managed block reliably place an editable caret
    if (editor && editor.querySelector(ATLAS_MANAGED_BLOCK_SELECTOR)) {
      const selection = window.getSelection();
      const anchorNode = selection?.anchorNode ?? null;
      const anchorEl =
        anchorNode instanceof HTMLElement ? anchorNode : anchorNode?.parentElement ?? null;
      const caretMissingOrRoot =
        !selection ||
        selection.rangeCount === 0 ||
        !anchorNode ||
        !editor.contains(anchorNode) ||
        anchorNode === editor ||
        Boolean(anchorEl?.closest(ATLAS_MANAGED_BLOCK_SELECTOR));

      const tappedEditorWhitespace = target === editor;
      const firstChild = editor.firstElementChild as HTMLElement | null;
      const tappedAboveLeadingBlock = Boolean(
        firstChild &&
          isAtlasManagedBlock(firstChild) &&
          e.clientY < firstChild.getBoundingClientRect().top + 4,
      );
      const lastManagedBlock = Array.from(
        editor.querySelectorAll<HTMLElement>(ATLAS_MANAGED_BLOCK_SELECTOR),
      ).pop();
      const tappedBelowLastBlock = Boolean(
        lastManagedBlock && e.clientY >= lastManagedBlock.getBoundingClientRect().bottom - 2,
      );

      if (
        caretMissingOrRoot ||
        tappedEditorWhitespace ||
        tappedAboveLeadingBlock ||
        (hadSelectedBlock && tappedBelowLastBlock)
      ) {
        focusEditableBlockNearTap(e.clientY);
      }
    }
  };

  // Desktop-only double-click mini formatting popup helpers
  const readInlinePopupFormatFlags = useCallback((range: Range | null) => {
    const editor = editorRef.current;
    const styles = editor && range ? getSelectionInlineStyles(editor, range) : { color: null, backgroundColor: null };
    let bold = false;
    let italic = false;
    let strikethrough = false;
    try {
      bold = document.queryCommandState('bold');
      italic = document.queryCommandState('italic');
      strikethrough = document.queryCommandState('strikeThrough');
    } catch {
      // Ignore queryCommandState failure on unsupported ranges
    }
    return {
      bold,
      italic,
      strikethrough,
      hasTextColor: Boolean(styles.color),
      hasHighlightColor: Boolean(styles.backgroundColor),
    };
  }, []);

  const getSelectionBoundingRect = (range: Range): DOMRect | null => {
    const rects = range.getClientRects();
    for (let i = 0; i < rects.length; i++) {
      if (rects[i].width > 0 || rects[i].height > 0) {
        // Compute tight bounding box across all non-empty line rects
        let top = rects[i].top;
        let bottom = rects[i].bottom;
        let left = rects[i].left;
        let right = rects[i].right;
        for (let j = i + 1; j < rects.length; j++) {
          if (rects[j].width === 0 && rects[j].height === 0) continue;
          top = Math.min(top, rects[j].top);
          bottom = Math.max(bottom, rects[j].bottom);
          left = Math.min(left, rects[j].left);
          right = Math.max(right, rects[j].right);
        }
        return new DOMRect(left, top, right - left, bottom - top);
      }
    }
    const bound = range.getBoundingClientRect();
    return bound.width > 0 || bound.height > 0 ? bound : null;
  };

  const computeInlinePopupPosition = (rect: DOMRect, width = 264, height = 40) => {
    const minTop = 64;
    const maxTop = Math.max(minTop, window.innerHeight - height - 12);
    const gap = 10;
    const left = Math.max(
      12,
      Math.min(Math.round(rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 12),
    );
    let top = Math.round(rect.top - height - gap);
    if (top < minTop) {
      top = Math.round(rect.bottom + gap);
    }
    top = Math.max(minTop, Math.min(maxTop, top));
    return { left, top };
  };

  const openInlinePopupFromSelection = useCallback(() => {
    if (!isDesktopViewport || !canEditCanvas) return;
    if (reorderDragRef.current || mediaResizeDragRef.current || isTouchInteractionRef.current) return;
    const editor = editorRef.current;
    if (!editor) return;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    if (
      !editor.contains(range.commonAncestorContainer) ||
      !editor.contains(range.startContainer) ||
      !editor.contains(range.endContainer)
    ) {
      return;
    }
    if (!selection.toString().trim()) return;

    const startEl =
      range.startContainer instanceof HTMLElement
        ? range.startContainer
        : range.startContainer.parentElement;
    const endEl =
      range.endContainer instanceof HTMLElement
        ? range.endContainer
        : range.endContainer.parentElement;
    if (startEl?.closest('.atlas-check-box') && endEl?.closest('.atlas-check-box')) {
      return;
    }

    const rect = getSelectionBoundingRect(range);
    if (!rect) return;

    const cloned = range.cloneRange();
    inlinePopupRangeRef.current = cloned;
    lastEditorRangeRef.current = cloned;
    syncActiveStylesFromRange(cloned);
    const pos = computeInlinePopupPosition(rect);
    const flags = readInlinePopupFormatFlags(cloned);
    setInlineFormattingPopup({
      left: pos.left,
      top: pos.top,
      ...flags,
    });
  }, [isDesktopViewport, canEditCanvas, syncActiveStylesFromRange, readInlinePopupFormatFlags]);

  const handleEditorDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDesktopViewport || !canEditCanvas) return;
    const editor = editorRef.current;
    const target = e.target as HTMLElement | null;
    if (!editor || !target || !editor.contains(target)) return;
    if (
      target.closest(ATLAS_MANAGED_BLOCK_SELECTOR) ||
      target.closest('.atlas-check-box') ||
      target.tagName === 'INPUT'
    ) {
      return;
    }

    window.requestAnimationFrame(() => {
      openInlinePopupFromSelection();
    });
  };

  useEffect(() => {
    if (!isDesktopViewport || !canEditCanvas) {
      mouseDragSelectRef.current = null;
      return;
    }

    const handleWindowMouseUp = (e: MouseEvent) => {
      const dragMeta = mouseDragSelectRef.current;
      mouseDragSelectRef.current = null;
      if (!dragMeta?.active || e.button !== 0) return;

      window.requestAnimationFrame(() => {
        openInlinePopupFromSelection();
      });
    };

    const handleWindowBlur = () => {
      mouseDragSelectRef.current = null;
    };

    window.addEventListener('mouseup', handleWindowMouseUp);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('mouseup', handleWindowMouseUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [isDesktopViewport, canEditCanvas, openInlinePopupFromSelection]);

  const restoreInlinePopupSelection = useCallback((): Range | null => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection) return null;

    if (
      selection.rangeCount > 0 &&
      !selection.isCollapsed &&
      editor.contains(selection.getRangeAt(0).commonAncestorContainer)
    ) {
      const current = selection.getRangeAt(0).cloneRange();
      inlinePopupRangeRef.current = current;
      return current;
    }

    const saved = inlinePopupRangeRef.current;
    if (saved && editor.contains(saved.commonAncestorContainer)) {
      selection.removeAllRanges();
      selection.addRange(saved);
      return saved.cloneRange();
    }

    return null;
  }, []);

  const applyInlinePopupCommand = useCallback(
    (command: 'bold' | 'italic' | 'strikeThrough') => {
      const editor = editorRef.current;
      if (!editor) return;
      editor.focus({ preventScroll: true });
      const activeRange = restoreInlinePopupSelection();
      if (!activeRange) {
        setInlineFormattingPopup(null);
        return;
      }

      flushPendingTypingSnapshot();
      document.execCommand(command, false);

      const selection = window.getSelection();
      let updatedRange: Range | null = activeRange;
      if (selection && selection.rangeCount > 0 && editor.contains(selection.getRangeAt(0).commonAncestorContainer)) {
        updatedRange = selection.getRangeAt(0).cloneRange();
      }
      inlinePopupRangeRef.current = updatedRange;
      lastEditorRangeRef.current = updatedRange;
      lastObservedSelectionRef.current = captureEditorSelection(editor);
      syncActiveStylesFromRange(updatedRange);
      const flags = readInlinePopupFormatFlags(updatedRange);
      setInlineFormattingPopup((prev) => (prev ? { ...prev, ...flags } : null));
      commitSnapshotToHistory();
      commitHtml();
    },
    [
      commitHtml,
      commitSnapshotToHistory,
      flushPendingTypingSnapshot,
      readInlinePopupFormatFlags,
      restoreInlinePopupSelection,
      syncActiveStylesFromRange,
    ],
  );

  const applyInlinePopupClearFormatting = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus({ preventScroll: true });
    let workingRange = restoreInlinePopupSelection();
    if (!workingRange) {
      setInlineFormattingPopup(null);
      return;
    }

    flushPendingTypingSnapshot();

    const colorRes = applyInlineStyleToRange(editor, workingRange, 'color', null);
    if (colorRes.range) {
      workingRange = colorRes.range;
    }
    const bgRes = applyInlineStyleToRange(editor, workingRange, 'backgroundColor', null);
    if (bgRes.range) {
      workingRange = bgRes.range;
    }

    const selection = window.getSelection();
    if (selection && editor.contains(workingRange.commonAncestorContainer)) {
      selection.removeAllRanges();
      selection.addRange(workingRange);
    }

    document.execCommand('removeFormat', false);

    if (selection && selection.rangeCount > 0 && editor.contains(selection.getRangeAt(0).commonAncestorContainer)) {
      workingRange = selection.getRangeAt(0).cloneRange();
    }

    inlinePopupRangeRef.current = workingRange;
    lastEditorRangeRef.current = workingRange;
    lastObservedSelectionRef.current = captureEditorSelection(editor);
    syncActiveStylesFromRange(workingRange);
    const flags = readInlinePopupFormatFlags(workingRange);
    setInlineFormattingPopup((prev) => (prev ? { ...prev, ...flags } : null));
    commitSnapshotToHistory();
    commitHtml();
  }, [
    commitHtml,
    commitSnapshotToHistory,
    flushPendingTypingSnapshot,
    readInlinePopupFormatFlags,
    restoreInlinePopupSelection,
    syncActiveStylesFromRange,
  ]);

  const handleInlinePopupAddLink = useCallback(() => {
    restoreInlinePopupSelection();
    setInlineFormattingPopup(null);
    openLinkPopover();
  }, [restoreInlinePopupSelection]);

  // Keep desktop mini formatting popup inside viewport bounds & close cleanly on outside click / Escape / scroll / collapsed selection
  useLayoutEffect(() => {
    if (!inlineFormattingPopup || !inlinePopupRef.current || !inlinePopupRangeRef.current) return;
    const rect = getSelectionBoundingRect(inlinePopupRangeRef.current);
    const popupBox = inlinePopupRef.current.getBoundingClientRect();
    if (!rect || popupBox.width === 0) return;

    const refined = computeInlinePopupPosition(rect, popupBox.width, popupBox.height);
    if (
      Math.abs(refined.left - inlineFormattingPopup.left) > 1 ||
      Math.abs(refined.top - inlineFormattingPopup.top) > 1
    ) {
      setInlineFormattingPopup((prev) =>
        prev ? { ...prev, left: refined.left, top: refined.top } : null,
      );
    }
  }, [inlineFormattingPopup]);

  useEffect(() => {
    if (!inlineFormattingPopup) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (inlinePopupRef.current?.contains(target)) return;
      if (colorPickerPopoverRef.current?.contains(target)) return;
      setInlineFormattingPopup(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (colorPicker) return;
        e.preventDefault();
        setInlineFormattingPopup(null);
      }
    };

    const handleViewportChange = () => {
      setInlineFormattingPopup(null);
    };

    const handleSelectionChange = () => {
      const activeEl = document.activeElement;
      if (
        activeEl &&
        (inlinePopupRef.current?.contains(activeEl) || colorPickerPopoverRef.current?.contains(activeEl))
      ) {
        return;
      }
      const editor = editorRef.current;
      const selection = window.getSelection();
      if (!editor || !selection || selection.rangeCount === 0 || selection.isCollapsed) {
        setInlineFormattingPopup(null);
        return;
      }
      const range = selection.getRangeAt(0);
      if (!editor.contains(range.commonAncestorContainer) || !selection.toString().trim()) {
        setInlineFormattingPopup(null);
        return;
      }
      const cloned = range.cloneRange();
      inlinePopupRangeRef.current = cloned;
      const flags = readInlinePopupFormatFlags(cloned);
      setInlineFormattingPopup((prev) => (prev ? { ...prev, ...flags } : null));
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleViewportChange, true);
    window.addEventListener('resize', handleViewportChange);
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('resize', handleViewportChange);
      document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, [colorPicker, inlineFormattingPopup, readInlinePopupFormatFlags]);

  const handleEditorPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const files = Array.from(e.clipboardData?.files || []);
    const imageFile = files.find((f) => validateImageFile(f).ok);
    if (imageFile) {
      e.preventDefault();
      const selection = window.getSelection();
      if (
        editorRef.current &&
        selection &&
        selection.rangeCount > 0 &&
        editorRef.current.contains(selection.getRangeAt(0).commonAncestorContainer)
      ) {
        savedMediaRangeRef.current = selection.getRangeAt(0).cloneRange();
      }
      void insertOrReplaceImageFile(imageFile, null);
    }
  };

  const handleEditorDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length === 0) return;
    const imageFile = files.find((f) => validateImageFile(f).ok);
    e.preventDefault();
    if (!imageFile) {
      onNotify?.('Yalnızca JPG, JPEG, PNG ve WebP formatındaki görseller desteklenir.');
      return;
    }
    void insertOrReplaceImageFile(imageFile, null);
  };

  const handleEditorBeforeInput = (e: React.FormEvent<HTMLDivElement>) => {
    const inputType = (e.nativeEvent as InputEvent).inputType;
    if (inputType === 'historyUndo') {
      e.preventDefault();
      handleUndo();
    } else if (inputType === 'historyRedo') {
      e.preventDefault();
      handleRedo();
    }
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const editor = editorRef.current;
    if (!editor) return;

    // Unified Undo/Redo shortcuts ONLY inside the rich-text editor canvas
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((key === 'y' && !e.shiftKey) || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
        return;
      }
    }

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    const node = selection.anchorNode;
    const el = node instanceof HTMLElement ? node : node?.parentElement;
    const checklistItem = el?.closest('ul.atlas-checklist > li') as HTMLLIElement | null;

    // 1. Checklist Enter & Backspace handling
    if (checklistItem) {
      const textSpan = checklistItem.querySelector<HTMLElement>('.atlas-check-text');
      const checkBoxWrapper = checklistItem.querySelector<HTMLElement>('.atlas-check-box');

      if (e.key === 'Enter') {
        e.preventDefault();
        flushPendingTypingSnapshot();
        if (!textSpan || getCleanNodeText(textSpan) === '') {
          // Exit checklist on empty Enter
          const list = checklistItem.closest('ul.atlas-checklist');
          const p = document.createElement('p');
          p.appendChild(document.createElement('br'));
          checklistItem.remove();
          if (list) {
            list.insertAdjacentElement('afterend', p);
            if (list.children.length === 0) list.remove();
          }
          placeCaretAtStart(p, selection);
          commitSnapshotToHistory();
          commitHtml();
          return;
        }

        const newLi = createChecklistItemElement('');
        checklistItem.insertAdjacentElement('afterend', newLi);
        const newSpan = newLi.querySelector<HTMLElement>('.atlas-check-text');
        if (newSpan) {
          placeCaretAtStart(newSpan, selection);
        }
        commitSnapshotToHistory();
        commitHtml();
        return;
      }

      if (e.key === 'Backspace') {
        // Protect non-editable checkbox wrapper from partial range deletion
        if (!range.collapsed) {
          if (checkBoxWrapper && range.intersectsNode(checkBoxWrapper) && textSpan) {
            e.preventDefault();
            flushPendingTypingSnapshot();
            textSpan.innerHTML = '<br>';
            placeCaretAtStart(textSpan, selection);
            commitSnapshotToHistory();
            commitHtml();
          }
          return;
        }

        const cleanText = getCleanNodeText(textSpan);
        const atStartOfItem =
          !textSpan ||
          !textSpan.contains(range.startContainer) ||
          isCaretAtStartOfElement(range, textSpan);

        if (cleanText === '') {
          // Empty checklist row: remove the entire <li> (including its checkbox) and remove empty <ul>
          e.preventDefault();
          flushPendingTypingSnapshot();
          const list = checklistItem.closest('ul.atlas-checklist') as HTMLUListElement | null;
          const prevLi = checklistItem.previousElementSibling as HTMLLIElement | null;
          const nextLi = checklistItem.nextElementSibling as HTMLLIElement | null;

          checklistItem.remove();

          if (list && list.querySelectorAll(':scope > li').length === 0) {
            const prevBlock = list.previousElementSibling as HTMLElement | null;
            if (prevBlock && editor.contains(prevBlock)) {
              list.remove();
              const prevTextTarget =
                prevBlock.querySelector<HTMLElement>('.atlas-check-text') || prevBlock;
              placeCaretAtEnd(prevTextTarget, selection);
            } else {
              const p = document.createElement('p');
              p.appendChild(document.createElement('br'));
              list.replaceWith(p);
              placeCaretAtStart(p, selection);
            }
          } else if (prevLi) {
            const prevText = prevLi.querySelector<HTMLElement>('.atlas-check-text') || prevLi;
            placeCaretAtEnd(prevText, selection);
          } else if (nextLi) {
            const nextText = nextLi.querySelector<HTMLElement>('.atlas-check-text') || nextLi;
            placeCaretAtStart(nextText, selection);
          }

          commitSnapshotToHistory();
          commitHtml();
          return;
        }

        if (atStartOfItem) {
          // Do not accidentally delete the checkbox or non-empty checklist content
          e.preventDefault();
          return;
        }
      }
      return;
    }

    // 2. Backspace in an empty paragraph directly below a checklist
    if (e.key === 'Backspace' && range.collapsed) {
      const currentBlock = el?.closest('p, div') as HTMLElement | null;
      if (
        currentBlock &&
        currentBlock !== editor &&
        currentBlock.parentElement === editor &&
        !isAtlasManagedBlock(currentBlock) &&
        getCleanNodeText(currentBlock) === ''
      ) {
        const prevEl = currentBlock.previousElementSibling as HTMLElement | null;
        if (prevEl && prevEl.matches('ul.atlas-checklist')) {
          const lastLi = prevEl.lastElementChild as HTMLLIElement | null;
          const lastText = lastLi?.querySelector<HTMLElement>('.atlas-check-text');
          if (lastText) {
            e.preventDefault();
            flushPendingTypingSnapshot();
            currentBlock.remove();
            placeCaretAtEnd(lastText, selection);
            commitSnapshotToHistory();
            commitHtml();
            return;
          }
        }
      }
    }

    // 3. Blockquote Enter exit & empty Backspace cleanup
    const blockquote = el?.closest('blockquote') as HTMLElement | null;
    if (blockquote && editor.contains(blockquote)) {
      if (e.key === 'Enter' && !e.shiftKey && range.collapsed) {
        if (isCaretAtEndOfElement(range, blockquote)) {
          e.preventDefault();
          flushPendingTypingSnapshot();
          // Trim redundant trailing <br> inside the quote if present
          while (blockquote.lastChild && blockquote.lastChild.nodeName === 'BR') {
            blockquote.lastChild.remove();
          }
          const p = document.createElement('p');
          p.appendChild(document.createElement('br'));
          blockquote.insertAdjacentElement('afterend', p);
          placeCaretAtStart(p, selection);
          commitSnapshotToHistory();
          commitHtml();
          return;
        }
      }

      if (e.key === 'Backspace' && range.collapsed) {
        if (getCleanNodeText(blockquote) === '' && isCaretAtStartOfElement(range, blockquote)) {
          e.preventDefault();
          flushPendingTypingSnapshot();
          const p = document.createElement('p');
          p.appendChild(document.createElement('br'));
          blockquote.replaceWith(p);
          placeCaretAtStart(p, selection);
          commitSnapshotToHistory();
          commitHtml();
          return;
        }
      }
    }

    // 4. Managed block (image, video, divider) Enter & Backspace handling
    const adjacentManagedBlock = el?.closest(ATLAS_MANAGED_BLOCK_SELECTOR) as HTMLElement | null;
    if (e.key === 'Enter' && !e.shiftKey) {
      if (adjacentManagedBlock && editor.contains(adjacentManagedBlock)) {
        e.preventDefault();
        flushPendingTypingSnapshot();
        const p = document.createElement('p');
        p.appendChild(document.createElement('br'));
        adjacentManagedBlock.insertAdjacentElement('afterend', p);
        placeCaretAtStart(p, selection);
        commitSnapshotToHistory();
        commitHtml();
        window.requestAnimationFrame(() => ensureCaretVisibleAboveToolbar('smooth'));
        return;
      }

      if (range.startContainer === editor) {
        const beforeNode = editor.childNodes[range.startOffset - 1];
        const afterNode = editor.childNodes[range.startOffset];
        const refBlock =
          beforeNode instanceof HTMLElement && isAtlasManagedBlock(beforeNode)
            ? beforeNode
            : afterNode instanceof HTMLElement && isAtlasManagedBlock(afterNode)
              ? afterNode
              : null;
        if (refBlock) {
          e.preventDefault();
          flushPendingTypingSnapshot();
          const p = document.createElement('p');
          p.appendChild(document.createElement('br'));
          if (refBlock === beforeNode) {
            refBlock.insertAdjacentElement('afterend', p);
          } else {
            refBlock.insertAdjacentElement('beforebegin', p);
          }
          placeCaretAtStart(p, selection);
          commitSnapshotToHistory();
          commitHtml();
          window.requestAnimationFrame(() => ensureCaretVisibleAboveToolbar('smooth'));
          return;
        }
      }
    }

    if ((e.key === 'Backspace' || e.key === 'Delete') && range.collapsed) {
      const currentBlock = el?.closest('p, div') as HTMLElement | null;
      if (
        currentBlock &&
        currentBlock !== editor &&
        currentBlock.parentElement === editor &&
        !isAtlasManagedBlock(currentBlock) &&
        getCleanNodeText(currentBlock) === '' &&
        !currentBlock.querySelector('img, figure, iframe, hr') &&
        isCaretAtStartOfElement(range, currentBlock)
      ) {
        const prevEl = currentBlock.previousElementSibling as HTMLElement | null;
        const nextEl = currentBlock.nextElementSibling as HTMLElement | null;

        // Deleting an empty paragraph directly above a managed block (including top-of-note empty line)
        if (
          nextEl &&
          isAtlasManagedBlock(nextEl) &&
          (e.key === 'Delete' || !prevEl)
        ) {
          e.preventDefault();
          flushPendingTypingSnapshot();
          currentBlock.remove();
          if (prevEl && !isAtlasManagedBlock(prevEl)) {
            placeCaretAtEnd(prevEl, selection);
          } else {
            const afterManaged = nextEl.nextElementSibling as HTMLElement | null;
            if (afterManaged && !isAtlasManagedBlock(afterManaged)) {
              placeCaretAtStart(afterManaged, selection);
            } else {
              selection.removeAllRanges();
            }
          }
          commitSnapshotToHistory();
          commitHtml();
          return;
        }

        // Backspace in an empty paragraph directly below a managed block
        if (e.key === 'Backspace' && prevEl && isAtlasManagedBlock(prevEl)) {
          e.preventDefault();
          if (nextEl && !isAtlasManagedBlock(nextEl)) {
            flushPendingTypingSnapshot();
            currentBlock.remove();
            placeCaretAtStart(nextEl, selection);
            commitSnapshotToHistory();
            commitHtml();
            return;
          }

          selection.removeAllRanges();
          setColorPicker(null);
          setLinkPreview(null);
          setShowLinkPopover(false);
          setShowVideoPopover(false);
          setDividerPicker(null);
          setIsImagePanelOpen(false);
          if (prevEl.matches('figure.atlas-image-block')) {
            setImageAttrs(readImageFigureAttrs(prevEl));
            setPlayingVideoEl(null);
            setSelectedBlock({ type: 'image', el: prevEl });
          } else if (prevEl.matches('figure.atlas-video-block')) {
            setVideoAttrs(readYouTubeVideoFigureAttrs(prevEl));
            setPlayingVideoEl(null);
            setSelectedBlock({ type: 'video', el: prevEl });
          } else {
            setDividerStyleAttr(readDividerStyle(prevEl));
            setPlayingVideoEl(null);
            setSelectedBlock({ type: 'divider', el: prevEl });
          }
          return;
        }
      }
    }
  };

  const handleAddTag = (rawTag: string) => {
    const clean = rawTag.trim().toLowerCase();
    if (!clean) return;
    if (!note.tags.includes(clean)) {
      onUpdateNote(note.id, { tags: [...note.tags, clean] });
    }
    setTagInput('');
    setShowTagInput(false);
  };

  const handleRemoveTag = (tagToRemove: string) => {
    onUpdateNote(note.id, { tags: note.tags.filter((t) => t !== tagToRemove) });
  };

  const scrollToHeading = (headingIndex: number) => {
    if (!editorRef.current) return;
    const headings = editorRef.current.querySelectorAll('h1, h2, h3');
    const target = headings[headingIndex];
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const suggestedTags = useMemo(() => {
    const q = tagInput.trim().toLowerCase();
    return allTags
      .filter((t) => !note.tags.includes(t) && (!q || t.includes(q)))
      .slice(0, 5);
  }, [allTags, note.tags, tagInput]);

  const formattingToolbarButtons = [
    { label: 'Kalın (Ctrl+B)', icon: Bold, onClick: () => execCommand('bold') },
    { label: 'İtalik (Ctrl+I)', icon: Italic, onClick: () => execCommand('italic') },
    {
      key: 'text-color',
      label: 'Metin Rengi',
      ref: textColorBtnRef,
      active: colorPicker?.mode === 'text',
      activeColor: activeStyles.color,
      onClick: () => toggleColorPicker('text'),
    },
    {
      key: 'highlight-color',
      label: 'Metin Vurgula',
      icon: Highlighter,
      ref: highlightColorBtnRef,
      active: colorPicker?.mode === 'highlight',
      indicatorColor: activeStyles.backgroundColor || 'transparent',
      onClick: () => toggleColorPicker('highlight'),
    },
    { divider: true },
    { label: 'Başlık 1', icon: Heading1, onClick: () => execCommand('formatBlock', 'H1') },
    { label: 'Başlık 2', icon: Heading2, onClick: () => execCommand('formatBlock', 'H2') },
    { label: 'Paragraf', icon: Pilcrow, onClick: () => execCommand('formatBlock', 'P') },
    { divider: true },
    { label: 'Madde Listesi', icon: List, onClick: () => execCommand('insertUnorderedList') },
    { label: 'Numaralı Liste', icon: ListOrdered, onClick: () => execCommand('insertOrderedList') },
    { label: 'Kontrol Listesi', icon: CheckSquare, onClick: insertChecklist },
    { label: 'Alıntı', icon: Quote, onClick: () => execCommand('formatBlock', 'BLOCKQUOTE') },
    { label: 'Bağlantı Ekle', icon: Link2, onClick: openLinkPopover },
    {
      key: 'insert-image',
      label: 'Görsel Ekle',
      icon: ImagePlus,
      onClick: () => openImagePicker(null),
      disabled: isImageProcessing,
    },
    {
      key: 'insert-video',
      label: 'YouTube Video Ekle',
      icon: Video,
      ref: videoBtnRef,
      active: showVideoPopover,
      onClick: () => (showVideoPopover ? closeVideoPopover() : openVideoPopover(null)),
    },
    {
      key: 'insert-divider',
      label: 'Ayırıcı Çizgi Ekle',
      icon: SeparatorHorizontal,
      ref: dividerBtnRef,
      active: Boolean(dividerPicker),
      onClick: toggleDividerPicker,
    },
  ];

  const undoRedoButtons = [
    { label: 'Geri Al (Ctrl+Z)', icon: Undo2, onClick: handleUndo, disabled: !historyMeta.canUndo },
    { label: 'Yinele (Ctrl+Y)', icon: Redo2, onClick: handleRedo, disabled: !historyMeta.canRedo },
  ];

  const toolbarButtons = [
    ...formattingToolbarButtons,
    { divider: true },
    ...undoRedoButtons,
  ];

  return (
    <div className="flex min-h-[calc(100dvh-56px)] w-full">
      <input
        ref={imageFileInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        onChange={handleImageFileInputChange}
        className="hidden"
        aria-hidden="true"
      />
      {/* Main Distraction-Free Writing Column */}
      <div className="flex-1 min-w-0">
        {/* Rich-Text Formatting Bar: Visible in Mobile Editing Mode above keyboard, and always sticky-top on desktop */}
        <div
          ref={toolbarRef}
          onPointerDownCapture={() => {
            lastToolbarInteractionAtRef.current = Date.now();
          }}
          onTouchStartCapture={() => {
            lastToolbarInteractionAtRef.current = Date.now();
          }}
          className={`fixed inset-x-0 atlas-mobile-editor-bar z-[45] ${
            isMobileEditing ? 'flex' : 'hidden lg:flex'
          } flex-col-reverse border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md lg:sticky lg:top-14 lg:inset-x-auto lg:z-20 lg:flex-col lg:border-t-0 lg:border-b lg:bg-[var(--bg-canvas)]/95`}
        >
          {/* Mobile Editing Toolbar: Pinned Left Undo/Redo | Independently Scrollable Tools */}
          <div className="flex lg:hidden w-full items-center gap-1 px-2 py-1.5">
            <div className="flex items-center gap-0.5 shrink-0 pr-1.5 border-r border-[var(--border-subtle)]">
              {undoRedoButtons.map((btn) => {
                const Icon = btn.icon;
                return (
                  <button
                    key={`mobile-${btn.label}`}
                    type="button"
                    disabled={btn.disabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={btn.onClick}
                    title={btn.label}
                    aria-label={btn.label}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:bg-[var(--bg-subtle)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                );
              })}
            </div>

            <div className="relative flex-1 min-w-0 overflow-hidden">
              <div
                ref={mobileToolScrollRef}
                onScroll={updateMobileToolbarFade}
                className="flex items-center gap-0.5 overflow-x-auto atlas-no-scrollbar px-1"
              >
                {formattingToolbarButtons.map((btn, idx) => {
                  if ('divider' in btn) {
                    return (
                      <span
                        key={`m-div-${idx}`}
                        className="mx-1 h-4 w-px shrink-0 bg-[var(--border-strong)]"
                        aria-hidden="true"
                      />
                    );
                  }
                  const isTextColorBtn = 'key' in btn && btn.key === 'text-color';
                  const Icon = 'icon' in btn ? btn.icon : undefined;
                  const hasIndicator = 'indicatorColor' in btn;
                  return (
                    <button
                      key={`mobile-${btn.label}`}
                      ref={'ref' in btn && !isDesktopViewport ? btn.ref : undefined}
                      type="button"
                      disabled={btn.disabled}
                      aria-expanded={'active' in btn ? Boolean(btn.active) : undefined}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={btn.onClick}
                      title={btn.label}
                      aria-label={btn.label}
                      className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition-colors disabled:opacity-35 disabled:pointer-events-none ${
                        'active' in btn && btn.active
                          ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      {isTextColorBtn ? (
                        <TextColorIcon
                          indicatorColor={'activeColor' in btn ? btn.activeColor : null}
                          className="h-4 w-4"
                        />
                      ) : (
                        Icon && <Icon className="h-4 w-4" />
                      )}
                      {hasIndicator && btn.indicatorColor !== 'transparent' && (
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: btn.indicatorColor }}
                          className="absolute bottom-1.5 left-2 right-2 h-[2px] rounded-full opacity-90"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-[var(--bg-surface)] to-transparent transition-opacity duration-150 ${
                  mobileToolbarCanScrollRight ? 'opacity-100' : 'opacity-0'
                }`}
              />
            </div>
          </div>

          {/* Desktop Formatting Toolbar: Clean single-row layout without nav arrows or saved indicator */}
          <div className="hidden lg:flex mx-auto w-full max-w-[820px] px-6 xl:px-8 py-1.5 items-center justify-center">
            <div className="flex items-center gap-0.5 flex-nowrap">
              {toolbarButtons.map((btn, idx) => {
                if ('divider' in btn) {
                  return (
                    <span
                      key={`div-${idx}`}
                      className="mx-1 h-4 w-px shrink-0 bg-[var(--border-strong)]"
                      aria-hidden="true"
                    />
                  );
                }
                const isTextColorBtn = 'key' in btn && btn.key === 'text-color';
                const Icon = 'icon' in btn ? btn.icon : undefined;
                const hasIndicator = 'indicatorColor' in btn;
                return (
                  <button
                    key={btn.label}
                    ref={'ref' in btn && isDesktopViewport ? btn.ref : undefined}
                    type="button"
                    disabled={btn.disabled}
                    aria-expanded={'active' in btn ? Boolean(btn.active) : undefined}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={btn.onClick}
                    title={btn.label}
                    aria-label={btn.label}
                    className={`relative flex h-8 w-8 xl:h-9 xl:w-9 shrink-0 items-center justify-center rounded-lg transition-colors disabled:opacity-35 disabled:pointer-events-none ${
                      'active' in btn && btn.active
                        ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isTextColorBtn ? (
                      <TextColorIcon
                        indicatorColor={'activeColor' in btn ? btn.activeColor : null}
                        className="h-4 w-4"
                      />
                    ) : (
                      Icon && <Icon className="h-4 w-4" />
                    )}
                    {hasIndicator && btn.indicatorColor !== 'transparent' && (
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: btn.indicatorColor }}
                        className="absolute bottom-1 left-2 right-2 h-[2px] rounded-full opacity-90"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Inline Hyperlink Popover: opens above toolbar on mobile, below toolbar on desktop */}
          {showLinkPopover && (
            <div className="border-b border-[var(--border-subtle)] lg:border-b-0 lg:border-t bg-[var(--bg-surface)] shadow-[var(--shadow-popover)] lg:shadow-none">
              <div className="mx-auto w-full max-w-[820px] px-3 sm:px-8 py-2.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      role="tablist"
                      aria-label="Bağlantı türü"
                      className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={linkMode === 'external'}
                        onClick={() => {
                          setLinkMode('external');
                          setLinkError(null);
                        }}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          linkMode === 'external'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        Harici bağlantı
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={linkMode === 'internal'}
                        onClick={() => {
                          setLinkMode('internal');
                          setLinkError(null);
                        }}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          linkMode === 'internal'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        Dahili sayfa
                      </button>
                    </div>
                    {isEditingLink && (
                      <span className="hidden sm:inline text-[11px] text-[var(--text-muted)]">
                        Bağlantı düzenleniyor
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={closeLinkPopover}
                    aria-label="Bağlantı panelini kapat"
                    className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {linkMode === 'external' ? (
                  <form
                    noValidate
                    onSubmit={handleInsertLink}
                    className="space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={linkText}
                        onChange={(e) => {
                          setLinkText(e.target.value);
                          if (linkError) setLinkError(null);
                        }}
                        placeholder="Bağlantı metni (isteğe bağlı)"
                        aria-label="Bağlantı metni"
                        className="h-9 flex-1 min-w-[130px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
                      />
                      <input
                        ref={externalUrlInputRef}
                        type="text"
                        inputMode="url"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={linkUrl}
                        onChange={(e) => {
                          setLinkUrl(e.target.value);
                          if (linkError) setLinkError(null);
                        }}
                        placeholder="https://ornek.com"
                        aria-label="Bağlantı adresi"
                        className={`h-9 flex-[1.4] min-w-[150px] rounded-lg border bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] ${
                          linkError
                            ? 'border-[var(--status-danger)]'
                            : 'border-[var(--border-strong)]'
                        }`}
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="submit"
                          className="h-9 px-3.5 rounded-lg text-xs font-medium bg-[var(--accent-primary)] text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)]"
                        >
                          {isEditingLink ? 'Güncelle' : 'Ekle'}
                        </button>
                        <button
                          type="button"
                          onClick={closeLinkPopover}
                          className="h-9 px-2.5 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                        >
                          Vazgeç
                        </button>
                      </div>
                    </div>
                    {linkError && (
                      <p role="alert" className="text-[11.5px] text-[var(--status-danger)]">
                        {linkError}
                      </p>
                    )}
                  </form>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={linkText}
                        onChange={(e) => setLinkText(e.target.value)}
                        placeholder="Bağlantı metni (boşsa sayfa başlığı)"
                        aria-label="Dahili bağlantı metni"
                        className="h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
                      />
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                        <input
                          ref={internalSearchInputRef}
                          type="search"
                          value={internalNoteQuery}
                          onChange={(e) => setInternalNoteQuery(e.target.value)}
                          placeholder="Sayfa başlığı ara…"
                          aria-label="Bağlanacak sayfayı ara"
                          className="h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] pl-8 pr-7 text-xs text-[var(--text-primary)]"
                        />
                        {internalNoteQuery && (
                          <button
                            type="button"
                            onClick={() => setInternalNoteQuery('')}
                            aria-label="Sayfa aramasını temizle"
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="max-h-[175px] sm:max-h-[210px] overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] divide-y divide-[var(--border-subtle)]">
                      {linkableNotes.length === 0 ? (
                        <p className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">
                          {allNotes.length <= 1
                            ? 'Bağlanabilecek başka bir sayfa henüz bulunmuyor.'
                            : 'Başlıkla eşleşen sayfa bulunamadı.'}
                        </p>
                      ) : (
                        linkableNotes.map(({ note: candidate, folderPath, folderIconClass }) => (
                          <button
                            key={candidate.id}
                            type="button"
                            onClick={() => handleInsertInternalLink(candidate)}
                            className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-[var(--bg-subtle)]/75 transition-colors"
                          >
                            <span className="text-xs font-medium text-[var(--text-primary)] truncate min-w-0">
                              {candidate.title || 'Başlıksız Sayfa'}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] shrink-0 max-w-[155px]">
                              <FolderIcon className={`h-3 w-3 shrink-0 ${folderIconClass}`} />
                              <span className="truncate">{folderPath}</span>
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Inline YouTube Video Popover: opens above toolbar on mobile, below toolbar on desktop */}
          {showVideoPopover && (
            <div className="border-b border-[var(--border-subtle)] lg:border-b-0 lg:border-t bg-[var(--bg-surface)] shadow-[var(--shadow-popover)] lg:shadow-none">
              <div className="mx-auto w-full max-w-[820px] px-3 sm:px-8 py-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Video className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {isEditingVideo ? 'YouTube Videosunu Değiştir' : 'YouTube Video Ekle'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={closeVideoPopover}
                    aria-label="Video panelini kapat"
                    className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <form noValidate onSubmit={handleInsertOrUpdateVideo} className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={videoUrlInputRef}
                      type="text"
                      inputMode="url"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      value={videoUrlInput}
                      onChange={(e) => {
                        setVideoUrlInput(e.target.value);
                        if (videoError) setVideoError(null);
                      }}
                      placeholder="https://www.youtube.com/watch?v=... veya https://youtu.be/..."
                      aria-label="YouTube video bağlantısı"
                      className={`h-9 flex-1 min-w-[200px] rounded-lg border bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] ${
                        videoError
                          ? 'border-[var(--status-danger)]'
                          : 'border-[var(--border-strong)]'
                      }`}
                    />
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="submit"
                        className="h-9 px-3.5 rounded-lg text-xs font-medium bg-[var(--accent-primary)] text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)]"
                      >
                        {isEditingVideo ? 'Güncelle' : 'Video Ekle'}
                      </button>
                      <button
                        type="button"
                        onClick={closeVideoPopover}
                        className="h-9 px-2.5 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                      >
                        Vazgeç
                      </button>
                    </div>
                  </div>
                  {videoError ? (
                    <p role="alert" className="text-[11.5px] text-[var(--status-danger)]">
                      {videoError}
                    </p>
                  ) : (
                    <p className="text-[11px] text-[var(--text-muted)]">
                      YouTube watch, youtu.be, Shorts ve embed bağlantıları desteklenir.
                    </p>
                  )}
                </form>
              </div>
            </div>
          )}
        </div>

        {/* Document Sheet */}
        <article className="mx-auto max-w-[820px] px-4 sm:px-8 pt-7 sm:pt-10 pb-40 lg:pb-16">
          {/* Optional Page Cover Above Page Title */}
          {note.coverImageId ? (
            <div className="mb-5 sm:mb-6">
              <div
                className={`group relative w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] ${getCoverEditorContainerClass(
                  note.coverAspectRatio,
                )}`}
              >
                {coverImageUrl ? (
                  <img
                    src={coverImageUrl}
                    alt={`${title || 'Sayfa'} kapağı`}
                    draggable={false}
                    style={getCoverImageStyle({
                      positionX: note.coverPositionX,
                      positionY: note.coverPositionY,
                      scale: note.coverScale,
                    })}
                    className="h-full w-full select-none"
                  />
                ) : coverLoadMissing ? (
                  <div className="flex h-full w-full items-center justify-center px-4 text-center text-xs text-[var(--text-muted)]">
                    Kapak görseli yerel depoda bulunamadı.
                  </div>
                ) : (
                  <div className="h-full w-full animate-pulse bg-[var(--bg-subtle)]" />
                )}

                {/* Subtle Top-Right Cover Actions (visible on tap/mobile, hover/focus on desktop) */}
                <div className="absolute right-2.5 top-2.5 z-10 flex flex-wrap items-center justify-end gap-1.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-150">
                  <button
                    type="button"
                    onClick={() => void openCoverPositionEditor()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-black/60 backdrop-blur-sm px-2.5 text-[11.5px] font-medium text-white hover:bg-black/75 transition-colors whitespace-nowrap"
                  >
                    <Crop className="h-3.5 w-3.5 shrink-0" />
                    <span>Konum / Kırp</span>
                  </button>
                  <button
                    type="button"
                    onClick={openCoverPicker}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-black/60 backdrop-blur-sm px-2.5 text-[11.5px] font-medium text-white hover:bg-black/75 transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                    <span>Değiştir</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveCoverOpen(true)}
                    title="Kapağı sil"
                    aria-label="Sayfa kapağını sil"
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-black/60 backdrop-blur-sm px-2.5 text-[11.5px] font-medium text-white hover:bg-red-600/85 transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden sm:inline">Sil</span>
                  </button>
                </div>

                {/* Attribution notice for Pixabay / Wikimedia covers */}
                {note.coverAttribution && (
                  <div className="absolute bottom-2 left-2.5 z-10 max-w-[calc(100%-1.25rem)] rounded-md bg-black/55 backdrop-blur-sm px-2 py-0.5 text-[10.5px] text-white/90 truncate">
                    <span>
                      {note.coverAttribution.provider === 'pixabay' ? 'Pixabay' : 'Wikimedia Commons'}
                    </span>
                    {' · '}
                    {note.coverAttribution.sourceUrl ? (
                      <a
                        href={note.coverAttribution.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-2 hover:text-white"
                      >
                        {note.coverAttribution.photographerName}
                      </a>
                    ) : (
                      <span>{note.coverAttribution.photographerName}</span>
                    )}
                    {note.coverAttribution.licenseName && (
                      <>
                        {' · '}
                        <span>{note.coverAttribution.licenseName}</span>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="mb-1.5 flex items-center">
              <button
                type="button"
                onClick={openCoverPicker}
                disabled={isImageProcessing}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 -ml-2 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-45"
              >
                <ImagePlus className="h-3.5 w-3.5 shrink-0" />
                <span>Kapak ekle</span>
              </button>
            </div>
          )}

          {/* Editable Page Title + Favorite Action */}
          <div className="flex items-start justify-between gap-3">
            <textarea
              ref={titleTextareaRef}
              rows={1}
              readOnly={!canEditCanvas}
              value={title}
              onPointerDown={(e) => {
                if (!canEditCanvas) {
                  e.currentTarget.readOnly = false;
                }
              }}
              onClick={(e) => {
                if (!canEditCanvas) {
                  e.currentTarget.readOnly = false;
                  setIsMobileEditing(true);
                  e.currentTarget.focus();
                }
              }}
              onFocus={(e) => {
                if (!isDesktopViewport && !isMobileEditingRef.current && !e.currentTarget.readOnly) {
                  setIsMobileEditing(true);
                }
              }}
              onChange={(e) => handleTitleChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (!canEditCanvas && editorRef.current) {
                    editorRef.current.contentEditable = 'true';
                    setIsMobileEditing(true);
                  }
                  editorRef.current?.focus();
                }
              }}
              placeholder="Başlıksız Sayfa"
              aria-label="Sayfa başlığı"
              className="w-full min-w-0 resize-none overflow-hidden bg-transparent font-display text-[1.65rem] sm:text-[2.1rem] font-semibold tracking-tight leading-[1.25] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none break-words"
            />
            <button
              type="button"
              onClick={() => onUpdateNote(note.id, { isFavorite: !note.isFavorite })}
              aria-label={note.isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
              title={note.isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                note.isFavorite
                  ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--status-warning)]'
                  : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Star className={`h-[18px] w-[18px] ${note.isFavorite ? 'fill-current' : ''}`} />
            </button>
          </div>

          {/* Quiet Metadata Strip: Folder, Last Edited, Tags */}
          <div className="mt-4 pb-5 border-b border-[var(--border-subtle)] flex flex-wrap items-center gap-x-4 gap-y-2.5 text-[13px] text-[var(--text-secondary)]">
            <label className="inline-flex items-center gap-1.5">
              <FolderIcon className={`h-3.5 w-3.5 shrink-0 ${currentFolderIconClass}`} />
              <select
                aria-label="Klasör seçimi"
                value={note.folderId ?? ''}
                onChange={(e) => onUpdateNote(note.id, { folderId: e.target.value || null })}
                className="bg-transparent text-[13px] font-medium text-[var(--text-primary)] hover:text-[var(--accent-text)] cursor-pointer focus:outline-none pr-1"
              >
                <option value="">Klasörsüz (Genel)</option>
                {folderOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <span aria-hidden="true" className="text-[var(--border-strong)]">·</span>

            <span className="tabular-nums text-[12.5px] text-[var(--text-muted)]">
              Son düzenleme: {formatTurkishDateTime(note.updatedAt)}
            </span>

            <span aria-hidden="true" className="text-[var(--border-strong)]">·</span>

            {/* Inline Tags Manager */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <Tag className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
              {note.tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--accent-text)]"
                >
                  <span>#{tag}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    aria-label={`${tag} etiketini kaldır`}
                    className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--status-danger)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}

              {showTagInput ? (
                <div className="relative inline-flex items-center">
                  <input
                    type="text"
                    autoFocus
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTag(tagInput);
                      } else if (e.key === 'Escape') {
                        setShowTagInput(false);
                        setTagInput('');
                      }
                    }}
                    onBlur={() => {
                      if (tagInput.trim()) handleAddTag(tagInput);
                      else setShowTagInput(false);
                    }}
                    placeholder="etiket…"
                    className="w-28 border-b border-[var(--accent-primary)] bg-transparent text-xs text-[var(--text-primary)] py-0.5 focus:outline-none"
                  />
                  {suggestedTags.length > 0 && (
                    <div className="absolute left-0 top-7 z-50 w-44 max-w-[calc(100vw-2rem)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-[var(--shadow-popover)]">
                      {suggestedTags.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleAddTag(s);
                          }}
                          className="block w-full rounded-md px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        >
                          #{s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowTagInput(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                >
                  <Plus className="h-3 w-3" />
                  <span>Etiket ekle</span>
                </button>
              )}
            </div>
          </div>

          {/* Rich-Text Editable Canvas (Reading mode by default on mobile; tap to edit) */}
          <div className="relative mt-7">
            <div
              ref={editorRef}
              contentEditable={canEditCanvas}
              suppressContentEditableWarning
              onBeforeInput={handleEditorBeforeInput}
              onInput={handleEditorInput}
              onFocus={() => window.setTimeout(() => ensureCaretVisibleAboveToolbar('smooth'), 160)}
              onPointerDown={handleEditorPointerDown}
              onDragStart={handleEditorDragStart}
              onMouseDown={handleEditorMouseDown}
              onMouseOver={handleEditorMouseOver}
              onMouseOut={handleEditorMouseOut}
              onTouchStart={handleEditorTouchStart}
              onTouchMove={handleEditorTouchMove}
              onTouchEnd={handleEditorTouchEnd}
              onTouchCancel={handleEditorTouchEnd}
              onContextMenu={handleEditorContextMenu}
              onClick={handleEditorClick}
              onDoubleClick={handleEditorDoubleClick}
              onKeyDown={handleEditorKeyDown}
              onPaste={handleEditorPaste}
              onDrop={handleEditorDrop}
              data-reading-mode={!canEditCanvas ? 'true' : undefined}
              data-offline={!isOnline ? 'true' : undefined}
              data-placeholder="Düşüncelerinizi, araştırma notlarınızı veya kontrol listenizi buraya yazmaya başlayın…"
              aria-label="Sayfa içeriği"
              className={`atlas-editor relative z-20 min-h-[380px] ${
                !canEditCanvas ? 'cursor-default select-text' : ''
              }`}
            />
            {searchHighlight && searchHighlight.query.trim().length > 0 && (
              <EditorSearchHighlightOverlay
                editorRef={editorRef}
                query={searchHighlight.query}
                seq={searchHighlight.seq}
                noteId={note.id}
                onDismiss={() => onDismissSearchHighlight?.()}
              />
            )}
          </div>

          {/* Compact Mobile Inspector & Footer Actions */}
          <div className="mt-10 pt-5 border-t border-[var(--border-subtle)] space-y-4 xl:hidden">
            {noteReminders.length > 0 && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)]">
                  <Bell className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <span>Hatırlatma</span>
                </div>
                <ul className="divide-y divide-[var(--border-subtle)]">
                  {noteReminders.map((reminder) => {
                    const overdue = isReminderOverdue(
                      reminder.dueDate,
                      reminder.dueTime,
                      reminder.isCompleted,
                    );
                    return (
                      <li key={reminder.id} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => onToggleReminderComplete(reminder.id)}
                              aria-label={
                                reminder.isCompleted
                                  ? `${reminder.title} tamamlanmadı olarak işaretle`
                                  : `${reminder.title} tamamlandı olarak işaretle`
                              }
                              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                reminder.isCompleted
                                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-on-primary)]'
                                  : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-transparent hover:border-[var(--accent-primary)]'
                              }`}
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <div className="min-w-0">
                              <p
                                className={`text-sm font-medium leading-snug ${
                                  reminder.isCompleted
                                    ? 'line-through text-[var(--text-muted)]'
                                    : 'text-[var(--text-primary)]'
                                }`}
                              >
                                {reminder.title}
                              </p>
                              <p
                                className={`mt-1 inline-flex items-center gap-1 text-xs tabular-nums ${
                                  overdue
                                    ? 'text-[var(--status-danger)] font-medium'
                                    : 'text-[var(--text-muted)]'
                                }`}
                              >
                                <Clock className="h-3 w-3 shrink-0" />
                                <span>
                                  {formatReminderDateTime(reminder.dueDate, reminder.dueTime)}
                                  {overdue ? ' · Gecikti' : ''}
                                </span>
                              </p>
                              {reminder.description && (
                                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                                  {reminder.description}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onEditReminder(reminder)}
                              aria-label="Hatırlatmayı düzenle"
                              className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteReminder(reminder)}
                              aria-label="Hatırlatmayı sil"
                              className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              {noteReminders.length === 0 ? (
                <button
                  type="button"
                  onClick={() => onAddReminderForNote(note.id)}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <BellPlus className="h-3.5 w-3.5" />
                  <span>Bu nota hatırlatma ekle</span>
                </button>
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={() => onDeleteNote(note)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Sayfayı Sil</span>
              </button>
            </div>
          </div>
        </article>
      </div>

      {/* Optional Right Contextual Panel (Desktop XL) */}
      {inspectorOpen && (
        <aside className="hidden xl:block w-[276px] shrink-0 border-l border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/55 px-5 py-7">
          <div className="sticky top-20 space-y-7">
            {/* Document Outline */}
            <div>
              <h3 className="text-xs font-semibold text-[var(--text-muted)] mb-2.5">
                İçindekiler
              </h3>
              {outlineHeadings.length === 0 ? (
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  Başlık eklediğinizde sayfa içi gezinme listesi burada görünür.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {outlineHeadings.map((h) => (
                    <li key={`${h.index}-${h.text}`}>
                      <button
                        type="button"
                        onClick={() => scrollToHeading(h.index)}
                        style={{ paddingLeft: `${(h.level - 1) * 10}px` }}
                        className="w-full text-left text-[12.5px] leading-snug text-[var(--text-secondary)] hover:text-[var(--accent-text)] transition-colors truncate"
                      >
                        {h.text}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Document Info */}
            <div className="border-t border-[var(--border-subtle)] pt-5 space-y-2.5">
              <h3 className="text-xs font-semibold text-[var(--text-muted)]">Belge Bilgisi</h3>
              <dl className="space-y-2 text-[12.5px]">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[var(--text-muted)] shrink-0">Oluşturulma</dt>
                  <dd className="tabular-nums text-right text-[var(--text-secondary)] truncate">
                    {formatTurkishDateTime(note.createdAt)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[var(--text-muted)] shrink-0">Son düzenleme</dt>
                  <dd className="tabular-nums text-right text-[var(--text-secondary)] truncate">
                    {formatTurkishDateTime(note.updatedAt)}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Folder quick jump */}
            {note.folderId && (
              <div className="border-t border-[var(--border-subtle)] pt-5">
                <h3 className="text-xs font-semibold text-[var(--text-muted)] mb-2">Konum</h3>
                <button
                  type="button"
                  onClick={() => onSelectFolder(note.folderId!)}
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--accent-text)] hover:underline"
                >
                  <FolderIcon className={`h-3.5 w-3.5 shrink-0 ${currentFolderIconClass}`} />
                  <span className="truncate">
                    {getFolderPath(note.folderId, folders)
                      .map((f) => f.name)
                      .join(' / ')}
                  </span>
                </button>
              </div>
            )}

            {/* Reminder Section */}
            <div className="border-t border-[var(--border-subtle)] pt-5 space-y-2.5">
              <div className="flex items-center gap-1.5">
                <Bell className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                <h3 className="text-xs font-semibold text-[var(--text-muted)]">Hatırlatma</h3>
              </div>

              {noteReminders.length > 0 ? (
                <ul className="space-y-2.5">
                  {noteReminders.map((reminder) => {
                    const overdue = isReminderOverdue(
                      reminder.dueDate,
                      reminder.dueTime,
                      reminder.isCompleted,
                    );
                    return (
                      <li
                        key={reminder.id}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2"
                      >
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            onClick={() => onToggleReminderComplete(reminder.id)}
                            aria-label={
                              reminder.isCompleted
                                ? `${reminder.title} tamamlanmadı olarak işaretle`
                                : `${reminder.title} tamamlandı olarak işaretle`
                            }
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                              reminder.isCompleted
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-on-primary)]'
                                : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-transparent hover:border-[var(--accent-primary)]'
                            }`}
                          >
                            <Check className="h-3 w-3" />
                          </button>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-[12.5px] font-medium leading-snug break-words ${
                                reminder.isCompleted
                                  ? 'line-through text-[var(--text-muted)]'
                                  : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {reminder.title}
                            </p>
                            <p
                              className={`mt-1 inline-flex items-center gap-1 text-[11.5px] tabular-nums ${
                                overdue
                                  ? 'text-[var(--status-danger)] font-medium'
                                  : 'text-[var(--text-muted)]'
                              }`}
                            >
                              <Clock className="h-3 w-3 shrink-0" />
                              <span>
                                {formatReminderDateTime(reminder.dueDate, reminder.dueTime)}
                                {overdue ? ' · Gecikti' : ''}
                              </span>
                            </p>
                            {reminder.description && (
                              <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                                {reminder.description}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-1 pt-1 border-t border-[var(--border-subtle)]">
                          <button
                            type="button"
                            onClick={() => onEditReminder(reminder)}
                            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Düzenle</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteReminder(reminder)}
                            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11.5px] font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] transition-colors"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Kaldır</span>
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <button
                  type="button"
                  onClick={() => onAddReminderForNote(note.id)}
                  className="flex w-full items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  <BellPlus className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <span>Bu nota hatırlatma ekle</span>
                </button>
              )}
            </div>

            {/* Delete Page */}
            <div className="border-t border-[var(--border-subtle)] pt-4">
              <button
                type="button"
                onClick={() => onDeleteNote(note)}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Sayfayı Sil</span>
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Floating Notion-like Link Info & Action Popover (Hover on Desktop / Long-Press on Mobile) */}
      {linkPreview && (
        <div
          ref={linkPreviewPopoverRef}
          role="dialog"
          aria-label="Bağlantı bilgileri ve işlemleri"
          style={{
            top: `${linkPreview.top}px`,
            left: `${linkPreview.left}px`,
            width: `${linkPreview.width}px`,
          }}
          onMouseEnter={() => {
            if (hoverCloseTimerRef.current) {
              window.clearTimeout(hoverCloseTimerRef.current);
              hoverCloseTimerRef.current = null;
            }
          }}
          onMouseLeave={(e) => {
            const related = e.relatedTarget as Node | null;
            if (related && linkPreview.anchor.contains(related)) return;
            if (hoverCloseTimerRef.current) window.clearTimeout(hoverCloseTimerRef.current);
            hoverCloseTimerRef.current = window.setTimeout(() => {
              hoverCloseTimerRef.current = null;
              setLinkPreview(null);
            }, 200);
          }}
          className="fixed z-50 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-popover)] space-y-2.5"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
              {linkPreview.broken ? (
                <AlertTriangle className="h-3.5 w-3.5 text-[var(--status-danger)]" />
              ) : linkPreview.kind === 'internal' ? (
                <FileText className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              ) : (
                <ExternalLink className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                {linkPreview.kind === 'internal' ? 'Dahili sayfa bağlantısı' : 'Harici bağlantı'}
              </p>

              {linkPreview.kind === 'internal' ? (
                linkPreview.broken ? (
                  <p className="mt-0.5 text-xs font-medium text-[var(--status-danger)] leading-snug">
                    Hedef sayfa bulunamadı (silinmiş olabilir)
                  </p>
                ) : (
                  <>
                    <p className="mt-0.5 text-xs font-semibold text-[var(--text-primary)] truncate">
                      {linkPreview.targetTitle}
                    </p>
                    {linkPreview.folderPath && (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] max-w-full">
                        <FolderIcon className="h-3 w-3 shrink-0" />
                        <span className="truncate">{linkPreview.folderPath}</span>
                      </p>
                    )}
                  </>
                )
              ) : (
                <p
                  className="mt-0.5 text-xs font-medium text-[var(--text-primary)] truncate"
                  title={linkPreview.href}
                >
                  {linkPreview.href}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setLinkPreview(null)}
              aria-label="Bağlantı kartını kapat"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
            {!(linkPreview.kind === 'internal' && linkPreview.broken) && (
              <button
                type="button"
                onClick={() => {
                  const preview = linkPreview;
                  setLinkPreview(null);
                  if (preview.kind === 'internal' && preview.noteId) {
                    editorRef.current?.blur();
                    onOpenNote(preview.noteId);
                  } else {
                    openExternalUrlSafely(preview.href);
                  }
                }}
                className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-2.5 text-xs font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                <span>{linkPreview.kind === 'internal' ? 'Hedefe git' : 'Bağlantıyı aç'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openEditLinkForAnchor(linkPreview.anchor)}
              className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap"
            >
              <Pencil className="h-3.5 w-3.5 shrink-0" />
              <span>Düzenle</span>
            </button>

            <button
              type="button"
              onClick={() => handleUnlinkAnchor(linkPreview.anchor)}
              aria-label="Bağlantıyı kaldır"
              title="Bağlantıyı kaldır"
              className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] transition-colors whitespace-nowrap"
            >
              <Unlink className="h-3.5 w-3.5 shrink-0" />
              <span>Sil</span>
            </button>
          </div>
        </div>
      )}

      {/* Floating Compact Text Color & Highlight Palette Popover */}
      {colorPicker && (
        <div
          ref={colorPickerPopoverRef}
          role="dialog"
          aria-label={colorPicker.mode === 'text' ? 'Metin rengi paleti' : 'Metin vurgulama paleti'}
          style={{
            left: `${colorPicker.left}px`,
            width: `${colorPicker.width}px`,
            ...(colorPicker.top !== undefined ? { top: `${colorPicker.top}px` } : {}),
            ...(colorPicker.bottom !== undefined ? { bottom: `${colorPicker.bottom}px` } : {}),
          }}
          className="fixed z-50 max-h-[calc(100dvh-130px)] overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-popover)] space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              {colorPicker.mode === 'text' ? 'Metin Rengi' : 'Metin Vurgulama'}
            </span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setColorPicker(null)}
              aria-label="Renk paletini kapat"
              className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {colorPicker.mode === 'text' ? (
            <>
              <div className="space-y-2">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">Temel Tonlar</p>
                <div className="grid grid-cols-5 gap-1.5">
                  {TEXT_COLOR_PALETTE.filter((c) => c.group === 'base').map((swatch) => (
                    <button
                      key={swatch.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyColorOrHighlight('color', swatch.value)}
                      title={swatch.label}
                      aria-label={`Metin rengi: ${swatch.label}`}
                      style={{ backgroundColor: swatch.swatchPreview }}
                      className={`h-8 w-full rounded-lg transition-transform hover:scale-105 focus-visible:outline-none ${
                        swatch.needsBorder
                          ? 'border border-[var(--border-strong)]'
                          : 'border border-black/10 dark:border-white/10'
                      }`}
                    />
                  ))}
                </div>

                <p className="pt-1 text-[11px] font-medium text-[var(--text-muted)]">Pastel Tonlar</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {TEXT_COLOR_PALETTE.filter((c) => c.group === 'pastel').map((swatch) => (
                    <button
                      key={swatch.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyColorOrHighlight('color', swatch.value)}
                      title={swatch.label}
                      aria-label={`Metin rengi: ${swatch.label}`}
                      style={{ backgroundColor: swatch.swatchPreview }}
                      className="h-7 w-full rounded-lg border border-black/10 dark:border-white/10 transition-transform hover:scale-105"
                    />
                  ))}
                </div>
              </div>

              <form onSubmit={handleApplyCustomHex} noValidate className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                  Özel HEX
                </label>
                <div className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    style={{
                      backgroundColor: normalizeHexColorInput(customHexInput) || 'transparent',
                    }}
                    className="h-7 w-7 shrink-0 rounded-md border border-[var(--border-strong)]"
                  />
                  <input
                    type="text"
                    value={customHexInput}
                    onChange={(e) => {
                      setCustomHexInput(e.target.value);
                      if (customHexError) setCustomHexError(null);
                    }}
                    placeholder="#1D4E42"
                    maxLength={7}
                    aria-label="Özel HEX renk kodu"
                    className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 text-xs font-mono-tabular text-[var(--text-primary)]"
                  />
                  <button
                    type="submit"
                    className="h-8 shrink-0 rounded-lg bg-[var(--accent-primary)] px-2.5 text-xs font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors"
                  >
                    Uygula
                  </button>
                </div>
                {customHexError && (
                  <p role="alert" className="text-[11px] text-[var(--status-danger)]">
                    {customHexError}
                  </p>
                )}
              </form>

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyColorOrHighlight('color', null)}
                className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
              >
                <Eraser className="h-3.5 w-3.5 shrink-0" />
                <span>Rengi temizle</span>
              </button>
            </>
          ) : (
            <>
              <div className="grid grid-cols-4 gap-2">
                {HIGHLIGHT_COLOR_PALETTE.map((swatch) => (
                  <button
                    key={swatch.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyColorOrHighlight('backgroundColor', swatch.value)}
                    title={swatch.label}
                    aria-label={swatch.label}
                    style={{ backgroundColor: swatch.swatchPreview }}
                    className="flex h-8 w-full items-center justify-center rounded-lg border border-black/10 text-[11px] font-semibold text-[#1A1D1B] transition-transform hover:scale-105"
                  >
                    A
                  </button>
                ))}
              </div>

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyColorOrHighlight('backgroundColor', null)}
                className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
              >
                <Eraser className="h-3.5 w-3.5 shrink-0" />
                <span>Vurguyu temizle</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Horizontal Divider Style Selector Popover */}
      {dividerPicker && (
        <div
          ref={dividerPopoverRef}
          role="dialog"
          aria-label="Ayırıcı çizgi stili seçin"
          style={{
            left: `${dividerPicker.left}px`,
            width: `${dividerPicker.width}px`,
            ...(dividerPicker.top !== undefined ? { top: `${dividerPicker.top}px` } : {}),
            ...(dividerPicker.bottom !== undefined ? { bottom: `${dividerPicker.bottom}px` } : {}),
          }}
          className="fixed z-50 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 shadow-[var(--shadow-popover)] space-y-2"
        >
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Ayırıcı Çizgi Ekle
            </span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setDividerPicker(null)}
              aria-label="Ayırıcı menüsünü kapat"
              className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-1">
            {(
              [
                {
                  style: 'thin',
                  label: 'İnce düz çizgi',
                  lineClass: 'border-t border-[var(--border-strong)]',
                },
                {
                  style: 'medium',
                  label: 'Belirgin çizgi',
                  lineClass: 'border-t-2 border-[var(--text-muted)]',
                },
                {
                  style: 'dashed',
                  label: 'Kesikli çizgi',
                  lineClass: 'border-t border-dashed border-[var(--text-muted)]',
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.style}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleInsertDivider(opt.style)}
                className="w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-subtle)] transition-colors space-y-1.5"
              >
                <span className="block text-xs font-medium text-[var(--text-primary)]">
                  {opt.label}
                </span>
                <span aria-hidden="true" className={`block w-full ${opt.lineClass}`} />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Selected Image / Video Frame, Corner Resize Handles & Image Edit Icon Toggle */}
      {(selectedImageEl || (selectedVideoEl && playingVideoEl !== selectedVideoEl)) &&
        mediaOverlayRect &&
        mediaOverlayRect.visible &&
        !draggingBlockState && (
          <div
            ref={mediaOverlayRef}
            style={{
              top: `${mediaOverlayRect.top}px`,
              left: `${mediaOverlayRect.left}px`,
              width: `${mediaOverlayRect.width}px`,
              height: `${mediaOverlayRect.height}px`,
              borderRadius: `${mediaOverlayRect.radiusPx}px`,
            }}
            className="pointer-events-none fixed z-20 ring-2 ring-[var(--accent-primary)] ring-offset-2 ring-offset-[var(--bg-canvas)]"
          >
            {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
              const posClass =
                corner === 'nw'
                  ? '-top-2 -left-2 cursor-nwse-resize'
                  : corner === 'ne'
                    ? '-top-2 -right-2 cursor-nesw-resize'
                    : corner === 'sw'
                      ? '-bottom-2 -left-2 cursor-nesw-resize'
                      : '-bottom-2 -right-2 cursor-nwse-resize';
              return (
                <button
                  key={corner}
                  type="button"
                  tabIndex={-1}
                  aria-label="Boyutu yeniden ayarla"
                  onPointerDown={(e) => startMediaCornerResize(corner, e)}
                  className={`pointer-events-auto absolute ${posClass} flex h-5 w-5 items-center justify-center touch-none`}
                >
                  <span className="h-3 w-3 rounded-full border-2 border-[var(--accent-primary)] bg-[var(--bg-surface)] shadow-sm" />
                </button>
              );
            })}

            {selectedImageEl && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onTouchStart={(e) => {
                  e.stopPropagation();
                }}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsImagePanelOpen((prev) => !prev);
                }}
                title={isImagePanelOpen ? 'Görsel düzenleme panelini kapat' : 'Görseli düzenle'}
                aria-label={isImagePanelOpen ? 'Görsel düzenleme panelini kapat' : 'Görseli düzenle'}
                aria-expanded={isImagePanelOpen}
                className={`pointer-events-auto absolute ${
                  mediaOverlayRect.width < 110 ? '-bottom-9 right-0' : 'bottom-1.5 right-5'
                } flex h-7 w-7 items-center justify-center rounded-lg border shadow-sm backdrop-blur-sm transition-colors touch-manipulation ${
                  isImagePanelOpen
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-on-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

      {/* Direct Inline Image Caption Editor Anchored Directly Below the Selected Image */}
      {selectedImageEl && isCaptionEditing && mediaOverlayRect && mediaOverlayRect.visible && !draggingBlockState && (() => {
        const editorBoxWidth = Math.max(
          210,
          Math.min(mediaOverlayRect.width, window.innerWidth - 24),
        );
        const editorLeft = Math.max(
          12,
          Math.min(
            Math.round(mediaOverlayRect.left + mediaOverlayRect.width / 2 - editorBoxWidth / 2),
            window.innerWidth - editorBoxWidth - 12,
          ),
        );
        const bottomLimit =
          !isDesktopViewport && toolbarRef.current
            ? toolbarRef.current.getBoundingClientRect().top - 8
            : window.innerHeight - 12;
        const editorTop = Math.max(
          60,
          Math.min(mediaOverlayRect.top + mediaOverlayRect.height + 6, Math.round(bottomLimit - 84)),
        );

        return (
          <div
            ref={captionEditorRef}
            style={{
              top: `${editorTop}px`,
              left: `${editorLeft}px`,
              width: `${editorBoxWidth}px`,
            }}
            className="fixed z-40 rounded-xl border border-[var(--accent-primary)]/45 bg-[var(--bg-surface)]/96 backdrop-blur-md px-2.5 py-2 shadow-[var(--shadow-popover)] space-y-1.5"
          >
            <textarea
              ref={captionInputRef}
              rows={1}
              maxLength={400}
              value={captionDraft}
              onChange={(e) => {
                setCaptionDraft(e.target.value);
                e.currentTarget.style.height = 'auto';
                e.currentTarget.style.height = `${Math.min(120, Math.max(32, e.currentTarget.scrollHeight))}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  saveCaptionEdit();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setIsCaptionEditing(false);
                  setCaptionDraft('');
                }
              }}
              placeholder="Görsel alt yazısı ekle…"
              aria-label="Görsel alt yazısı"
              className="w-full resize-none overflow-y-auto bg-transparent text-center text-[13px] leading-[1.45] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)] text-[11px]">
              {selectedImageCaption ? (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => saveCaptionEdit('')}
                  className="rounded-md px-2 py-1 font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] transition-colors"
                >
                  Alt yazıyı sil
                </button>
              ) : (
                <span className="text-[10.5px] text-[var(--text-muted)]">Enter ile kaydet</span>
              )}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setIsCaptionEditing(false);
                    setCaptionDraft('');
                  }}
                  className="rounded-md px-2 py-1 font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => saveCaptionEdit()}
                  className="rounded-md bg-[var(--accent-primary)] px-2.5 py-1 font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors"
                >
                  Kaydet
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Drag-and-Drop Reorder Insertion Line + Floating Preview Ghost */}
      {draggingBlockState && (
        <>
          {draggingBlockState.canDrop && (
            <div
              aria-hidden="true"
              style={{
                top: `${draggingBlockState.indicatorTop}px`,
                left: `${draggingBlockState.indicatorLeft}px`,
                width: `${draggingBlockState.indicatorWidth}px`,
              }}
              className="pointer-events-none fixed z-50 -translate-y-1/2 flex items-center"
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--accent-primary)] ring-2 ring-[var(--bg-canvas)]" />
              <span className="h-[3px] flex-1 rounded-full bg-[var(--accent-primary)] shadow-sm" />
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--accent-primary)] ring-2 ring-[var(--bg-canvas)]" />
            </div>
          )}

          <div
            aria-hidden="true"
            style={{
              left: `${Math.max(12, Math.min(draggingBlockState.ghostX - 72, window.innerWidth - 168))}px`,
              top: `${Math.max(60, draggingBlockState.ghostY - 54)}px`,
            }}
            className="pointer-events-none fixed z-50 flex w-40 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 p-1.5 shadow-[var(--shadow-popover)] backdrop-blur-sm"
          >
            {draggingBlockState.blockType === 'image' && draggingBlockState.previewSrc ? (
              <img
                src={draggingBlockState.previewSrc}
                alt=""
                className="h-8 w-8 shrink-0 rounded-lg object-cover"
              />
            ) : draggingBlockState.blockType === 'video' ? (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)]">
                <Video className="h-4 w-4" />
              </span>
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                <SeparatorHorizontal className="h-4 w-4" />
              </span>
            )}
            <span className="min-w-0 truncate text-[11px] font-medium text-[var(--text-primary)]">
              {draggingBlockState.canDrop ? 'Buraya bırak' : draggingBlockState.label}
            </span>
          </div>
        </>
      )}

      {/* Compact Floating Image Controls (Opens on Edit Icon Tap) */}
      {selectedImageEl && isImagePanelOpen && mediaOverlayRect && !draggingBlockState && (
        <div
          ref={blockControlsRef}
          role="toolbar"
          aria-label="Görsel düzenleme kontrolleri"
          style={
            typeof window !== 'undefined' && window.innerWidth >= 1024
              ? {
                  left: `${Math.max(
                    12,
                    Math.min(
                      mediaOverlayRect.left + mediaOverlayRect.width / 2 - 190,
                      window.innerWidth - 392,
                    ),
                  )}px`,
                  top: `${
                    mediaOverlayRect.top > (selectedImageSource ? 220 : 170)
                      ? Math.max(64, mediaOverlayRect.top - (selectedImageSource ? 162 : 128))
                      : Math.min(window.innerHeight - 150, mediaOverlayRect.top + mediaOverlayRect.height + 12)
                  }px`,
                  width: `${Math.min(380, window.innerWidth - 24)}px`,
                }
              : {
                  left: '8px',
                  right: '8px',
                  bottom: `${Math.max(
                    12,
                    typeof window !== 'undefined' && toolbarRef.current
                      ? Math.round(window.innerHeight - toolbarRef.current.getBoundingClientRect().top + 8)
                      : 118,
                  )}px`,
                }
          }
          className="fixed z-40 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/98 backdrop-blur-md p-2 shadow-[var(--shadow-popover)] space-y-1.5"
        >
          {/* Row 1: Proportional Size Controls + Close */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applySelectedImageUpdate({ width: imageAttrs.width - 10 })}
              disabled={imageAttrs.width <= 20}
              title="Görseli küçült"
              aria-label="Görseli küçült"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-35"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <input
              type="range"
              min={20}
              max={100}
              step={5}
              value={imageAttrs.width}
              aria-label="Görsel genişliği"
              onChange={(e) =>
                applySelectedImageUpdate({ width: Number(e.target.value) }, false)
              }
              onPointerUp={() => applySelectedImageUpdate({}, true)}
              onKeyUp={() => applySelectedImageUpdate({}, true)}
              className="h-1.5 flex-1 min-w-[72px] cursor-pointer accent-[var(--accent-primary)]"
            />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applySelectedImageUpdate({ width: imageAttrs.width + 10 })}
              disabled={imageAttrs.width >= 100}
              title="Görseli büyüt"
              aria-label="Görseli büyüt"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-35"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <span className="w-9 text-right text-[11px] font-medium tabular-nums text-[var(--text-secondary)] shrink-0">
              %{imageAttrs.width}
            </span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setIsImagePanelOpen(false)}
              title="Paneli kapat"
              aria-label="Görsel düzenleme panelini kapat"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Row 2: Alignment + Icon-only Crop, Replace & Delete */}
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--border-subtle)]">
            <div className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
              {(
                [
                  { value: 'left', label: 'Sola hizala', icon: AlignLeft },
                  { value: 'center', label: 'Ortala', icon: AlignCenter },
                  { value: 'right', label: 'Sağa hizala', icon: AlignRight },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = imageAttrs.align === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applySelectedImageUpdate({ align: item.value })}
                    title={item.label}
                    aria-label={item.label}
                    aria-pressed={active}
                    className={`flex h-7 w-8 items-center justify-center rounded-md transition-colors ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isImageProcessing}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void openCropModalForSelectedImage()}
                title="Görseli kırp"
                aria-label="Görseli kırp"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors disabled:opacity-45"
              >
                <Crop className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={isImageProcessing}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => openImagePicker(selectedImageEl)}
                title="Görseli değiştir"
                aria-label="Görseli değiştir"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors disabled:opacity-45"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={deleteSelectedBlock}
                title="Görseli sil"
                aria-label="Görseli sil"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Row 2.5: Image Caption Action */}
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => openCaptionEditorForImage(selectedImageEl)}
              className="inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <Captions className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
              <span className="truncate">
                {selectedImageCaption ? 'Alt yazıyı düzenle' : 'Alt yazı ekle'}
              </span>
            </button>
            {selectedImageCaption && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => saveCaptionEdit('')}
                title="Alt yazıyı sil"
                aria-label="Alt yazıyı sil"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Row 3: Stock Image Source, Contributor & License Attribution */}
          {selectedImageSource && (
            <div
              title={selectedImageSource.description || selectedImageSource.fileName || undefined}
              className="flex flex-col gap-0.5 pt-1.5 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]"
            >
              <div className="truncate">
                Kaynak:{' '}
                {selectedImageSource.sourceUrl ? (
                  <a
                    href={selectedImageSource.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[var(--text-secondary)] hover:text-[var(--accent-text)] underline underline-offset-2"
                  >
                    {selectedImageSource.provider === 'pixabay' ? 'Pixabay' : 'Wikimedia Commons'}
                  </a>
                ) : (
                  <span className="font-medium text-[var(--text-secondary)]">
                    {selectedImageSource.provider === 'pixabay' ? 'Pixabay' : 'Wikimedia Commons'}
                  </span>
                )}
                {' · '}Katkıda bulunan:{' '}
                {selectedImageSource.photographerUrl ? (
                  <a
                    href={selectedImageSource.photographerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[var(--text-secondary)] hover:text-[var(--accent-text)] underline underline-offset-2"
                  >
                    {selectedImageSource.photographerName}
                  </a>
                ) : (
                  <span className="font-medium text-[var(--text-secondary)]">
                    {selectedImageSource.photographerName}
                  </span>
                )}
              </div>
              {(selectedImageSource.licenseName || selectedImageSource.fileName) && (
                <div className="flex items-center justify-between gap-2 truncate">
                  {selectedImageSource.licenseName && (
                    <span className="truncate">
                      Lisans:{' '}
                      {selectedImageSource.licenseUrl ? (
                        <a
                          href={selectedImageSource.licenseUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-[var(--text-secondary)] hover:text-[var(--accent-text)] underline underline-offset-2"
                        >
                          {selectedImageSource.licenseName}
                        </a>
                      ) : (
                        <span className="font-medium text-[var(--text-secondary)]">
                          {selectedImageSource.licenseName}
                        </span>
                      )}
                    </span>
                  )}
                  {selectedImageSource.fileName && (
                    <span className="truncate max-w-[175px] opacity-80">
                      {selectedImageSource.fileName}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Floating YouTube Video Controls */}
      {selectedVideoEl && mediaOverlayRect && !draggingBlockState && (
        <div
          ref={blockControlsRef}
          role="toolbar"
          aria-label="Video düzenleme kontrolleri"
          style={
            typeof window !== 'undefined' && window.innerWidth >= 1024
              ? {
                  left: `${Math.max(
                    12,
                    Math.min(
                      mediaOverlayRect.left + mediaOverlayRect.width / 2 - 205,
                      window.innerWidth - 422,
                    ),
                  )}px`,
                  top: `${
                    mediaOverlayRect.top > 195
                      ? Math.max(64, mediaOverlayRect.top - 108)
                      : Math.min(window.innerHeight - 130, mediaOverlayRect.top + mediaOverlayRect.height + 12)
                  }px`,
                  width: `${Math.min(410, window.innerWidth - 24)}px`,
                }
              : {
                  left: '8px',
                  right: '8px',
                  bottom: `${Math.max(
                    12,
                    typeof window !== 'undefined' && toolbarRef.current
                      ? Math.round(window.innerHeight - toolbarRef.current.getBoundingClientRect().top + 8)
                      : 118,
                  )}px`,
                }
          }
          className="fixed z-40 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/98 backdrop-blur-md p-2.5 shadow-[var(--shadow-popover)] space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
              {(
                [
                  { value: 'left', label: 'Sola hizala', icon: AlignLeft },
                  { value: 'center', label: 'Ortala', icon: AlignCenter },
                  { value: 'right', label: 'Sağa hizala', icon: AlignRight },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = videoAttrs.align === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applySelectedVideoUpdate({ align: item.value })}
                    title={item.label}
                    aria-label={item.label}
                    aria-pressed={active}
                    className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                );
              })}
            </div>

            <div className="flex flex-1 min-w-[170px] items-center gap-1.5">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applySelectedVideoUpdate({ width: videoAttrs.width - 10 })}
                disabled={videoAttrs.width <= 30}
                title="Videoyu küçült"
                aria-label="Videoyu küçült"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-35"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <input
                type="range"
                min={30}
                max={100}
                step={5}
                value={videoAttrs.width}
                aria-label="Video genişliği"
                onChange={(e) =>
                  applySelectedVideoUpdate({ width: Number(e.target.value) }, false)
                }
                onPointerUp={() => applySelectedVideoUpdate({}, true)}
                onKeyUp={() => applySelectedVideoUpdate({}, true)}
                className="h-1.5 flex-1 min-w-[68px] cursor-pointer accent-[var(--accent-primary)]"
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applySelectedVideoUpdate({ width: videoAttrs.width + 10 })}
                disabled={videoAttrs.width >= 100}
                title="Videoyu büyüt"
                aria-label="Videoyu büyüt"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-35"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <span className="w-10 text-right text-[11.5px] font-medium tabular-nums text-[var(--text-secondary)] shrink-0">
                %{videoAttrs.width}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                setPlayingVideoEl((prev) => (prev === selectedVideoEl ? null : selectedVideoEl))
              }
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                playingVideoEl === selectedVideoEl
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {playingVideoEl === selectedVideoEl ? (
                <>
                  <MoveVertical className="h-3.5 w-3.5 shrink-0" />
                  <span>Sürükle / Düzenle</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 shrink-0" />
                  <span>Oynat</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => openVideoPopover(selectedVideoEl)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                <span>Bağlantıyı Değiştir</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={deleteSelectedBlock}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] transition-colors whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <span>Sil</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Horizontal Divider Style & Delete Controls */}
      {selectedDividerEl && mediaOverlayRect && !draggingBlockState && (
        <div
          ref={blockControlsRef}
          role="toolbar"
          aria-label="Ayırıcı çizgi kontrolleri"
          style={
            typeof window !== 'undefined' && window.innerWidth >= 1024
              ? {
                  left: `${Math.max(
                    12,
                    Math.min(
                      mediaOverlayRect.left + mediaOverlayRect.width / 2 - 145,
                      window.innerWidth - 302,
                    ),
                  )}px`,
                  top: `${
                    mediaOverlayRect.top > 125
                      ? Math.max(64, mediaOverlayRect.top - 52)
                      : Math.min(window.innerHeight - 64, mediaOverlayRect.top + mediaOverlayRect.height + 10)
                  }px`,
                }
              : {
                  left: '8px',
                  right: '8px',
                  bottom: `${Math.max(
                    12,
                    typeof window !== 'undefined' && toolbarRef.current
                      ? Math.round(window.innerHeight - toolbarRef.current.getBoundingClientRect().top + 8)
                      : 118,
                  )}px`,
                }
          }
          className="fixed z-40 flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/98 backdrop-blur-md p-1.5 shadow-[var(--shadow-popover)]"
        >
          <div className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
            {(
              [
                { value: 'thin', label: 'İnce' },
                { value: 'medium', label: 'Belirgin' },
                { value: 'dashed', label: 'Kesikli' },
              ] as const
            ).map((opt) => {
              const active = dividerStyleAttr === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applySelectedDividerStyle(opt.value)}
                  aria-pressed={active}
                  className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={deleteSelectedBlock}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] transition-colors whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span>Sil</span>
          </button>
        </div>
      )}

      {/* Desktop-Only Compact Oval Floating Mini Formatting Popup on Word Double-Click */}
      {isDesktopViewport && canEditCanvas && inlineFormattingPopup && (
        <div
          ref={inlinePopupRef}
          role="toolbar"
          aria-label="Hızlı metin biçimlendirme"
          style={{
            left: `${inlineFormattingPopup.left}px`,
            top: `${inlineFormattingPopup.top}px`,
          }}
          className="fixed z-50 hidden lg:inline-flex items-center gap-0.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 backdrop-blur-md px-1.5 py-1 shadow-[var(--shadow-popover)] whitespace-nowrap"
        >
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyInlinePopupCommand('bold')}
            aria-pressed={inlineFormattingPopup.bold}
            title="Kalın (Ctrl+B)"
            aria-label="Kalın"
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
              inlineFormattingPopup.bold
                ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyInlinePopupCommand('italic')}
            aria-pressed={inlineFormattingPopup.italic}
            title="İtalik (Ctrl+I)"
            aria-label="İtalik"
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
              inlineFormattingPopup.italic
                ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyInlinePopupCommand('strikeThrough')}
            aria-pressed={inlineFormattingPopup.strikethrough}
            title="Üstü Çizili"
            aria-label="Üstü Çizili"
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
              inlineFormattingPopup.strikethrough
                ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Strikethrough className="h-3.5 w-3.5" />
          </button>

          <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />

          <button
            ref={inlinePopupTextColorBtnRef}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => toggleColorPicker('text', inlinePopupTextColorBtnRef.current)}
            aria-expanded={colorPicker?.mode === 'text'}
            title="Metin Rengi"
            aria-label="Metin Rengi"
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
              colorPicker?.mode === 'text' || inlineFormattingPopup.hasTextColor
                ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            <TextColorIcon indicatorColor={activeStyles.color} className="h-3.5 w-3.5" />
          </button>
          <button
            ref={inlinePopupHighlightBtnRef}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => toggleColorPicker('highlight', inlinePopupHighlightBtnRef.current)}
            aria-expanded={colorPicker?.mode === 'highlight'}
            title="Vurgu Rengi"
            aria-label="Vurgu Rengi"
            className={`relative flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
              colorPicker?.mode === 'highlight' || inlineFormattingPopup.hasHighlightColor
                ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Highlighter className="h-3.5 w-3.5" />
            {activeStyles.backgroundColor && (
              <span
                aria-hidden="true"
                style={{ backgroundColor: activeStyles.backgroundColor }}
                className="absolute bottom-1 left-2 right-2 h-[2px] rounded-full opacity-90"
              />
            )}
          </button>

          <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleInlinePopupAddLink}
            title="Bağlantı Ekle"
            aria-label="Bağlantı Ekle"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={applyInlinePopupClearFormatting}
            title="Biçimlendirmeyi Temizle"
            aria-label="Biçimlendirmeyi Temizle"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
          >
            <RemoveFormatting className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <ImageSourceModal
        open={imageSourceModal.open}
        mode={imageSourceModal.mode}
        modalTitle={
          imageSourceModal.purpose === 'cover'
            ? note.coverImageId
              ? 'Sayfa Kapağını Değiştir'
              : 'Sayfa Kapağı Seç'
            : undefined
        }
        allowAtlasLibrary={imageSourceModal.purpose === 'cover'}
        workspaceImageIds={imageSourceModal.purpose === 'cover' ? workspaceImageIds : undefined}
        isProcessing={isImageProcessing}
        onClose={() => {
          if (!isImageProcessing) {
            imagePickerPurposeRef.current = 'inline';
            replacingImageFigureRef.current = null;
            setImageSourceModal({
              open: false,
              purpose: 'inline',
              mode: 'insert',
              targetFigure: null,
            });
          }
        }}
        onPickDeviceFile={handlePickDeviceFileFromModal}
        onDropDeviceFile={handleDropDeviceFileFromModal}
        onSelectExistingImage={
          imageSourceModal.purpose === 'cover' ? handleSelectExistingImageForCover : undefined
        }
        onSelectStockImage={handleSelectStockImage}
      />

      <ImageCropModal
        open={Boolean(cropTarget)}
        imageSource={cropTarget?.imageSource ?? null}
        imageAlt={cropTarget?.imageAlt}
        mimeType={cropTarget?.mimeType}
        onCancel={() => setCropTarget(null)}
        onApply={handleApplyCrop}
      />

      <CoverEditorModal
        open={Boolean(coverEditorTarget)}
        imageSource={coverEditorTarget?.imageSource ?? null}
        imageAlt={`${title || 'Sayfa'} kapak önizlemesi`}
        initialAspectRatio={coverEditorTarget?.aspectRatio}
        initialPositionX={coverEditorTarget?.positionX}
        initialPositionY={coverEditorTarget?.positionY}
        initialScale={coverEditorTarget?.scale}
        attribution={coverEditorTarget?.attribution}
        noteTitlePreview={title}
        isSaving={isCoverSaving}
        onCancel={() => {
          if (!isCoverSaving) {
            setCoverEditorTarget(null);
          }
        }}
        onApply={handleApplyCoverEditor}
      />

      <ConfirmDialog
        open={confirmRemoveCoverOpen}
        title="Kapak görselini kaldır"
        description="Kapak görselini kaldırmak istediğinize emin misiniz?"
        confirmLabel="Kapak Görselini Kaldır"
        cancelLabel="Vazgeç"
        destructive
        onConfirm={() => {
          setConfirmRemoveCoverOpen(false);
          handleRemoveCover();
        }}
        onCancel={() => setConfirmRemoveCoverOpen(false)}
      />
    </div>
  );
};
