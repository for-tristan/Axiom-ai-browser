import React from "react";
import type { ChangeEvent, RefObject } from "react";

interface CustomizePanelProps {
  customizeOpen: boolean;
  customizeRef: RefObject<HTMLDivElement>;
  bgImage: string;
  previewBackground: string;
  onClose: () => void;
  onBgChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onReset: () => void;
}

export const CustomizePanel: React.FC<CustomizePanelProps> = ({
  customizeOpen,
  customizeRef,
  bgImage,
  previewBackground,
  onClose,
  onBgChange,
  onReset,
}) => {
  if (!customizeOpen) return null;

  return (
    <div className="customize-wrap" ref={customizeRef}>
      <div className="customize-panel" role="dialog" aria-label="Customize">
        <div className="customize-header">
          <h3>Customize Wallpaper</h3>
          <button type="button" className="customize-close" onClick={onClose} title="Close">
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div
          className="customize-preview"
          style={{
            backgroundImage: previewBackground,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        >
          <div className="preview-tab"></div>
          <div className="preview-bar"></div>
        </div>

        <label className="upload-btn">
          <i className="fa-solid fa-image"></i> Upload a wallpaper
          <input
            type="file"
            accept="image/*"
            onChange={onBgChange}
            style={{ display: "none" }}
          />
        </label>

        {bgImage && (
          <button type="button" className="reset-link" onClick={onReset}>
            <i className="fa-solid fa-rotate-left"></i> Reset to default
          </button>
        )}
      </div>
    </div>
  );
};