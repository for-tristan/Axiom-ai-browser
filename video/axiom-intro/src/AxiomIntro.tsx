import React from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { ArchScene } from "./components/ArchScene";
import { Background } from "./components/Background";
import { NameScene } from "./components/NameScene";
import { TaglineScene } from "./components/TaglineScene";
import { COLORS } from "./theme";
import {
  ARCH_DURATION,
  ARCH_FROM,
  NAME_DURATION,
  TAGLINE_DURATION,
  TAGLINE_FROM,
} from "./timing";

export const AxiomIntro: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.paper }}>
      <Background />

      <Sequence from={0} durationInFrames={NAME_DURATION} name="1 · Name">
        <NameScene />
      </Sequence>

      <Sequence from={ARCH_FROM} durationInFrames={ARCH_DURATION} name="2 · Architecture">
        <ArchScene />
      </Sequence>

      <Sequence from={TAGLINE_FROM} durationInFrames={TAGLINE_DURATION} name="3 · Tagline">
        <TaglineScene />
      </Sequence>
    </AbsoluteFill>
  );
};
