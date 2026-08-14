import type { EntryAnimationsValues } from "react-native-reanimated";
import { FadeIn, withSpring } from "react-native-reanimated";
import { computeHeroTransform, type HeroRect } from "./hero-transform";

const HERO_SPRING = { dampingRatio: 1, duration: 400 } as const;

export const buildHeroEntering = (origin: HeroRect | null) => {
  if (origin === null) return FadeIn.duration(200);

  return (values: EntryAnimationsValues) => {
    "worklet";
    const transform = computeHeroTransform(origin, {
      x: values.targetGlobalOriginX,
      y: values.targetGlobalOriginY,
      width: values.targetWidth,
      height: values.targetHeight,
    });

    return {
      initialValues: {
        transform: [
          { translateX: transform.translateX },
          { translateY: transform.translateY },
          { scaleX: transform.scaleX },
          { scaleY: transform.scaleY },
        ],
      },
      animations: {
        transform: [
          { translateX: withSpring(0, HERO_SPRING) },
          { translateY: withSpring(0, HERO_SPRING) },
          { scaleX: withSpring(1, HERO_SPRING) },
          { scaleY: withSpring(1, HERO_SPRING) },
        ],
      },
    };
  };
};
