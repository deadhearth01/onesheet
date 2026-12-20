import {
  getShaderColorFromString,
  getShaderNoiseTexture,
  grainGradientFragmentShader,
  GrainGradientShapes,
  ShaderFitOptions,
  ShaderMount,
} from "@paper-design/shaders";

/** Paints a slow, grainy wash in the page's own colours. Without WebGL the plain colour simply stays. */
function paint(element: HTMLElement): void {
  const style = getComputedStyle(element);
  const colour = (name: string) => style.getPropertyValue(name).trim();
  const isSleeve = element.dataset.backdrop === "sleeve";
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const speed = 0.6;
  const shader = new ShaderMount(
    element,
    grainGradientFragmentShader,
    {
      u_colorBack: getShaderColorFromString(colour("--sheet")),
      u_colors: [colour("--belt"), colour("--soft"), colour("--sheet")].map(getShaderColorFromString),
      u_colorsCount: 3,
      u_softness: isSleeve ? 0.75 : 1,
      u_intensity: isSleeve ? 0.35 : 0.2,
      u_noise: isSleeve ? 0.35 : 0.25,
      u_shape: isSleeve ? GrainGradientShapes.wave : GrainGradientShapes.corners,
      u_noiseTexture: getShaderNoiseTexture(),
      u_fit: ShaderFitOptions.cover,
      u_scale: isSleeve ? 1.6 : 1,
      u_rotation: 0,
      u_originX: 0.5,
      u_originY: 0.5,
      u_offsetX: 0,
      u_offsetY: 0,
      u_worldWidth: 0,
      u_worldHeight: 0,
    },
    undefined,
    still ? 0 : speed,
    12_000,
    1,
    1_200_000,
  );
  element.classList.add("is-painted");
  if (still) return;

  // Moving backgrounds need an end or an off switch: the glow settles, the sleeve gets a Pause button.
  const pause = element.parentElement?.querySelector<HTMLButtonElement>("[data-pause]");
  if (!pause) {
    setTimeout(() => shader.setSpeed(0), 5000);
    return;
  }
  let moving = true;
  pause.hidden = false;
  pause.addEventListener("click", () => {
    moving = !moving;
    shader.setSpeed(moving ? speed : 0);
    pause.textContent = moving ? "Pause motion" : "Play motion";
  });
}

const texture = getShaderNoiseTexture();
const start = () => {
  for (const element of document.querySelectorAll<HTMLElement>("[data-backdrop]")) {
    try {
      paint(element);
    } catch {
      // No WebGL here. The plain colour behind it is fine.
    }
  }
};
if (!texture || texture.complete) start();
else texture.addEventListener("load", start, { once: true });
