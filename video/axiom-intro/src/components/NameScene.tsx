import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS } from "../theme";

const LETTERS = "Axiom".split("");

export const NameScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const exit = interpolate(frame, [122, 145], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const glow = interpolate(frame, [0, 145], [0.55, 1.15], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const ruleWidth = interpolate(frame, [62, 96], [0, 150], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const subtitleOpacity = interpolate(frame, [82, 112], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const tracking = interpolate(frame, [82, 130], [0.78, 0.46], {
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
          position: "absolute",
          width: 820,
          height: 420,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(91,157,255,0.30), transparent 68%)",
          filter: "blur(28px)",
          transform: `scale(${glow})`,
        }}
      />

      <div
        style={{
          display: "flex",
          fontFamily: FONT_SANS,
          fontSize: 210,
          fontWeight: 700,
          letterSpacing: "-0.045em",
          color: COLORS.ink,
          lineHeight: 1,
          textShadow: "0 24px 80px rgba(0,0,0,0.55)",
        }}
      >
        {LETTERS.map((letter, index) => {
          const progress = spring({
            frame: frame - 6 - index * 5,
            fps,
            config: { damping: 200, mass: 0.6 },
          });
          const y = interpolate(progress, [0, 1], [72, 0]);

          return (
            <span
              key={`${letter}-${index}`}
              style={{
                display: "inline-block",
                opacity: progress,
                transform: `translateY(${y}px)`,
              }}
            >
              {letter}
            </span>
          );
        })}
      </div>

      <div
        style={{
          width: ruleWidth,
          height: 3,
          marginTop: 34,
          borderRadius: 3,
          background: COLORS.accent,
        }}
      />

      <div
        style={{
          marginTop: 30,
          fontFamily: FONT_MONO,
          fontSize: 26,
          textTransform: "uppercase",
          letterSpacing: `${tracking}em`,
          color: COLORS.soft,
          opacity: subtitleOpacity,
          paddingLeft: `${tracking}em`,
        }}
      >
        AI-native browser
      </div>
    </AbsoluteFill>
  );
};
