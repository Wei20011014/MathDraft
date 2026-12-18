import { t } from '../lib/i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import { blankDrawing, defaultDrawingCaption, DRAWING_CACHE_KEY, isDrawingData, type DrawingData } from '../lib/drawing'
import { browserStorage } from '../lib/browserStorage'

type DrawingHistory = { past: DrawingData[]; present: DrawingData; future: DrawingData[] };
type CachedDrawing = { drawing: DrawingData; caption: string };

function loadDrawing(initialDrawing?: DrawingData, initialCaption?: string) {
  if (initialDrawing && isDrawingData(initialDrawing)) return { drawing: structuredClone(initialDrawing), caption: initialCaption ?? defaultDrawingCaption(), snapshot: null as string | null, restored: false, warning: false };
  let snapshot: string | null = null;
  try {
    snapshot = browserStorage.getItem(DRAWING_CACHE_KEY);
    if (snapshot) {
      const cached: unknown = JSON.parse(snapshot);
      if (!cached || typeof cached !== 'object' || !isDrawingData((cached as CachedDrawing).drawing)
        || typeof (cached as CachedDrawing).caption !== 'string') throw new Error('Invalid cached drawing');
      return { drawing: (cached as CachedDrawing).drawing, caption: (cached as CachedDrawing).caption.slice(0, 120), snapshot, restored: true, warning: false };
    }
  } catch {
    return { drawing: blankDrawing(), caption: defaultDrawingCaption(), snapshot, restored: false, warning: true };
  }
  return { drawing: blankDrawing(), caption: defaultDrawingCaption(), snapshot, restored: false, warning: false };
}


export function useDrawingHistory(initialDrawing?: DrawingData, initialCaption?: string) {
  const [initial] = useState(() => loadDrawing(initialDrawing, initialCaption));
  const [history, setHistory] = useState<DrawingHistory>({ past: [], present: initial.drawing, future: [] });
  const historyRef = useRef(history); historyRef.current = history;
  const [caption, setCaptionValue] = useState(initial.caption);
  const captionRef = useRef(caption); captionRef.current = caption;

  const [cacheState, setCacheState] = useState<'unreadable' | 'restored' | 'ready' | 'conflict' | 'saved' | 'failed'>(
    initial.warning ? 'unreadable' : initial.restored ? 'restored' : 'ready'
  );
  const cacheStatus = {
    unreadable: t('无法读取上次画板暂存，原数据未覆盖。本次仍可插入草稿或下载图片。', 'Could not load the saved sketch. It remains unchanged. You can still insert or download this drawing.', 'Die gespeicherte Skizze konnte nicht geladen werden. Sie bleibt unverändert. Du kannst diese Zeichnung weiterhin einfügen oder herunterladen.'),
    restored: t('已恢复上次未插入的草图', 'Your last sketch was restored.', 'Die letzte Skizze wurde wiederhergestellt.'),
    ready: t('未插入的草图会暂存在此浏览器', 'Sketches are saved in this browser until you insert them.', 'Skizzen werden bis zum Einfügen in diesem Browser gespeichert.'),
    conflict: t('另一窗口更新了画板暂存。本次草图仍可下载或插入，暂不覆盖。', 'A different window saved another sketch. Insert or download this one to keep it.', 'Ein anderes Fenster hat eine Skizze gespeichert. Füge diese hier ein oder lade sie herunter, um sie zu behalten.'),
    saved: t('草图已暂存在此浏览器', 'Sketch saved in this browser.', 'Skizze in diesem Browser gespeichert.'),
    failed: t('暂存未成功，请下载图片或插入草稿后备份', 'Could not save this sketch. Download it or insert it and back up your draft.', 'Skizze konnte nicht gespeichert werden. Lade sie herunter oder füge sie ein und sichere den Entwurf.'),
  }[cacheState];
  const cacheError = ['unreadable', 'conflict', 'failed'].includes(cacheState);

  const dirty = useRef(false);
  const cacheSnapshot = useRef(initial.snapshot);
  const cacheBlocked = useRef(Boolean(initial.warning));
  const inserted = useRef(false);
  const mounted = useRef(true);
  const editingExisting = Boolean(initialDrawing);

  const pendingText = useRef<DrawingData | null>(null)
  const saveTemporary = useCallback(() => {
    if (editingExisting || inserted.current || !dirty.current || cacheBlocked.current) return;
    try {
      if (browserStorage.getItem(DRAWING_CACHE_KEY) !== cacheSnapshot.current) {
        cacheBlocked.current = true;
        if (mounted.current) setCacheState('conflict');
        return;
      }
      const next = JSON.stringify({ drawing: pendingText.current ?? historyRef.current.present, caption: captionRef.current });
      browserStorage.setItem(DRAWING_CACHE_KEY, next);
      cacheSnapshot.current = next; dirty.current = false;
      if (mounted.current) setCacheState('saved');
    } catch {
      if (mounted.current) setCacheState('failed');
    }
  }, [editingExisting]);


  useEffect(() => {
    mounted.current = true
    const save = () => saveTemporary()
    window.addEventListener('pagehide', save)
    return () => { mounted.current = false; saveTemporary(); window.removeEventListener('pagehide', save) }
  }, [saveTemporary])
  useEffect(() => {
    const timer = setTimeout(saveTemporary, 250)
    return () => clearTimeout(timer)
  }, [history, caption, saveTemporary])

  function setCaption(value: string) {
    captionRef.current = value
    dirty.current = true
    setCaptionValue(value)
  }
  function stageText(drawing: DrawingData | null) {
    pendingText.current = drawing
    dirty.current = true
  }
  function markInserted() {
    inserted.current = true
    try {
      if (!editingExisting && !cacheBlocked.current && browserStorage.getItem(DRAWING_CACHE_KEY) === cacheSnapshot.current) {
        browserStorage.removeItem(DRAWING_CACHE_KEY)
        cacheSnapshot.current = null
      }
    } catch { /* The inserted image is already stored in the notebook. */ }
  }

  function pushDrawing(drawing: DrawingData) {
    const current = historyRef.current;
    const next = { past: [...current.past.slice(-49), current.present], present: drawing, future: [] };
    dirty.current = true; historyRef.current = next; setHistory(next);
  }
  function undo() {
    const current = historyRef.current;
    if (!current.past.length) return;
    const next = { past: current.past.slice(0, -1), present: current.past[current.past.length - 1], future: [current.present, ...current.future] };
    dirty.current = true; historyRef.current = next; setHistory(next);
  }
  function redo() {
    const current = historyRef.current;
    if (!current.future.length) return;
    const next = { past: [...current.past, current.present], present: current.future[0], future: current.future.slice(1) };
    dirty.current = true; historyRef.current = next; setHistory(next);
  }

  return { history, historyRef, pushDrawing, undo, redo, caption, setCaption, cacheStatus, cacheError, markInserted, stageText }
}
