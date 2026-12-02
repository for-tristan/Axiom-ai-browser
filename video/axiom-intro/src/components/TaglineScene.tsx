import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS } from "../theme";

export const TaglineScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const entrance = spring({
    frame: frame - 6,
    fps,
    config: { damping: 200, mass: 0.8 },
  });

  const brand = spring({
    frame: frame - 52,
    fps,
    config: { damping: 200, mass: 0.6 },
  });

  const exit = interpolate(frame, [155, 170], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        opacity: exit,
        padding: "0 140px",
      }}
    >
      <div
        style={{
          fontFamily: FONT_SANS,
          fontSize: 92,
          fontWeight: 700,
          lineHeight: 1.1,
          letterSpacing: "-0.03em",
          color: COLORS.ink,
          textAlign: "center",
          maxWidth: 1420,
          opacity: entrance,
          transform: `translateY(${interpolate(entrance, [0, 1], [34, 0])}px)`,
        }}
      >
        The browser that thinks with you.
      </div>

      <div
        style={{
          marginTop: 74,
          display: "flex",
          alignItems: "center",
          gap: 18,
          opacity: brand,
        }}
      >
        <div style={{ width: 34, height: 2, background: COLORS.accent }} />
        <div
          style={{
            fontFamily: FONT_MONO,
            fontSize: 18,
            letterSpacing: "0.34em",
            textTransform: "uppercase",
            color: COLORS.accent,
          }}
        >
          Axiom Browser
        </div>
        <div style={{ width: 34, height: 2, background: COLORS.accent }} />
      </div>
    </AbsoluteFill>
  );
};
