import { gsap } from "gsap/gsap-core";
import { Color, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, OrthographicCamera, PlaneGeometry, Scene, ShadowMaterial, SphereGeometry, WebGLRenderer, type BufferGeometry } from "three";

// Scene units: one is the strip's height (at most 12rem). The narrowest wide screen's strip is 2.5 wide: the
// solids' places (below), this travel and the shadows stay inside it, so nothing rolls out of view.
const TRAVEL = 0.75;
// With the last one's later start the whole roll ends within 5 s: longer motion would need a pause button (WCAG 2.2.2).
const SECONDS = 4;

/**
 * A solid's matte surface with growth rings around its own z axis, a little off centre, so that its turning shows.
 * After upgrading three, look at the rings: if it renames one of these includes, they vanish without an error.
 */
function wood(light: string, dark: string, rings: number) {
  const material = new MeshStandardMaterial({ color: light, roughness: 0.85 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.ringColor = { value: new Color(dark) };
    shader.uniforms.rings = { value: rings };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWood;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWood = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWood;\nuniform vec3 ringColor;\nuniform float rings;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec2 p = vWood.xy - vec2(0.05, 0.03);
        float a = atan(p.y, p.x);
        float ring = fract(length(p) * rings * (1.0 + 0.05 * sin(a * 2.0 + 0.6) + 0.03 * sin(a * 3.0)));
        diffuseColor.rgb = mix(diffuseColor.rgb, ringColor, 0.6 * smoothstep(0.35, 0.85, ring) * (1.0 - smoothstep(0.9, 1.0, ring)));`,
      );
  };
  return material;
}

/**
 * Three turned solids rolling slowly along a floor at the bottom of `box`, once, then resting, each turning by exactly the
 * distance it travels. Colours are the page's stone tokens. Draws into `canvas`, whose `gl` context the caller made.
 * Returns the clean-up; a lost context cleans up by itself and leaves the box empty.
 */
export function rollingSolids(box: HTMLElement, canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
  const css = getComputedStyle(box);
  const token = (name: string) => css.getPropertyValue(name).trim();

  const renderer = new WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  const scene = new Scene();
  // Looking slightly down, so the floor reads as a floor. resize() sets its width.
  const camera = new OrthographicCamera(0, 1, 0.86, -0.14, 0.1, 10);
  camera.position.set(0, 1, 4);
  camera.rotation.x = -Math.atan(1 / 4);

  const sun = new DirectionalLight(0xffffff, 2.2);
  sun.position.set(0.6, 3, 1.6);
  sun.target.position.set(1.4, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 6;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 1.5, bottom: -1.5, near: 0.1, far: 8 });
  const floor = new Mesh(new PlaneGeometry(12, 4), new ShadowMaterial({ color: token("--foreground"), opacity: 0.14 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(new HemisphereLight(0xffffff, token("--border"), 1.9), sun, sun.target, floor);

  /** One solid on the floor at `x`. `tilt` turns its grain away from the roll's axis. */
  const solid = (geometry: BufferGeometry, material: MeshStandardMaterial, r: number, x: number, tilt = 0) => {
    const mesh = new Mesh(geometry, material);
    mesh.rotation.set(tilt, tilt / 2, 0);
    mesh.castShadow = true;
    const body = new Group().add(mesh);
    body.position.set(x, r, 0);
    scene.add(body);
    return { body, r, x };
  };
  const solids = [
    solid(new CylinderGeometry(0.29, 0.29, 0.2, 96).rotateX(Math.PI / 2), wood(token("--chart-ramp-to"), token("--control"), 26), 0.29, 1.22),
    solid(new SphereGeometry(0.2, 64, 48), wood(token("--border"), token("--chart-ramp-to"), 22), 0.2, 0.6, 1.1),
    solid(new SphereGeometry(0.11, 48, 32), wood(token("--chart-1"), token("--foreground"), 34), 0.11, 0.17, 0.9),
  ];

  const draw = () => renderer.render(scene, camera);
  // The front one leaves first. Each step sets the turn from the distance, so it can't slip.
  const roll = gsap.timeline({ paused: true, onUpdate: draw });
  solids.forEach(({ body, r, x }, i) => {
    roll.to(body.position, { x: x + TRAVEL, duration: SECONDS, ease: "sine.inOut", onUpdate: () => { body.rotation.z = (x - body.position.x) / r; } }, i * 0.4);
  });

  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  let onScreen = false;
  const play = () => { roll.paused(still.matches || !onScreen); };
  const seen = new IntersectionObserver(([entry]) => {
    onScreen = entry!.isIntersecting;
    play();
  });
  const size = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = box;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.right = w / h;
    camera.updateProjectionMatrix();
    draw();
  });

  const stop = () => {
    roll.kill();
    seen.disconnect();
    size.disconnect();
    still.removeEventListener("change", play);
    canvas.removeEventListener("webglcontextlost", stop);
    canvas.remove();
    for (const mesh of [floor, ...solids.map((s) => s.body.children[0] as Mesh<BufferGeometry, MeshStandardMaterial>)]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    sun.dispose();
    renderer.dispose();
    if (!gl.isContextLost()) renderer.forceContextLoss();
  };
  still.addEventListener("change", play);
  canvas.addEventListener("webglcontextlost", stop);
  // Out of the flow: its fixed pixel size would keep the box from shrinking with the window. The fade is globals.css's,
  // none under reduced motion.
  canvas.className = "review-fade-in absolute inset-0";
  box.append(canvas);
  seen.observe(box);
  size.observe(box);
  return stop;
}
