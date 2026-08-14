export interface HeroRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HeroTransform {
  translateX: number;
  translateY: number;
  scaleX: number;
  scaleY: number;
}

export const computeHeroTransform = (origin: HeroRect, target: HeroRect): HeroTransform => {
  "worklet";
  return {
    translateX: origin.x - target.x,
    translateY: origin.y - target.y,
    scaleX: origin.width / target.width,
    scaleY: origin.height / target.height,
  };
};
