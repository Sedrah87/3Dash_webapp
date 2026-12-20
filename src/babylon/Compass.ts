import { DynamicTexture, Mesh, MeshBuilder, StandardMaterial, Color3, type GlowLayer, type Scene } from '@babylonjs/core';

const TEX = 1024;

export interface Compass {
  /** Degrees clockwise (seen from above) from the model's +Z axis to true north. */
  setNorth: (degrees: number) => void;
  dispose: () => void;
}

function draw(ctx: CanvasRenderingContext2D): void {
  ctx.translate(TEX / 2, TEX / 2);
  ctx.lineJoin = 'round';

  // Ring and ticks, dark underneath so that it reads on any floor
  for (const [color, width] of [['rgba(10,14,26,0.65)', 22], ['#ffffff', 9]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(0, 0, 380, 0, Math.PI * 2);
    ctx.stroke();
    for (let deg = 0; deg < 360; deg += 30) {
      ctx.save();
      ctx.rotate((deg * Math.PI) / 180);
      ctx.beginPath();
      ctx.moveTo(0, -380);
      ctx.lineTo(0, deg % 90 ? -352 : -330);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Needle: red half points north
  const half = (color: string, tip: number) => {
    ctx.beginPath();
    ctx.moveTo(0, tip);
    ctx.lineTo(52, 0);
    ctx.lineTo(-52, 0);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(10,14,26,0.75)';
    ctx.lineWidth = 14;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
  };
  half('#f4f6fa', 310);
  half('#e5342b', -310);
  ctx.beginPath();
  ctx.arc(0, 0, 20, 0, Math.PI * 2);
  ctx.fillStyle = '#0a0e1a';
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 104px sans-serif';
  ctx.strokeStyle = 'rgba(10,14,26,0.8)';
  ctx.lineWidth = 20;
  for (const [letter, x, y] of [['N', 0, -448], ['E', 448, 0], ['S', 0, 448], ['W', -448, 0]] as const) {
    ctx.strokeText(letter, x, y);
    ctx.fillStyle = letter === 'N' ? '#ff4a40' : '#ffffff';
    ctx.fillText(letter, x, y);
  }
}

/** Compass lying flat above the model, always drawn on top of it. */
export function createCompass(
  scene: Scene,
  at: { x: number; y: number; z: number },
  size: number,
  glowLayer: GlowLayer | null,
): Compass {
  const texture = new DynamicTexture('compassTex', TEX, scene, true);
  texture.hasAlpha = true;
  texture.anisotropicFilteringLevel = 8;
  draw(texture.getContext() as unknown as CanvasRenderingContext2D);
  texture.update();

  const material = new StandardMaterial('compassMat', scene);
  material.diffuseTexture = texture;
  material.useAlphaFromDiffuseTexture = true;
  material.emissiveColor = Color3.White();
  material.disableLighting = true;
  material.backFaceCulling = false;

  const mesh: Mesh = MeshBuilder.CreateGround('compass', { width: size, height: size }, scene);
  mesh.position.set(at.x, at.y, at.z);
  mesh.material = material;
  mesh.renderingGroupId = 1;
  mesh.isPickable = false;
  mesh.applyFog = false;
  glowLayer?.addExcludedMesh(mesh);

  return {
    setNorth: (degrees) => { mesh.rotation.y = (degrees * Math.PI) / 180; },
    dispose: () => {
      glowLayer?.removeExcludedMesh(mesh);
      mesh.dispose(false, true);
    },
  };
}
