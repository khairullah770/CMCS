"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { X, RotateCw, RotateCcw, Maximize, Loader2, ScanSearch } from "lucide-react";
import { getScanEngine, type Quad, type ScanFilter, type Rotation, FILTER_OPTIONS, FULL_QUAD } from "../../lib/scanner-engine";
import { CropEditor, quadIsValid } from "./CropEditor";

interface PageEditorProps {
  imageUrl: string;
  initialQuad: Quad;
  initialRotation?: Rotation;
  initialFilter?: ScanFilter;
  onSave: (params: { quad: Quad; rotation: Rotation; filter: ScanFilter; brightness: number; contrast: number }) => void;
  onCancel: () => void;
}

export function PageEditor({
  imageUrl,
  initialQuad,
  initialRotation = 0,
  initialFilter = "original",
  onSave,
  onCancel,
}: PageEditorProps) {
  const [quad, setQuad] = useState<Quad>(initialQuad);
  const [rotation, setRotation] = useState<Rotation>(initialRotation);
  const [filter, setFilter] = useState<ScanFilter>(initialFilter);
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(100);
  const [detecting, setDetecting] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);
  const previewTimeoutRef = useRef<number | null>(null);
  const lastPreviewParams = useRef<string>("");

  // Load image dimensions
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      setImageSize({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.src = imageUrl;
  }, [imageUrl]);

  // Debounced preview generation
  const generatePreview = useCallback(() => {
    if (!imageSize) return;

    const params = `${JSON.stringify(quad)}-${rotation}-${filter}-${brightness}-${contrast}`;
    if (params === lastPreviewParams.current) return;

    if (previewTimeoutRef.current) {
      window.clearTimeout(previewTimeoutRef.current);
    }

    previewTimeoutRef.current = window.setTimeout(async () => {
      try {
        setPreviewLoading(true);
        lastPreviewParams.current = params;

        // Create image bitmap from URL
        const response = await fetch(imageUrl);
        const blob = await response.blob();
        const bitmap = await createImageBitmap(blob);

        const result = await getScanEngine().processImage(bitmap, {
          quad,
          rotation,
          filter,
          brightness,
          contrast,
          maxEdge: 1200,
          quality: 0.85,
        });

        const previewUrl = URL.createObjectURL(result.blob);
        setPreview((old) => {
          if (old) URL.revokeObjectURL(old);
          return previewUrl;
        });
      } catch (error) {
        console.error("Preview generation failed:", error);
      } finally {
        setPreviewLoading(false);
      }
    }, 300);
  }, [imageUrl, quad, rotation, filter, brightness, contrast, imageSize]);

  useEffect(() => {
    generatePreview();
  }, [generatePreview]);

  // Cleanup preview URL on unmount
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
      if (previewTimeoutRef.current) window.clearTimeout(previewTimeoutRef.current);
    };
  }, [preview]);

  const handleAutoDetect = async () => {
    if (!imageSize || detecting) return;
    
    setDetecting(true);
    try {
      const response = await fetch(imageUrl);
      const blob = await response.blob();
      const bitmap = await createImageBitmap(blob);
      
      const result = await getScanEngine().detectBitmap(bitmap);
      
      if (result && result.quad) {
        setQuad(result.quad);
      }
    } catch (error) {
      console.error("Auto-detect failed:", error);
    } finally {
      setDetecting(false);
    }
  };

  const handleFullPage = () => {
    setQuad(FULL_QUAD);
  };

  const handleReset = () => {
    setQuad(initialQuad);
    setRotation(initialRotation);
    setFilter(initialFilter);
    setBrightness(0);
    setContrast(100);
  };

  const handleRotate = (direction: 90 | -90) => {
    setRotation((prev) => (((prev + direction) % 360) + 360) % 360 as Rotation);
  };

  const handleSave = () => {
    if (!quadIsValid(quad)) {
      alert("Please fix the crop corners before saving");
      return;
    }

    onSave({
      quad,
      rotation,
      filter,
      brightness,
      contrast,
    });
  };

  if (!imageSize) {
    return (
      <div className="page-editor-loading">
        <Loader2 className="animate-spin" />
        <p>Loading image...</p>
      </div>
    );
  }

  return (
    <div className="page-editor-root">
      {/* Header */}
      <div className="page-editor-header">
        <div className="page-editor-header-left">
          <h2>Edit scanned page</h2>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="page-editor-close-btn"
          aria-label="Close"
        >
          <X size={24} />
        </button>
      </div>

      {/* Preview Area */}
      <div className="page-editor-preview">
        {preview ? (
          <>
            <CropEditor
              src={imageUrl}
              width={imageSize.width}
              height={imageSize.height}
              quad={quad}
              onChange={setQuad}
            />
            {previewLoading && (
              <div className="page-editor-preview-loading">
                <Loader2 size={20} className="animate-spin" />
              </div>
            )}
          </>
        ) : (
          <div className="page-editor-preview-loading">
            <Loader2 size={32} className="animate-spin" />
            <p>Generating preview...</p>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="page-editor-controls">
        {/* Crop Controls */}
        <div className="page-editor-control-row">
          <button
            type="button"
            onClick={handleAutoDetect}
            disabled={detecting}
            className="page-editor-control-btn"
          >
            {detecting ? <Loader2 size={18} className="animate-spin" /> : <ScanSearch size={18} />}
            <span>Auto Detect</span>
          </button>

          <button
            type="button"
            onClick={handleFullPage}
            className="page-editor-control-btn"
          >
            <Maximize size={18} />
            <span>Full Page</span>
          </button>
        </div>

        <div className="page-editor-control-row">
          <button
            type="button"
            onClick={handleReset}
            className="page-editor-control-btn"
          >
            <X size={18} />
            <span>Reset</span>
          </button>

          <button
            type="button"
            onClick={() => handleRotate(90)}
            className="page-editor-control-btn"
          >
            <RotateCw size={18} />
            <span>Rotate</span>
          </button>
        </div>

        {/* Image Filters */}
        <div className="page-editor-section">
          <h3 className="page-editor-section-title">IMAGE FILTER</h3>
          <div className="page-editor-filter-grid">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setFilter(opt.value)}
                className={`page-editor-filter-btn ${filter === opt.value ? "active" : ""}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Brightness */}
        <div className="page-editor-section">
          <div className="page-editor-slider-header">
            <h3 className="page-editor-section-title">Brightness</h3>
            <span className="page-editor-slider-value">{brightness}</span>
          </div>
          <input
            type="range"
            min="-100"
            max="100"
            value={brightness}
            onChange={(e) => setBrightness(Number(e.target.value))}
            className="page-editor-slider"
          />
        </div>

        {/* Contrast */}
        <div className="page-editor-section">
          <div className="page-editor-slider-header">
            <h3 className="page-editor-section-title">Contrast</h3>
            <span className="page-editor-slider-value">{contrast}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="200"
            value={contrast}
            onChange={(e) => setContrast(Number(e.target.value))}
            className="page-editor-slider"
          />
        </div>

        {/* Action Buttons */}
        <div className="page-editor-actions">
          <button
            type="button"
            onClick={onCancel}
            className="page-editor-btn-secondary"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!quadIsValid(quad)}
            className="page-editor-btn-primary"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
              <path d="M16 6L7.5 14.5L4 11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            Save changes
          </button>
        </div>
      </div>
    </div>
  );
}
