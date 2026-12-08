export interface WebGLCapability {
  supported: boolean;
  isSoftwareGl: boolean;
  prefersReducedMotion: boolean;
}

export function detectWebGLCapability(): WebGLCapability {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (typeof document === 'undefined') {
    return { supported: false, isSoftwareGl: true, prefersReducedMotion };
  }

  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGLRenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) {
      return { supported: false, isSoftwareGl: true, prefersReducedMotion };
    }

    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');

    const isSoftwareGl = /SwiftShader|llvmpipe|Software Rasterizer|Microsoft Basic Render/i.test(
      rendererStr
    );

    const loseExt = gl.getExtension('WEBGL_lose_context');
    loseExt?.loseContext();

    return { supported: true, isSoftwareGl, prefersReducedMotion };
  } catch {
    return { supported: false, isSoftwareGl: true, prefersReducedMotion };
  }
}
