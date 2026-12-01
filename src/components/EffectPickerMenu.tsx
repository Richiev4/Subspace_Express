import { Search, X } from 'lucide-react';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  EFFECT_TRACK_META,
  EFFECT_TRACK_ORDER,
  type EffectLayerKey,
  type EffectTrackMeta,
} from '../types/visualizer';

type EffectCategory = EffectTrackMeta['category'];

const CATEGORY_ORDER: { id: 'All' | EffectCategory; label: string }[] = [
  { id: 'All', label: 'All' },
  { id: 'Geometry', label: 'Geometry' },
  { id: 'Retro Amiga', label: 'Amiga' },
  { id: 'Modern FX', label: 'Modern' },
  { id: 'Space', label: 'Space' },
  { id: 'Reactive', label: 'Reactive' },
  { id: 'Post-FX', label: 'Post-FX' },
  { id: 'Overlay', label: 'Overlay' },
];

export interface EffectPickerAnchorRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface EffectPickerMenuProps {
  title: string;
  subtitle?: string;
  onSelectEffect: (effectKey: EffectLayerKey) => void;
  onClose?: () => void;
  anchorEl?: HTMLElement | null;
  getAnchorRect?: () => EffectPickerAnchorRect | null;
  align?: 'right' | 'center' | 'left';
  menuRef?: React.RefObject<HTMLDivElement | null>;
  className?: string;
  style?: React.CSSProperties;
}

const VIEWPORT_EDGE_PADDING = 8;
const ANCHOR_GAP = 6;
const MAX_MENU_HEIGHT = 440;
const MAX_GRID_HEIGHT = 256;

export function EffectPickerMenu({
  title,
  subtitle,
  onSelectEffect,
  onClose,
  anchorEl,
  getAnchorRect,
  align = 'center',
  menuRef,
  className = '',
  style,
}: EffectPickerMenuProps) {
  const [activeCategory, setActiveCategory] = useState<'All' | EffectCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const internalMenuRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const getAnchorRectRef = useRef(getAnchorRect);
  getAnchorRectRef.current = getAnchorRect;

  const isAnchored = anchorEl !== undefined || getAnchorRect !== undefined;

  const [portalPos, setPortalPos] = useState<{
    left: number;
    top: number;
    maxHeight: number;
    ready: boolean;
  }>({
    left: VIEWPORT_EDGE_PADDING,
    top: VIEWPORT_EDGE_PADDING,
    maxHeight: MAX_MENU_HEIGHT,
    ready: false,
  });

  const setCombinedMenuRef = useCallback(
    (node: HTMLDivElement | null) => {
      internalMenuRef.current = node;
      if (menuRef) {
        menuRef.current = node;
      }
    },
    [menuRef],
  );

  const trimmedQuery = searchQuery.trim().toLowerCase();

  const filteredKeys = useMemo(() => {
    return EFFECT_TRACK_ORDER.filter((key) => {
      const meta = EFFECT_TRACK_META[key];
      if (activeCategory !== 'All' && meta.category !== activeCategory) {
        return false;
      }
      if (!trimmedQuery) return true;
      return (
        meta.label.toLowerCase().includes(trimmedQuery) ||
        meta.shortLabel.toLowerCase().includes(trimmedQuery) ||
        meta.category.toLowerCase().includes(trimmedQuery)
      );
    });
  }, [activeCategory, trimmedQuery]);

  const groupedByCategory = useMemo(() => {
    const groups: { category: EffectCategory; keys: EffectLayerKey[] }[] = [];
    for (const cat of CATEGORY_ORDER) {
      if (cat.id === 'All') continue;
      const keys = filteredKeys.filter((k) => EFFECT_TRACK_META[k].category === cat.id);
      if (keys.length > 0) {
        groups.push({ category: cat.id, keys });
      }
    }
    return groups;
  }, [filteredKeys]);

  const updatePosition = useCallback(() => {
    if (!isAnchored) return;
    const menuEl = internalMenuRef.current;
    if (!menuEl) return;

    const vv = window.visualViewport;
    const vpLeft = vv?.offsetLeft ?? 0;
    const vpTop = vv?.offsetTop ?? 0;
    const vpWidth = vv?.width ?? window.innerWidth;
    const vpHeight = vv?.height ?? window.innerHeight;

    const maxAllowedWidth = Math.max(200, vpWidth - VIEWPORT_EDGE_PADDING * 2);
    const menuWidth = Math.min(menuEl.offsetWidth || 360, maxAllowedWidth);

    const gridEl = gridRef.current;
    const chromeHeight = gridEl
      ? Math.max(0, menuEl.offsetHeight - gridEl.offsetHeight)
      : 148;
    const naturalGridHeight = gridEl
      ? Math.min(MAX_GRID_HEIGHT, gridEl.scrollHeight)
      : MAX_GRID_HEIGHT;
    const desiredHeight = Math.min(MAX_MENU_HEIGHT, chromeHeight + naturalGridHeight);
    const maxViewportHeight = Math.max(140, vpHeight - VIEWPORT_EDGE_PADDING * 2);

    const rect = getAnchorRectRef.current
      ? getAnchorRectRef.current()
      : anchorEl?.getBoundingClientRect() ?? null;

    let nextTop: number;
    let nextMaxHeight = Math.min(MAX_MENU_HEIGHT, maxViewportHeight);

    if (!rect) {
      const actualHeight = Math.min(desiredHeight, nextMaxHeight);
      nextTop = vpTop + Math.max(VIEWPORT_EDGE_PADDING, (vpHeight - actualHeight) / 2);
      const nextLeft = vpLeft + Math.max(VIEWPORT_EDGE_PADDING, (vpWidth - menuWidth) / 2);
      setPortalPos((prev) =>
        prev.ready &&
        Math.abs(prev.left - nextLeft) < 0.5 &&
        Math.abs(prev.top - nextTop) < 0.5 &&
        Math.abs(prev.maxHeight - nextMaxHeight) < 0.5
          ? prev
          : { left: nextLeft, top: nextTop, maxHeight: nextMaxHeight, ready: true },
      );
      return;
    }

    const minTop = vpTop + VIEWPORT_EDGE_PADDING;
    const maxBottom = vpTop + vpHeight - VIEWPORT_EDGE_PADDING;
    const spaceAbove = rect.top - ANCHOR_GAP - minTop;
    const spaceBelow = maxBottom - (rect.bottom + ANCHOR_GAP);

    if (spaceAbove >= desiredHeight) {
      nextMaxHeight = Math.min(MAX_MENU_HEIGHT, maxViewportHeight);
      nextTop = rect.top - ANCHOR_GAP - desiredHeight;
    } else if (spaceBelow >= desiredHeight) {
      nextMaxHeight = Math.min(MAX_MENU_HEIGHT, maxViewportHeight);
      nextTop = rect.bottom + ANCHOR_GAP;
    } else if (spaceAbove >= spaceBelow) {
      nextMaxHeight = Math.min(
        maxViewportHeight,
        Math.max(Math.min(220, maxViewportHeight), spaceAbove),
      );
      const actualHeight = Math.min(desiredHeight, nextMaxHeight);
      nextTop = Math.max(minTop, rect.top - ANCHOR_GAP - actualHeight);
    } else {
      nextMaxHeight = Math.min(
        maxViewportHeight,
        Math.max(Math.min(220, maxViewportHeight), spaceBelow),
      );
      const actualHeight = Math.min(desiredHeight, nextMaxHeight);
      nextTop = Math.max(minTop, Math.min(maxBottom - actualHeight, rect.bottom + ANCHOR_GAP));
    }

    let rawLeft: number;
    if (align === 'right') {
      rawLeft = rect.right - menuWidth;
    } else if (align === 'left') {
      rawLeft = rect.left;
    } else {
      rawLeft = (rect.left + rect.right) / 2 - menuWidth / 2;
    }

    const minLeft = vpLeft + VIEWPORT_EDGE_PADDING;
    const maxLeft = vpLeft + vpWidth - VIEWPORT_EDGE_PADDING - menuWidth;
    const nextLeft = Math.max(minLeft, Math.min(Math.max(minLeft, maxLeft), rawLeft));

    setPortalPos((prev) =>
      prev.ready &&
      Math.abs(prev.left - nextLeft) < 0.5 &&
      Math.abs(prev.top - nextTop) < 0.5 &&
      Math.abs(prev.maxHeight - nextMaxHeight) < 0.5
        ? prev
        : { left: nextLeft, top: nextTop, maxHeight: nextMaxHeight, ready: true },
    );
  }, [align, anchorEl, isAnchored]);

  useLayoutEffect(() => {
    if (!isAnchored) return;
    updatePosition();

    const handleReposition = () => updatePosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', handleReposition);
    vv?.addEventListener('scroll', handleReposition);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => updatePosition());
      if (internalMenuRef.current) observer.observe(internalMenuRef.current);
      if (anchorEl) observer.observe(anchorEl);
    }

    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
      vv?.removeEventListener('resize', handleReposition);
      vv?.removeEventListener('scroll', handleReposition);
      observer?.disconnect();
    };
  }, [activeCategory, anchorEl, isAnchored, trimmedQuery, updatePosition]);

  const resolvedStyle: React.CSSProperties | undefined = isAnchored
    ? {
        position: 'fixed',
        left: `${portalPos.left}px`,
        top: `${portalPos.top}px`,
        maxHeight: `${portalPos.maxHeight}px`,
        visibility: portalPos.ready ? 'visible' : 'hidden',
        ...style,
      }
    : style;

  const menuNode = (
    <div
      ref={setCombinedMenuRef}
      role="menu"
      aria-label={title}
      style={resolvedStyle}
      className={`w-[calc(100vw-16px)] max-w-80 sm:max-w-[360px] rounded-xl bg-slate-950/95 border border-cyan-500/35 shadow-2xl p-2.5 z-50 flex flex-col gap-2 overflow-y-auto backdrop-blur-md ${className}`}
    >
      {/* Header + Search */}
      <div className="flex items-center justify-between gap-2 px-0.5 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-semibold text-slate-200 truncate">{title}</span>
          {subtitle && (
            <>
              <span className="text-slate-600 text-[10px]" aria-hidden="true">
                ·
              </span>
              <span className="text-[10px] font-mono-tabular text-cyan-300 shrink-0">
                {subtitle}
              </span>
            </>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close effect menu"
            className="p-0.5 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 transition cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Quick Search Bar */}
      <div className="relative flex items-center shrink-0">
        <Search
          className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={`Search ${EFFECT_TRACK_ORDER.length} visual effects...`}
          aria-label="Search effects"
          className="w-full bg-slate-900/90 border border-slate-700/70 focus:border-cyan-400/60 rounded-lg pl-7 pr-7 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none transition"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="Clear search"
            className="absolute right-2 text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <X className="w-3 h-3" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Category Filter Tabs */}
      <div
        role="tablist"
        aria-label="Effect categories"
        className="flex flex-wrap gap-1 pt-0.5 shrink-0"
      >
        {CATEGORY_ORDER.map((cat) => {
          const isActive = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveCategory(cat.id)}
              className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                  : 'bg-slate-900/80 text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 border border-slate-800'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Categorized 2-Column Effect Grid */}
      <div
        ref={gridRef}
        className="flex-1 min-h-0 max-h-64 overflow-y-auto pr-0.5 flex flex-col gap-2.5"
      >
        {filteredKeys.length === 0 ? (
          <div className="py-6 text-center text-[11px] text-slate-400">
            No matching effects found.
          </div>
        ) : activeCategory === 'All' && !trimmedQuery ? (
          groupedByCategory.map((group) => (
            <div key={group.category} className="flex flex-col gap-1">
              <div className="px-1 text-[10px] font-medium text-slate-400 flex items-center justify-between">
                <span>{group.category}</span>
                <span className="font-mono-tabular text-[9px] text-slate-500">
                  {group.keys.length}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {group.keys.map((key) => {
                  const meta = EFFECT_TRACK_META[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      role="menuitem"
                      onClick={() => onSelectEffect(key)}
                      title={meta.label}
                      className="text-left px-2 py-1.5 rounded-lg bg-slate-900/60 hover:bg-slate-800/95 border border-slate-800/80 hover:border-cyan-500/35 text-[11px] text-slate-200 flex items-center gap-2 cursor-pointer transition min-w-0 group"
                    >
                      <span className={`w-2 h-2 rounded-sm shrink-0 ${meta.dotClass}`} />
                      <span className="truncate font-medium group-hover:text-white">
                        {meta.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        ) : (
          <div className="grid grid-cols-2 gap-1">
            {filteredKeys.map((key) => {
              const meta = EFFECT_TRACK_META[key];
              return (
                <button
                  key={key}
                  type="button"
                  role="menuitem"
                  onClick={() => onSelectEffect(key)}
                  title={`${meta.label} (${meta.category})`}
                  className="text-left px-2 py-1.5 rounded-lg bg-slate-900/60 hover:bg-slate-800/95 border border-slate-800/80 hover:border-cyan-500/35 text-[11px] text-slate-200 flex items-center justify-between gap-1.5 cursor-pointer transition min-w-0 group"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className={`w-2 h-2 rounded-sm shrink-0 ${meta.dotClass}`} />
                    <span className="truncate font-medium group-hover:text-white">
                      {meta.shortLabel}
                    </span>
                  </span>
                  {activeCategory === 'All' && (
                    <span className="text-[9px] text-slate-400 shrink-0">{meta.category}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  if (isAnchored && typeof document !== 'undefined') {
    return createPortal(menuNode, document.body);
  }

  return menuNode;
}
