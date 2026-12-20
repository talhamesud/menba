import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { findTurkishMatchRanges } from '../utils/searchHighlight';

interface HighlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface MeasuredMatch {
  index: number;
  rects: HighlightRect[];
  anchorTopDoc: number;
  anchorHeight: number;
}

interface EditorSearchHighlightOverlayProps {
  editorRef: React.RefObject<HTMLDivElement | null>;
  query: string;
  seq: number;
  noteId: string;
  onDismiss: () => void;
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'INPUT', 'TEXTAREA', 'SELECT', 'NOSCRIPT']);
const MAX_HIGHLIGHT_MATCHES = 200;

function collectMatchesInElement(
  editor: HTMLElement,
  overlayRect: DOMRect,
  query: string,
): MeasuredMatch[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const matches: MeasuredMatch[] = [];
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || SKIP_TAGS.has(parent.tagName)) {
        return NodeFilter.FILTER_REJECT;
      }
      if (!node.nodeValue || !node.nodeValue.trim()) {
        return NodeFilter.FILTER_SKIP;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let current = walker.nextNode();
  while (current && matches.length < MAX_HIGHLIGHT_MATCHES) {
    const textNode = current as Text;
    const text = textNode.nodeValue || '';
    const remainingBudget = MAX_HIGHLIGHT_MATCHES - matches.length;
    const ranges = findTurkishMatchRanges(text, trimmed, remainingBudget);

    for (const r of ranges) {
      try {
        const domRange = document.createRange();
        domRange.setStart(textNode, r.start);
        domRange.setEnd(textNode, r.end);
        const clientRects = Array.from(domRange.getClientRects()).filter(
          (rect) => rect.width > 0.5 && rect.height > 0.5,
        );
        if (clientRects.length === 0) continue;

        const mappedRects: HighlightRect[] = clientRects.map((rect) => ({
          top: rect.top - overlayRect.top,
          left: rect.left - overlayRect.left,
          width: rect.width,
          height: rect.height,
        }));

        const firstRect = clientRects[0];
        matches.push({
          index: matches.length,
          rects: mappedRects,
          anchorTopDoc: firstRect.top + window.scrollY,
          anchorHeight: firstRect.height,
        });
      } catch {
        // Skip invalid text range safely
      }
    }

    current = walker.nextNode();
  }

  return matches;
}

export const EditorSearchHighlightOverlay: React.FC<EditorSearchHighlightOverlayProps> = ({
  editorRef,
  query,
  seq,
  noteId,
  onDismiss,
}) => {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [matches, setMatches] = useState<MeasuredMatch[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pulseKey, setPulseKey] = useState(0);
  const pendingScrollSeqRef = useRef<string | null>(null);
  const hasScrolledForCurrentSeqRef = useRef(false);

  const trimmedQuery = query.trim();

  const scrollToMatch = useCallback((match: MeasuredMatch | undefined, behavior: ScrollBehavior) => {
    if (!match) return;
    const viewportH = window.innerHeight || 720;
    const isMobile = window.innerWidth < 1024;
    const visualOffset = isMobile ? viewportH * 0.38 : viewportH * 0.42;
    const targetTop = Math.max(0, match.anchorTopDoc - visualOffset + match.anchorHeight / 2);
    window.scrollTo({ top: targetTop, behavior });
  }, []);

  const remeasure = useCallback(
    (scrollTargetIndex?: number, behavior: ScrollBehavior = 'smooth') => {
      const editor = editorRef.current;
      const overlay = overlayRef.current;
      if (!editor || !overlay || !trimmedQuery) {
        setMatches([]);
        return 0;
      }

      const overlayRect = overlay.getBoundingClientRect();
      const nextMatches = collectMatchesInElement(editor, overlayRect, trimmedQuery);
      setMatches(nextMatches);

      if (scrollTargetIndex !== undefined && nextMatches.length > 0) {
        const clamped = Math.max(0, Math.min(nextMatches.length - 1, scrollTargetIndex));
        setActiveIndex(clamped);
        scrollToMatch(nextMatches[clamped], behavior);
      } else {
        setActiveIndex((prev) =>
          nextMatches.length === 0 ? 0 : Math.min(prev, nextMatches.length - 1),
        );
      }

      return nextMatches.length;
    },
    [editorRef, trimmedQuery, scrollToMatch],
  );

  // Trigger fresh highlight & scroll-to-first-match whenever note/query/seq changes
  useLayoutEffect(() => {
    if (!trimmedQuery) {
      setMatches([]);
      setActiveIndex(0);
      return;
    }

    const token = `${noteId}|${trimmedQuery}|${seq}`;
    if (pendingScrollSeqRef.current !== token) {
      pendingScrollSeqRef.current = token;
      hasScrolledForCurrentSeqRef.current = false;
      setActiveIndex(0);
      setPulseKey((k) => k + 1);
    }

    const runInitialMeasure = (attempt: number) => {
      const count = remeasure(
        !hasScrolledForCurrentSeqRef.current ? 0 : undefined,
        attempt === 0 ? 'auto' : 'smooth',
      );
      if (count > 0) {
        hasScrolledForCurrentSeqRef.current = true;
      }
    };

    const rafId = window.requestAnimationFrame(() => runInitialMeasure(0));
    // Re-measure after image hydration / layout shifts on long notes
    const t1 = window.setTimeout(() => {
      remeasure(hasScrolledForCurrentSeqRef.current ? undefined : 0, 'smooth');
    }, 260);
    const t2 = window.setTimeout(() => {
      remeasure(hasScrolledForCurrentSeqRef.current ? undefined : 0, 'smooth');
    }, 780);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [noteId, trimmedQuery, seq, remeasure]);

  // Keep overlay rects aligned on resize, editor content updates, and image load events
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !trimmedQuery) return;

    let rafPending = false;
    const schedule = () => {
      if (rafPending) return;
      rafPending = true;
      window.requestAnimationFrame(() => {
        rafPending = false;
        remeasure();
      });
    };

    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    resizeObserver?.observe(editor);

    const mutationObserver =
      typeof MutationObserver !== 'undefined' ? new MutationObserver(schedule) : null;
    mutationObserver?.observe(editor, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    const onImageLoad = () => {
      schedule();
    };

    editor.addEventListener('load', onImageLoad, true);
    window.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('resize', schedule);

    return () => {
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      editor.removeEventListener('load', onImageLoad, true);
      window.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
    };
  }, [editorRef, trimmedQuery, remeasure]);

  // Dismiss on Escape key
  useEffect(() => {
    if (!trimmedQuery) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [trimmedQuery, onDismiss]);

  const jumpToMatch = (nextIdx: number) => {
    if (matches.length === 0) return;
    const wrapped = (nextIdx + matches.length) % matches.length;
    setActiveIndex(wrapped);
    setPulseKey((k) => k + 1);
    scrollToMatch(matches[wrapped], 'smooth');
  };

  if (!trimmedQuery) return null;

  return (
    <>
      <div
        ref={overlayRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 overflow-visible"
      >
        {matches.map((match) => {
          const isActive = match.index === activeIndex;
          return match.rects.map((rect, rectIdx) => (
            <span
              key={`${match.index}-${rectIdx}-${isActive ? pulseKey : 0}`}
              data-active={isActive ? 'true' : undefined}
              className="menba-search-highlight-rect"
              style={{
                top: `${rect.top}px`,
                left: `${rect.left}px`,
                width: `${rect.width}px`,
                height: `${rect.height}px`,
              }}
            />
          ));
        })}
      </div>

      {/* Floating match navigation bar */}
      <div
        role="region"
        aria-label="Not içi arama eşleşmeleri"
        className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] lg:bottom-6 right-4 lg:right-8 z-40 flex items-center gap-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 backdrop-blur-md px-2.5 py-1.5 shadow-[var(--shadow-popover)]"
      >
        <Search className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)] ml-0.5" />
        <span className="max-w-[120px] truncate text-xs font-medium text-[var(--text-primary)]">
          “{trimmedQuery}”
        </span>
        <span className="mx-1 h-3.5 w-px bg-[var(--border-subtle)]" aria-hidden="true" />
        <span className="tabular-nums text-[11.5px] font-medium text-[var(--text-secondary)] whitespace-nowrap">
          {matches.length > 0 ? `${activeIndex + 1} / ${matches.length}` : '0 eşleşme'}
        </span>

        {matches.length > 1 && (
          <div className="flex items-center gap-0.5 ml-1">
            <button
              type="button"
              onClick={() => jumpToMatch(activeIndex - 1)}
              aria-label="Önceki eşleşme"
              title="Önceki eşleşme"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            >
              <ChevronUp className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => jumpToMatch(activeIndex + 1)}
              aria-label="Sonraki eşleşme"
              title="Sonraki eşleşme"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Vurguyu kapat"
          title="Vurguyu kapat"
          className="ml-0.5 flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </>
  );
};
