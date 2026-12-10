import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  EyeOff,
  FileWarning,
  Highlighter,
  MousePointer,
  StickyNote,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { Course, PdfAnnotation } from '../types';
import { loadPdfBytes } from '../lib/pdfStorage';

interface PdfAnnotatorTabProps {
  course: Course;
  onUpdateAnnotations: (annotations: PdfAnnotation[]) => void;
  onUpdateNotes: (notesMarkdown: string) => void;
  compact?: boolean;
}

export const PdfAnnotatorTab: React.FC<PdfAnnotatorTabProps> = ({
  course,
  onUpdateAnnotations,
  onUpdateNotes,
  compact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1.2);
  const [tool, setTool] = useState<'select' | 'highlight' | 'hide' | 'note'>('highlight');
  const [highlightColor, setHighlightColor] = useState('#fde047');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [drawingStart, setDrawingStart] = useState<{ x: number; y: number } | null>(null);
  const [drawingRect, setDrawingRect] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [loadingError, setLoadingError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPdfDoc(null);
    setLoadingError(null);
    setPageNum(1);

    loadPdfBytes(course.id)
      .then(async (bytes) => {
        if (cancelled) return;
        if (!bytes) {
          setLoadingError(
            "Aucun fichier PDF binaire n'est attaché à ce chapitre (tu peux écrire tes notes à droite)."
          );
          return;
        }
        const doc = await pdfjsLib.getDocument({ data: new Uint8Array(bytes) }).promise;
        if (cancelled) return;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
      })
      .catch(() => {
        if (!cancelled) setLoadingError('Impossible de charger le PDF.');
      });

    return () => {
      cancelled = true;
    };
  }, [course.id]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;

    pdfDoc.getPage(pageNum).then((page) => {
      if (cancelled || !canvasRef.current) return;
      const viewport = page.getViewport({ scale });
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      canvas.width = viewport.width;
      canvas.height = viewport.height;
      page.render({ canvasContext: ctx, viewport, canvas }).promise.catch(() => {});
    });

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNum, scale]);

  const annotations = course.pdfAnnotations ?? [];
  const pageAnnotations = annotations.filter((a) => a.page === pageNum);

  const getNormalizedPoint = (e: React.MouseEvent) => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (tool === 'select') return;
    const pt = getNormalizedPoint(e);

    if (tool === 'note') {
      const id = `note_${Date.now()}`;
      const next: PdfAnnotation = {
        id,
        page: pageNum,
        type: 'note',
        x: Math.min(0.75, pt.x),
        y: Math.min(0.88, pt.y),
        width: 0.24,
        height: 0.1,
        color: '#fef08a',
        note: 'Écris ta note ici...',
      };
      onUpdateAnnotations([...annotations, next]);
      setEditingNoteId(id);
      setTool('select');
      return;
    }

    setDrawingStart(pt);
    setDrawingRect({ x: pt.x, y: pt.y, width: 0, height: 0 });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!drawingStart || tool === 'select' || tool === 'note') return;
    const pt = getNormalizedPoint(e);
    setDrawingRect({
      x: Math.min(drawingStart.x, pt.x),
      y: Math.min(drawingStart.y, pt.y),
      width: Math.abs(pt.x - drawingStart.x),
      height: Math.abs(pt.y - drawingStart.y),
    });
  };

  const handleMouseUp = () => {
    if (!drawingRect || tool === 'select' || tool === 'note') {
      setDrawingStart(null);
      setDrawingRect(null);
      return;
    }

    if (drawingRect.width > 0.015 && drawingRect.height > 0.01) {
      const next: PdfAnnotation = {
        id: `ann_${Date.now()}`,
        page: pageNum,
        type: tool,
        x: drawingRect.x,
        y: drawingRect.y,
        width: drawingRect.width,
        height: drawingRect.height,
        color: tool === 'highlight' ? highlightColor : '#18181b',
      };
      onUpdateAnnotations([...annotations, next]);
    }
    setDrawingStart(null);
    setDrawingRect(null);
  };

  const updateNoteText = (id: string, text: string) => {
    onUpdateAnnotations(annotations.map((a) => (a.id === id ? { ...a, note: text } : a)));
  };

  const deleteAnnotation = (id: string) => {
    onUpdateAnnotations(annotations.filter((a) => a.id !== id));
  };

  return (
    <div className={compact ? 'space-y-3' : 'grid grid-cols-1 xl:grid-cols-3 gap-4'}>
      {/* Colonne PDF (2/3) */}
      <div className={compact ? 'space-y-3' : 'xl:col-span-2 space-y-3'}>
        {loadingError ? (
          <div className="p-8 rounded-xl bg-white dark:bg-zinc-900 border border-dashed border-[#d4d4d0] dark:border-zinc-700 text-center space-y-2">
            <FileWarning className="w-7 h-7 text-amber-500 mx-auto" />
            <div className="text-sm font-medium">PDF non attaché</div>
            <div className="text-xs text-[#787774]">{loadingError}</div>
          </div>
        ) : (
          <>
            <div className="p-2 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                <button
                  onClick={() => setTool('select')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 ${
                    tool === 'select'
                      ? 'bg-[#1C1B18] dark:bg-zinc-100 text-white dark:text-zinc-900'
                      : 'bg-[#f5f5f3] dark:bg-zinc-800 text-[#37352f] dark:text-zinc-300'
                  }`}
                >
                  <MousePointer className="w-3.5 h-3.5" />
                  Gérer
                </button>

                <button
                  onClick={() => setTool('highlight')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 ${
                    tool === 'highlight'
                      ? 'bg-amber-400 text-zinc-900'
                      : 'bg-[#f5f5f3] dark:bg-zinc-800 text-[#37352f] dark:text-zinc-300'
                  }`}
                >
                  <Highlighter className="w-3.5 h-3.5" />
                  Surligner
                </button>

                {tool === 'highlight' && (
                  <div className="flex items-center gap-1 px-1">
                    {['#fde047', '#86efac', '#f9a8d4'].map((c) => (
                      <button
                        key={c}
                        onClick={() => setHighlightColor(c)}
                        className={`w-4 h-4 rounded-full border ${
                          highlightColor === c ? 'ring-2 ring-indigo-600' : 'border-zinc-300'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                )}

                <button
                  onClick={() => setTool('hide')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 ${
                    tool === 'hide'
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'bg-[#f5f5f3] dark:bg-zinc-800 text-[#37352f] dark:text-zinc-300'
                  }`}
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  Cacher (Schéma)
                </button>

                {pageAnnotations.some((a) => a.type === 'hide') && (
                  <button
                    type="button"
                    onClick={() => {
                      const hides = pageAnnotations.filter((a) => a.type === 'hide');
                      const allRevealed = hides.every((a) => revealedIds[a.id]);
                      const next = { ...revealedIds };
                      hides.forEach((a) => {
                        next[a.id] = !allRevealed;
                      });
                      setRevealedIds(next);
                    }}
                    className="px-2 py-1.5 rounded-lg text-[11px] font-medium bg-[#DCE7F9] dark:bg-blue-950 text-[#1E40AF] dark:text-blue-300 tabular-nums"
                  >
                    {pageAnnotations.filter((a) => a.type === 'hide' && revealedIds[a.id]).length}/
                    {pageAnnotations.filter((a) => a.type === 'hide').length} révélés
                  </button>
                )}

                <button
                  onClick={() => setTool('note')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 ${
                    tool === 'note'
                      ? 'bg-yellow-300 text-zinc-900'
                      : 'bg-[#f5f5f3] dark:bg-zinc-800 text-[#37352f] dark:text-zinc-300'
                  }`}
                >
                  <StickyNote className="w-3.5 h-3.5" />
                  Écrire sur le PDF
                </button>
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <button
                  disabled={pageNum <= 1}
                  onClick={() => setPageNum((p) => p - 1)}
                  className="p-1 rounded border border-[#E6E4DD] dark:border-zinc-700 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-1 font-medium">
                  {pageNum}/{numPages || 1}
                </span>
                <button
                  disabled={pageNum >= numPages}
                  onClick={() => setPageNum((p) => p + 1)}
                  className="p-1 rounded border border-[#E6E4DD] dark:border-zinc-700 disabled:opacity-40"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setScale((s) => Math.max(0.7, s - 0.15))}
                  className="p-1 rounded border border-[#E6E4DD] dark:border-zinc-700"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setScale((s) => Math.min(2.0, s + 0.15))}
                  className="p-1 rounded border border-[#E6E4DD] dark:border-zinc-700"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="overflow-auto max-h-[72vh] rounded-xl border border-[#E6E4DD] dark:border-zinc-800 bg-[#ededeb] dark:bg-zinc-950 p-3 flex justify-center">
              <div className="relative inline-block shadow-md bg-white">
                <canvas ref={canvasRef} className="block" />
                <div
                  ref={overlayRef}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  className={`absolute inset-0 ${
                    tool === 'select'
                      ? 'cursor-default'
                      : tool === 'note'
                        ? 'cursor-text'
                        : 'cursor-crosshair'
                  }`}
                >
                  {pageAnnotations.map((ann) => {
                    if (ann.type === 'note') {
                      const isEditing = editingNoteId === ann.id;
                      return (
                        <div
                          key={ann.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingNoteId(ann.id);
                          }}
                          style={{
                            left: `${ann.x * 100}%`,
                            top: `${ann.y * 100}%`,
                            minWidth: '140px',
                            maxWidth: '240px',
                          }}
                          className="group absolute p-2 rounded-lg bg-yellow-200/95 border border-yellow-400 text-zinc-900 text-xs shadow-md"
                        >
                          {isEditing ? (
                            <textarea
                              autoFocus
                              rows={3}
                              value={ann.note || ''}
                              onChange={(e) => updateNoteText(ann.id, e.target.value)}
                              onBlur={() => setEditingNoteId(null)}
                              className="w-full bg-transparent text-xs focus:outline-none resize-y"
                            />
                          ) : (
                            <div className="whitespace-pre-wrap">{ann.note || 'Note vide'}</div>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteAnnotation(ann.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 -top-2 -right-2 absolute w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shadow"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    }

                    const isRevealed = revealedIds[ann.id];
                    return (
                      <div
                        key={ann.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (ann.type === 'hide') {
                            setRevealedIds((prev) => ({ ...prev, [ann.id]: !prev[ann.id] }));
                          }
                        }}
                        style={{
                          left: `${ann.x * 100}%`,
                          top: `${ann.y * 100}%`,
                          width: `${ann.width * 100}%`,
                          height: `${ann.height * 100}%`,
                          backgroundColor:
                            ann.type === 'highlight'
                              ? ann.color
                              : isRevealed
                                ? 'rgba(24, 24, 27, 0.12)'
                                : '#18181b',
                          opacity: ann.type === 'highlight' ? 0.38 : 1,
                        }}
                        className="group absolute rounded-xs"
                      >
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteAnnotation(ann.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 -top-2.5 -right-2.5 absolute w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shadow"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}

                  {drawingRect && (
                    <div
                      style={{
                        left: `${drawingRect.x * 100}%`,
                        top: `${drawingRect.y * 100}%`,
                        width: `${drawingRect.width * 100}%`,
                        height: `${drawingRect.height * 100}%`,
                      }}
                      className={`absolute border-2 border-dashed ${
                        tool === 'highlight'
                          ? 'border-amber-500 bg-amber-300/30'
                          : 'border-zinc-800 bg-zinc-900/60'
                      }`}
                    />
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Colonne Notes libres façon Notion (1/3) */}
      {!compact && (
        <div className="space-y-2 flex flex-col">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold uppercase tracking-wider text-[#787774]">
              Notes du chapitre
            </label>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => onUpdateNotes(`${course.notesMarkdown}\n## Titre\n`)}
                className="px-2 py-0.5 rounded bg-[#f1f1ef] dark:bg-zinc-800 text-[11px]"
              >
                + Titre
              </button>
              <button
                type="button"
                onClick={() => onUpdateNotes(`${course.notesMarkdown}\n> 💡 À retenir : `)}
                className="px-2 py-0.5 rounded bg-[#f1f1ef] dark:bg-zinc-800 text-[11px]"
              >
                + Callout
              </button>
            </div>
          </div>
          <textarea
            rows={22}
            value={course.notesMarkdown}
            onChange={(e) => onUpdateNotes(e.target.value)}
            placeholder="Prends tes notes ici en lisant ton PDF, ou clique sur « Écrire sur le PDF » pour poser des post-it directement sur les pages..."
            className="flex-1 w-full p-3.5 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#1E40AF]/20"
          />
        </div>
      )}
    </div>
  );
};
