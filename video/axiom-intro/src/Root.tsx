import React from "react";
import { Composition } from "remotion";
import { AxiomIntro } from "./AxiomIntro";
import { FPS, TOTAL_DURATION } from "./timing";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="AxiomIntro"
      component={AxiomIntro}
      durationInFrames={TOTAL_DURATION}
      fps={FPS}
      width={1920}
      height={1080}
    />
  );
};
