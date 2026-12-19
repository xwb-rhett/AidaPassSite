export const artStyles = {
  flat: "扁平概念插画",
  editorial: "科技杂志插画",
  isometric: "等距 3D",
  sketch: "手绘线稿",
  pixel: "像素艺术",
  custom: "自定义",
} as const;

export const artTextLimit = 400;
export type ArtStyle = keyof typeof artStyles;
export type ArtDirection = {
  style?: ArtStyle;
  prompt?: string;
  negative?: string;
  cover?: string;
  inline?: string;
};
