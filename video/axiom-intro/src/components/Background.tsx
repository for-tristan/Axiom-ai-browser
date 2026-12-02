import React from "react";
import { AbsoluteFill } from "remotion";

const GRID_SIZE = 96;

export const Background: React.FC = () => {
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "radial-gradient(1200px 700px at 22% 16%, rgba(91,157,255,0.20), transparent 62%)," +
            "radial-gradient(900px 620px at 84% 88%, rgba(91,157,255,0.10), transparent 66%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "linear-gradient(to right, rgba(233,238,246,0.05) 1px, transparent 1px)," +
            "linear-gradient(to bottom, rgba(233,238,246,0.05) 1px, transparent 1px)",
          backgroundSize: `${GRID_SIZE}px ${GRID_SIZE}px`,
          maskImage: "radial-gradient(ellipse at 50% 42%, black 12%, transparent 76%)",
          WebkitMaskImage: "radial-gradient(ellipse at 50% 42%, black 12%, transparent 76%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(0,0,0,0.55) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};
