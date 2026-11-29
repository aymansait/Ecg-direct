import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  loadHeartGeometry,
  HEART_SVG_URL,
  HEART_WIDTH,
  HEART_HEIGHT,
} from '../engine/heartGeometry';
import { createSelection } from '../engine/selection';
import {
  createSequence,
  addStage,
  renameStage,
  deleteStage,
  assignCellsToStage,
  removeCellsFromStage,
  moveStage,
  exportSequence,
  importSequence,
} from '../engine/sequence';
import './HeartCanvas.css';

const BUCKET_SIZE = 20;
const MIN_ZOOM = 0.65;
const MAX_ZOOM = 12;

const STAGE_COLORS = [
  '#f97316',
  '#22c55e',
  '#a78bfa',
  '#f43f5e',
  '#eab308',
  '#06b6d4',
  '#ec4899',
  '#84cc16',
];

function buildSpatialIndex(cells) {
  const buckets = new Map();

  cells.forEach((cell, index) => {
    const minX = Math.floor(cell.minX / BUCKET_SIZE);
    const maxX = Math.floor(cell.maxX / BUCKET_SIZE);
    const minY = Math.floor(cell.minY / BUCKET_SIZE);
    const maxY = Math.floor(cell.maxY / BUCKET_SIZE);

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        const key = `${x}:${y}`;

        if (!buckets.has(key)) buckets.set(key, []);

        buckets.get(key).push(index);
      }
    }
  });

  return buckets;
}

function pointInPolygon(x, y, vertices) {
  let inside = false;

  for (
    let i = 0, j = vertices.length - 1;
    i < vertices.length;
    j = i++
  ) {
    const [xi, yi] = vertices[i];
    const [xj, yj] = vertices[j];

    const intersects =
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi || 0.000001) + xi;

    if (intersects) inside = !inside;
  }

  return inside;
}

export default function HeartCanvas() {
  const canvasRef = useRef(null);
  const wrapperRef = useRef(null);
  const imageRef = useRef(null);
  const overlayCanvasRef = useRef(null);
  const importInputRef = useRef(null);

  const modelRef = useRef(null);
  const spatialRef = useRef(null);
  const cellByIdRef = useRef(new Map());

  const selectionRef = useRef(null);

  if (!selectionRef.current) {
    selectionRef.current = createSelection();
  }

  const selectedCellsRef = useRef([]);
  const selectionDirtyRef = useRef(true);

  const cameraRef = useRef({ zoom: 1, x: 0, y: 0 });
  const pointerRef = useRef(new Map());
  const gestureRef = useRef(null);
  const pinchRef = useRef(null);

  const renderRef = useRef(null);
  const animationFrameRef = useRef(null);
  const brushVisitedRef = useRef(new Set());

  const [status, setStatus] = useState('Loading anatomical model…');
  const [progress, setProgress] = useState(null);
  const [regions, setRegions] = useState([]);

  const [selectedRegion, setSelectedRegion] = useState(null);
  const [selectedCell, setSelectedCell] = useState(null);
  const [selectedCount, setSelectedCount] = useState(0);

  const [showOutlines, setShowOutlines] = useState(false);
  const [zoomDisplay, setZoomDisplay] = useState(100);

  const [brushEnabled, setBrushEnabled] = useState(false);
  const [brushMode, setBrushMode] = useState('add');
  const [brushRadius, setBrushRadius] = useState(25);

  const [sequence, setSequence] = useState(() =>
    createSequence('Untitled Sequence')
  );

  const [activeStageId, setActiveStageId] = useState('stage-1');
  const [sequenceMessage, setSequenceMessage] = useState('');

  const selectedRegionRef = useRef(null);
  const showOutlinesRef = useRef(false);
  const brushEnabledRef = useRef(false);
  const brushModeRef = useRef('add');
  const brushRadiusRef = useRef(25);

  useEffect(() => {
    selectedRegionRef.current = selectedRegion;
    showOutlinesRef.current = showOutlines;
    brushEnabledRef.current = brushEnabled;
    brushModeRef.current = brushMode;
    brushRadiusRef.current = brushRadius;

    renderRef.current?.();
  }, [
    selectedRegion,
    showOutlines,
    brushEnabled,
    brushMode,
    brushRadius,
  ]);

  const activeStage = useMemo(
    () => sequence.stages.find((stage) => stage.id === activeStageId),
    [sequence, activeStageId]
  );

  // Draw saved stage markers and temporary selection.
  const rebuildSelectionOverlay = useCallback(() => {
    const overlay = overlayCanvasRef.current;

    if (!overlay) return;

    const ctx = overlay.getContext('2d');

    if (!ctx) return;

    ctx.clearRect(0, 0, HEART_WIDTH, HEART_HEIGHT);

    sequence.stages.forEach((stage, stageIndex) => {
      const color = STAGE_COLORS[stageIndex % STAGE_COLORS.length];

      // Active stage is prominent; previous stages remain visible.
      ctx.globalAlpha = stage.id === activeStageId ? 1 : 0.35;

      ctx.fillStyle = color;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.1;

      stage.referenceCells.forEach((reference) => {
        const cell = cellByIdRef.current.get(reference.cellId);

        if (!cell) return;

        ctx.beginPath();

        cell.vertices.forEach(([x, y], index) => {
          if (index === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });

        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });
    });

    ctx.globalAlpha = 1;

    // Temporary selection is shown in cyan.
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;

    for (const cell of selectedCellsRef.current) {
      ctx.beginPath();

      cell.vertices.forEach(([x, y], index) => {
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });

      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    selectionDirtyRef.current = false;
  }, [sequence, activeStageId]);

  const render = useCallback(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;
    const image = imageRef.current;
    const model = modelRef.current;
    const overlay = overlayCanvasRef.current;

    if (!canvas || !wrapper || !image || !model || !overlay) return;

    const rect = wrapper.getBoundingClientRect();

    if (!rect.width || !rect.height) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(rect.width * dpr);
    const height = Math.round(rect.height * dpr);

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext('2d', { alpha: false });

    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, rect.width, rect.height);

    if (selectionDirtyRef.current) {
      rebuildSelectionOverlay();
    }

    const camera = cameraRef.current;

    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);

    ctx.drawImage(image, 0, 0, HEART_WIDTH, HEART_HEIGHT);

    const region = selectedRegionRef.current;

    if (region) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.68)';
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 0.65 / camera.zoom;

      for (const cell of model.cells) {
        if (cell.region !== region) continue;

        ctx.beginPath();

        cell.vertices.forEach(([x, y], index) => {
          if (index === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });

        ctx.closePath();
        ctx.fill();

        if (showOutlinesRef.current) ctx.stroke();
      }
    }

    ctx.drawImage(overlay, 0, 0);
    ctx.restore();

    setSelectedCount((previous) => {
      const next = selectionRef.current.getCount();

      return previous === next ? previous : next;
    });
  }, [rebuildSelectionOverlay]);

  const scheduleRender = useCallback(() => {
    if (animationFrameRef.current !== null) return;

    animationFrameRef.current = requestAnimationFrame(() => {
      animationFrameRef.current = null;
      renderRef.current?.();
    });
  }, []);

  useEffect(() => {
    renderRef.current = render;
  }, [render]);

  const refreshSelectedCells = useCallback(() => {
    const ids = selectionRef.current.getIds();

    selectedCellsRef.current = ids
      .map((id) => cellByIdRef.current.get(id))
      .filter(Boolean);

    selectionDirtyRef.current = true;
    scheduleRender();
  }, [scheduleRender]);

  // Load anatomy and background artwork.
  useEffect(() => {
    let cancelled = false;

    async function initialise() {
      try {
        setStatus('Downloading heart geometry…');

        const model = await loadHeartGeometry(
          HEART_SVG_URL,
          (info) => {
            if (!cancelled) setProgress(info);
          }
        );

        if (cancelled) return;

        modelRef.current = model;
        spatialRef.current = buildSpatialIndex(model.cells);

        cellByIdRef.current = new Map(
          model.cells.map((cell) => [cell.id, cell])
        );

        setRegions(model.regions);

        const overlay = document.createElement('canvas');
        overlay.width = HEART_WIDTH;
        overlay.height = HEART_HEIGHT;
        overlayCanvasRef.current = overlay;

        setStatus('Loading anatomical artwork…');

        const image = new Image();

        image.onload = () => {
          if (cancelled) return;

          imageRef.current = image;
          setStatus('');
          selectionDirtyRef.current = true;
          scheduleRender();
        };

        image.onerror = () => {
          if (!cancelled) {
            setStatus('Unable to display the anatomical SVG.');
          }
        };

        image.src = HEART_SVG_URL;
      } catch (error) {
        if (!cancelled) {
          setStatus(error.message || 'Unable to load heart geometry.');
        }
      }
    }

    initialise();

    return () => {
      cancelled = true;

      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [scheduleRender]);

  useEffect(() => {
    selectionDirtyRef.current = true;
    scheduleRender();
  }, [sequence, activeStageId, scheduleRender]);

  useEffect(() => {
    const wrapper = wrapperRef.current;

    if (!wrapper) return;

    const observer = new ResizeObserver(() => scheduleRender());

    observer.observe(wrapper);

    return () => observer.disconnect();
  }, [scheduleRender]);

  const fitHeart = useCallback(() => {
    const wrapper = wrapperRef.current;

    if (!wrapper) return;

    const rect = wrapper.getBoundingClientRect();

    const zoom = Math.min(
      (rect.width * 0.92) / HEART_WIDTH,
      (rect.height * 0.92) / HEART_HEIGHT
    );

    cameraRef.current = {
      zoom,
      x: (rect.width - HEART_WIDTH * zoom) / 2,
      y: (rect.height - HEART_HEIGHT * zoom) / 2,
    };

    setZoomDisplay(Math.round(zoom * 100));
    scheduleRender();
  }, [scheduleRender]);

  useEffect(() => {
    if (!status && imageRef.current) fitHeart();
  }, [status, fitHeart]);

  const zoomAt = useCallback((factor, screenX, screenY) => {
    const camera = cameraRef.current;

    const nextZoom = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, camera.zoom * factor)
    );

    const ratio = nextZoom / camera.zoom;

    camera.x = screenX - (screenX - camera.x) * ratio;
    camera.y = screenY - (screenY - camera.y) * ratio;
    camera.zoom = nextZoom;

    setZoomDisplay(Math.round(nextZoom * 100));
    scheduleRender();
  }, [scheduleRender]);

  const handleWheel = (event) => {
    event.preventDefault();

    const rect = canvasRef.current.getBoundingClientRect();

    zoomAt(
      event.deltaY < 0 ? 1.12 : 0.89,
      event.clientX - rect.left,
      event.clientY - rect.top
    );
  };

  const findCellAt = (clientX, clientY) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const camera = cameraRef.current;

    const x = (clientX - rect.left - camera.x) / camera.zoom;
    const y = (clientY - rect.top - camera.y) / camera.zoom;

    const buckets = spatialRef.current;
    const model = modelRef.current;

    if (!buckets || !model) return null;

    const key = `${Math.floor(x / BUCKET_SIZE)}:${Math.floor(
      y / BUCKET_SIZE
    )}`;

    const candidates = buckets.get(key) || [];

    for (let i = candidates.length - 1; i >= 0; i--) {
      const cell = model.cells[candidates[i]];

      if (
        x < cell.minX ||
        x > cell.maxX ||
        y < cell.minY ||
        y > cell.maxY
      ) {
        continue;
      }

      if (pointInPolygon(x, y, cell.vertices)) return cell;
    }

    return null;
  };

  const selectCell = (clientX, clientY) => {
    const hit = findCellAt(clientX, clientY);

    if (!hit) return;

    selectionRef.current.toggle(hit.id);

    setSelectedCell(
      selectionRef.current.has(hit.id) ? hit : null
    );

    setSelectedRegion(null);
    refreshSelectedCells();
  };

  const applyBrush = (clientX, clientY) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const camera = cameraRef.current;

    const x = (clientX - rect.left - camera.x) / camera.zoom;
    const y = (clientY - rect.top - camera.y) / camera.zoom;
    const radius = brushRadiusRef.current / camera.zoom;

    const buckets = spatialRef.current;
    const model = modelRef.current;

    if (!buckets || !model) return;

    const minBX = Math.floor((x - radius) / BUCKET_SIZE);
    const maxBX = Math.floor((x + radius) / BUCKET_SIZE);
    const minBY = Math.floor((y - radius) / BUCKET_SIZE);
    const maxBY = Math.floor((y + radius) / BUCKET_SIZE);

    const candidates = new Set();

    for (let bx = minBX; bx <= maxBX; bx++) {
      for (let by = minBY; by <= maxBY; by++) {
        const bucket = buckets.get(`${bx}:${by}`) || [];

        for (const index of bucket) {
          candidates.add(index);
        }
      }
    }

    const visited = brushVisitedRef.current;
    const affected = [];

    for (const index of candidates) {
      const cell = model.cells[index];

      if (visited.has(cell.id)) continue;
      if (Math.hypot(cell.x - x, cell.y - y) > radius) continue;

      visited.add(cell.id);
      affected.push(cell.id);
    }

    if (!affected.length) return;

    if (brushModeRef.current === 'add') {
      selectionRef.current.addMany(affected);
    } else {
      selectionRef.current.removeMany(affected);
    }

    refreshSelectedCells();
  };

  const handlePointerDown = (event) => {
    event.currentTarget.setPointerCapture(event.pointerId);

    pointerRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });

    if (pointerRef.current.size === 2) {
      const points = [...pointerRef.current.values()];

      pinchRef.current = {
        distance: Math.hypot(
          points[0].x - points[1].x,
          points[0].y - points[1].y
        ),
      };

      gestureRef.current = { type: 'pinch' };
      return;
    }

    if (brushEnabledRef.current) {
      brushVisitedRef.current.clear();
      gestureRef.current = { type: 'brush' };

      setSelectedCell(null);
      setSelectedRegion(null);

      applyBrush(event.clientX, event.clientY);
      return;
    }

    gestureRef.current = {
      type: 'pending',
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      moved: false,
    };
  };

  const handlePointerMove = (event) => {
    if (!pointerRef.current.has(event.pointerId)) return;

    pointerRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });

    if (pointerRef.current.size === 2 && pinchRef.current) {
      const points = [...pointerRef.current.values()];

      const distance = Math.hypot(
        points[0].x - points[1].x,
        points[0].y - points[1].y
      );

      if (pinchRef.current.distance > 0) {
        const factor = distance / pinchRef.current.distance;
        const rect = canvasRef.current.getBoundingClientRect();

        zoomAt(
          factor,
          (points[0].x + points[1].x) / 2 - rect.left,
          (points[0].y + points[1].y) / 2 - rect.top
        );
      }

      pinchRef.current.distance = distance;
      return;
    }

    const gesture = gestureRef.current;

    if (!gesture || gesture.type === 'pinch') return;

    if (gesture.type === 'brush') {
      applyBrush(event.clientX, event.clientY);
      return;
    }

    const dx = event.clientX - gesture.lastX;
    const dy = event.clientY - gesture.lastY;

    if (
      Math.hypot(
        event.clientX - gesture.startX,
        event.clientY - gesture.startY
      ) > 5
    ) {
      gesture.moved = true;
    }

    if (gesture.moved) {
      cameraRef.current.x += dx;
      cameraRef.current.y += dy;
      gesture.type = 'pan';
      scheduleRender();
    }

    gesture.lastX = event.clientX;
    gesture.lastY = event.clientY;
  };

  const handlePointerUp = (event) => {
    const gesture = gestureRef.current;

    if (gesture?.type === 'brush') {
      pointerRef.current.delete(event.pointerId);

      if (pointerRef.current.size === 0) {
        gestureRef.current = null;
        pinchRef.current = null;
      }

      return;
    }

    if (
      gesture &&
      gesture.type === 'pending' &&
      pointerRef.current.size === 1
    ) {
      selectCell(event.clientX, event.clientY);
    }

    pointerRef.current.delete(event.pointerId);

    if (pointerRef.current.size < 2) {
      pinchRef.current = null;
    }

    gestureRef.current = null;
  };

  const selectRegion = (regionId) => {
    const nextRegion =
      selectedRegion === regionId ? null : regionId;

    selectionRef.current.clear();
    selectedCellsRef.current = [];
    selectionDirtyRef.current = true;

    setSelectedCell(null);
    setSelectedRegion(nextRegion);

    refreshSelectedCells();
  };

  const clearSelection = () => {
    selectionRef.current.clear();
    selectedCellsRef.current = [];
    selectionDirtyRef.current = true;

    setSelectedCell(null);
    setSelectedRegion(null);

    refreshSelectedCells();
  };

  // Stage management.
  const handleAddStage = () => {
    clearSelection();

    const updated = addStage(sequence);

    setSequence(updated);
    setActiveStageId(
      updated.stages[updated.stages.length - 1].id
    );

    setSequenceMessage('');
  };

  const handleSelectStage = (stageId) => {
    clearSelection();
    setActiveStageId(stageId);
    setSequenceMessage('');
  };

  const handleRenameStage = (stageId, name) => {
    setSequence((previous) =>
      renameStage(previous, stageId, name)
    );
  };

  const handleDeleteStage = (stageId) => {
    if (sequence.stages.length <= 1) {
      setSequenceMessage(
        'A sequence must contain at least one stage.'
      );
      return;
    }

    const updated = deleteStage(sequence, stageId);

    setSequence(updated);

    if (activeStageId === stageId) {
      clearSelection();
      setActiveStageId(updated.stages[0].id);
    }

    setSequenceMessage('');
  };

  const handleMoveStage = (stageId, direction) => {
    setSequence((previous) =>
      moveStage(previous, stageId, direction)
    );
  };

  const handleAssignMarkers = () => {
    if (!activeStage) {
      setSequenceMessage('Select a stage first.');
      return;
    }

    const selected = selectedCellsRef.current;

    if (!selected.length) {
      setSequenceMessage(
        'Select anatomical cells before tagging them.'
      );
      return;
    }

    const count = selected.length;

    const updated = assignCellsToStage(
      sequence,
      activeStageId,
      selected
    );

    setSequence(updated);

    // Clear temporary selection only.
    // Saved stage markers remain intact.
    clearSelection();

    setSequenceMessage(
      `${count} cells assigned to ${activeStage.name}.`
    );
  };

  const handleRemoveMarkers = () => {
    if (!activeStage) return;

    const ids = selectionRef.current.getIds();

    if (!ids.length) {
      setSequenceMessage(
        'Select reference markers to remove.'
      );
      return;
    }

    const updated = removeCellsFromStage(
      sequence,
      activeStageId,
      ids
    );

    setSequence(updated);
    clearSelection();

    setSequenceMessage(
      `Selected markers removed from ${activeStage.name}.`
    );
  };

  const handleExport = () => {
    try {
      const json = exportSequence(sequence);

      const blob = new Blob([json], {
        type: 'application/json',
      });

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');

      const safeName = sequence.name
        .trim()
        .replace(/[^a-z0-9-_]+/gi, '-')
        .replace(/^-|-$/g, '') || 'heart-sequence';

      anchor.href = url;
      anchor.download = `${safeName}.json`;

      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      URL.revokeObjectURL(url);

      setSequenceMessage('Sequence JSON exported.');
    } catch (error) {
      setSequenceMessage(
        error.message || 'Export failed.'
      );
    }
  };

  const handleImport = async (event) => {
    const file = event.target.files?.[0];

    if (!file) return;

    try {
      const jsonText = await file.text();
      const imported = importSequence(jsonText);

      const missing = imported.stages.reduce(
        (count, stage) =>
          count +
          stage.referenceCells.filter(
            (reference) =>
              !cellByIdRef.current.has(reference.cellId)
          ).length,
        0
      );

      clearSelection();

      setSequence(imported);
      setActiveStageId(imported.stages[0].id);

      setSequenceMessage(
        missing
          ? `Imported, but ${missing} reference markers do not match the currently loaded anatomy.`
          : 'Sequence imported successfully.'
      );
    } catch (error) {
      setSequenceMessage(
        error.message || 'Unable to import sequence.'
      );
    } finally {
      event.target.value = '';
    }
  };

  const selectedRegionData = useMemo(
    () => regions.find((region) => region.id === selectedRegion),
    [regions, selectedRegion]
  );

  const totalReferenceMarkers = sequence.stages.reduce(
    (total, stage) => total + stage.referenceCells.length,
    0
  );

  return (
    <section className="heart-engine-panel builder-panel">
      <header className="heart-engine-header">
        <div>
          <h2>Animation Builder</h2>
          <p>
            {status ||
              `${modelRef.current?.totalCells?.toLocaleString() || 0} editable cells`}
          </p>
        </div>

        <div className="heart-engine-toggles">
          <label>
            <input
              type="checkbox"
              checked={showOutlines}
              onChange={(event) =>
                setShowOutlines(event.target.checked)
              }
            />
            Cell outlines
          </label>

          <div className="builder-tool-buttons" role="group" aria-label="Canvas tools">
            <button
              type="button"
              className={`builder-tool-button ${brushEnabled && brushMode === 'add' ? 'active' : ''}`}
              aria-label="Brush tool"
              aria-pressed={brushEnabled && brushMode === 'add'}
              title="Brush: add cells to temporary selection"
              onClick={() => {
                if (brushEnabled && brushMode === 'add') {
                  setBrushEnabled(false);
                } else {
                  setBrushMode('add');
                  setBrushEnabled(true);
                }
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m14.5 6.5 3 3M4 20c3.5 0 6-1.5 7.5-4.5L20 7l-3-3-8.5 8.5C5.5 14.5 4 17 4 20Z" />
                <path d="M4 20h6" />
              </svg>
            </button>

            <button
              type="button"
              className={`builder-tool-button ${brushEnabled && brushMode === 'erase' ? 'active' : ''}`}
              aria-label="Eraser tool"
              aria-pressed={brushEnabled && brushMode === 'erase'}
              title="Eraser: remove cells from temporary selection"
              onClick={() => {
                if (brushEnabled && brushMode === 'erase') {
                  setBrushEnabled(false);
                } else {
                  setBrushMode('erase');
                  setBrushEnabled(true);
                }
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m7 16-3-3a2 2 0 0 1 0-2.8l6.2-6.2a2 2 0 0 1 2.8 0l7 7a2 2 0 0 1 0 2.8L14 20H9l-2-4Z" />
                <path d="m8 8 8 8M14 20h6" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <div className="builder-layout">
        <div className="builder-visual-column">
          <div
            ref={wrapperRef}
            className="heart-engine-canvas-wrap builder-canvas-wrap"
          >
            <canvas
              ref={canvasRef}
              className="heart-engine-canvas builder-canvas"
              onWheel={handleWheel}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            />

            {status && (
              <div className="heart-engine-status">
                {status}

                {progress && (
                  <small>
                    {progress.completedRegions} / {progress.totalRegions} regions
                    {' · '}
                    {progress.completedCells.toLocaleString()} cells
                  </small>
                )}
              </div>
            )}
          </div>

          <div className="builder-playback">
            <button
              type="button"
              onClick={() => zoomAt(0.8, 376, 380)}
            >
              −
            </button>

            <strong>{zoomDisplay}%</strong>

            <button
              type="button"
              onClick={() => zoomAt(1.25, 376, 380)}
            >
              +
            </button>

            <button type="button" onClick={fitHeart}>
              Fit heart
            </button>

            <span>
              {selectedCell
                ? `${selectedCell.region} · ${selectedCell.id}`
                : selectedRegionData
                  ? `${selectedRegionData.label} · ${selectedRegionData.cellCount.toLocaleString()} cells`
                  : `${selectedCount.toLocaleString()} cells selected`}
            </span>
          </div>
        </div>

        <aside className="builder-editor">
          <div className="builder-section-heading">
            <div>
              <strong>Anatomical regions</strong>
              <small>{regions.length} editable layers</small>
            </div>
          </div>

          <div className="stage-list">
            {regions.map((region) => (
              <button
                type="button"
                key={region.id}
                className={`stage-item ${
                  selectedRegion === region.id ? 'active' : ''
                }`}
                onClick={() => selectRegion(region.id)}
              >
                <span
                  className="stage-swatch"
                  style={{
                    background:
                      selectedRegion === region.id
                        ? '#38bdf8'
                        : '#475569',
                  }}
                />

                <span>
                  <strong>{region.label}</strong>
                  <small>
                    {region.cellCount.toLocaleString()} cells
                  </small>
                </span>
              </button>
            ))}
          </div>

          <div className="builder-divider" />

          <div className="builder-brush-controls">
            <label>
              Brush radius: {brushRadius}px

              <input
                type="range"
                min="5"
                max="80"
                value={brushRadius}
                onChange={(event) =>
                  setBrushRadius(Number(event.target.value))
                }
              />
            </label>
          </div>

          <div className="builder-divider" />

          <div className="builder-section-heading">
            <strong>Sequence</strong>
          </div>

          <label className="builder-field-label">
            Sequence name

            <input
              className="builder-text-input"
              value={sequence.name}
              onChange={(event) =>
                setSequence((previous) => ({
                  ...previous,
                  name: event.target.value,
                }))
              }
              placeholder="e.g. Normal Sinus Rhythm"
            />
          </label>

          <div className="builder-section-heading">
            <strong>Stages</strong>
            <small>{sequence.stages.length} stages</small>
          </div>

          <div className="builder-stage-list">
            {sequence.stages.map((stage, index) => {
              const isActive = stage.id === activeStageId;
              const color =
                STAGE_COLORS[index % STAGE_COLORS.length];

              return (
                <div
                  className={`builder-stage-card ${
                    isActive ? 'active' : ''
                  }`}
                  key={stage.id}
                >
                  <button
                    type="button"
                    className="builder-stage-select"
                    onClick={() => handleSelectStage(stage.id)}
                  >
                    <span
                      className="builder-stage-color"
                      style={{ background: color }}
                    />

                    <span>
                      <strong>{stage.name}</strong>
                      <small>
                        {stage.referenceCells.length} reference markers
                      </small>
                    </span>
                  </button>

                  <input
                    className="builder-stage-name"
                    aria-label={`Rename ${stage.name}`}
                    value={stage.name}
                    onChange={(event) =>
                      handleRenameStage(stage.id, event.target.value)
                    }
                  />

                  <div className="builder-stage-actions">
                    <button
                      type="button"
                      onClick={() => handleMoveStage(stage.id, -1)}
                      disabled={index === 0}
                      aria-label="Move stage up"
                    >
                      ↑
                    </button>

                    <button
                      type="button"
                      onClick={() => handleMoveStage(stage.id, 1)}
                      disabled={index === sequence.stages.length - 1}
                      aria-label="Move stage down"
                    >
                      ↓
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteStage(stage.id)}
                      disabled={sequence.stages.length === 1}
                      aria-label="Delete stage"
                    >
                      ×
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            className="subtle-button"
            onClick={handleAddStage}
          >
            + Add stage
          </button>

          <div className="builder-divider" />

          <div className="builder-section-heading">
            <strong>Reference markers</strong>
          </div>

          <p className="builder-notice">
            Active stage: <strong>{activeStage?.name || 'None'}</strong>
            <br />
            Selected cells: {selectedCount}
            <br />
            Markers in active stage:{' '}
            {activeStage?.referenceCells.length || 0}
            <br />
            Total markers: {totalReferenceMarkers}
          </p>

          <button
            type="button"
            className="subtle-button"
            onClick={handleAssignMarkers}
            disabled={!selectedCount || !activeStage}
          >
            Assign selection to active stage
          </button>

          <button
            type="button"
            className="subtle-button"
            onClick={handleRemoveMarkers}
            disabled={!selectedCount || !activeStage}
          >
            Remove selection from active stage
          </button>

          <button
            type="button"
            className="subtle-button"
            onClick={clearSelection}
          >
            Clear selection
          </button>

          <div className="builder-divider" />

          <div className="builder-section-heading">
            <strong>Sequence data</strong>
          </div>

          <button
            type="button"
            className="subtle-button"
            onClick={handleExport}
          >
            Export sequence JSON
          </button>

          <button
            type="button"
            className="subtle-button"
            onClick={() => importInputRef.current?.click()}
          >
            Import sequence JSON
          </button>

          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImport}
            style={{ display: 'none' }}
          />

          {sequenceMessage && (
            <p className="builder-notice">{sequenceMessage}</p>
          )}

          <small className="builder-footnote">
            Stage markers represent spatial reference points for activation
            progression. They do not represent every cell activated during
            that stage. A cell can belong to multiple stages.
          </small>

          <div className="builder-divider" />

          <small className="builder-footnote">
            Drag to pan when brush is disabled. Pinch or use the mouse wheel
            to zoom. Enable the brush to paint-select cells. Use Erase to
            remove cells from the temporary selection.
          </small>
        </aside>
      </div>
    </section>
  );
}