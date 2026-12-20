import { getShaderColorFromString, meshGradientFragmentShader, ShaderFitOptions, ShaderMount } from "@paper-design/shaders";

/** The same colours the guide glows in. */
const COLOURS = ["#a99bff", "#ff9bd6", "#ffc45c", "#8fe6d8", "#d9ccff", "#7c68e8"];

export function paintAurora(element: HTMLElement): ShaderMount {
  return new ShaderMount(
    element,
    meshGradientFragmentShader,
    {
      u_colors: COLOURS.map(getShaderColorFromString),
      u_colorsCount: COLOURS.length,
      u_distortion: 0.75,
      u_swirl: 0.22,
      u_grainMixer: 0.12,
      u_grainOverlay: 0.08,
      u_fit: ShaderFitOptions.cover,
      u_scale: 1,
      u_rotation: 0,
      u_originX: 0.5,
      u_originY: 0.5,
      u_offsetX: 0,
      u_offsetY: 0,
      u_worldWidth: 0,
      u_worldHeight: 0,
    },
    undefined,
    0.9,
    4000,
    1,
    900_000,
  );
}
