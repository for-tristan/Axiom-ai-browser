import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS } from "../theme";

type CardSpec = {
  label: string;
  name: string;
  line: string;
};

const CARDS: CardSpec[] = [
  { label: "Process 01", name: "main", line: "Node.js · windows, downloads, files" },
  { label: "Bridge", name: "preload", line: "contextBridge — the only channel" },
  { label: "Process 02", name: "renderer", line: "React 19 + Vite · the UI you see" },
];

const CARD_WIDTH = 400;
const CARD_HEIGHT = 250;
const ARROW_WIDTH = 110;

const Card: React.FC<{ spec: CardSpec; progress: number }> = ({ spec, progress }) => {
  const y = interpolate(progress, [0, 1], [46, 0]);
  const scale = interpolate(progress, [0, 1], [0.96, 1]);

  return (
    <div
      style={{
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        boxSizing: "border-box",
        padding: "30px 32px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        borderRadius: 20,
        background: "linear-gradient(160deg, #151c26 0%, #0e141b 100%)",
        border: "1px solid rgba(233,238,246,0.10)",
        boxShadow: "0 30px 60px -30px rgba(0,0,0,0.9)",
        opacity: progress,
        transform: `translateY(${y}px) scale(${scale})`,
      }}
    >
      <div
        style={{
          fontFamily: FONT_MONO,
          fontSize: 13,
          letterSpacing: "0.28em",
          textTransform: "uppercase",
          color: COLORS.soft,
        }}
      >
        {spec.label}
      </div>

      <div>
        <div
          style={{
            fontFamily: FONT_MONO,
            fontSize: 40,
            letterSpacing: "-0.02em",
            color: COLORS.ink,
          }}
        >
          {spec.name}
        </div>
        <div
          style={{
            width: 46,
            height: 3,
            margin: "14px 0 16px",
            borderRadius: 2,
            background: COLORS.accent,
          }}
        />
        <div
          style={{
            fontFamily: FONT_SANS,
            fontSize: 20,
            lineHeight: 1.4,
            color: COLORS.soft,
          }}
        >
          {spec.line}
        </div>
      </div>
    </div>
  );
};

const Arrow: React.FC<{ progress: number }> = ({ progress }) => {
  return (
    <div
      style={{
        width: ARROW_WIDTH,
        height: 2,
        background: COLORS.accent,
        transform: `scaleX(${progress})`,
        transformOrigin: "left center",
        position: "relative",
      }}
    >
      <div
        style={{
          position: "absolute",
          right: -1,
          top: -6,
          width: 0,
          height: 0,
          borderTop: "7px solid transparent",
          borderBottom: "7px solid transparent",
          borderLeft: `12px solid ${COLORS.accent}`,
          opacity: progress,
        }}
      />
    </div>
  );
};

export const ArchScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const at = (delay: number, damping = 200) =>
    spring({ frame: frame - delay, fps, config: { damping, mass: 0.7 } });

  const heading = at(0);
  const card1 = at(18);
  const card2 = at(52);
  const card3 = at(86);
  const arrow1 = at(70);
  const arrow2 = at(104);

  const caption = interpolate(frame, [130, 164], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const exit = interpolate(frame, [268, 290], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        opacity: exit,
      }}
    >
      <div
        style={{
          fontFamily: FONT_SANS,
          fontSize: 46,
          fontWeight: 600,
          letterSpacing: "-0.01em",
          color: COLORS.ink,
          opacity: heading,
          transform: `translateY(${interpolate(heading, [0, 1], [22, 0])}px)`,
          marginBottom: 62,
        }}
      >
        Three processes, one trust boundary
      </div>

      <div style={{ display: "flex", alignItems: "center" }}>
        <Card spec={CARDS[0]} progress={card1} />
        <Arrow progress={arrow1} />
        <Card spec={CARDS[1]} progress={card2} />
        <Arrow progress={arrow2} />
        <Card spec={CARDS[2]} progress={card3} />
      </div>

      <div
        style={{
          marginTop: 58,
          fontFamily: FONT_MONO,
          fontSize: 20,
          letterSpacing: "0.06em",
          color: COLORS.soft,
          opacity: caption,
        }}
      >
        contextIsolation · nodeIntegration off · sandboxed renderer
      </div>
    </AbsoluteFill>
  );
};
