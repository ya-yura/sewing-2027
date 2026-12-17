// Растр той же страницы в ZPL сохраняет кириллицу даже на принтере без установленных шрифтов.
export async function* thermalPages(bytes: Uint8Array) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, useWorkerFetch: false });
  try {
    const doc = await task.promise;
    const factory = doc.canvasFactory as { create(w: number, h: number): { context: CanvasRenderingContext2D };
      destroy(item: { context: CanvasRenderingContext2D }): void };
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: 8 * 25.4 / 72 });
      const width = Math.round(viewport.width), height = Math.round(viewport.height);
      const target = factory.create(width, height);
      try {
        await page.render({ canvas: null, canvasContext: target.context, viewport, intent: "print" }).promise;
        const pixels = target.context.getImageData(0, 0, width, height).data;
        const stride = Math.ceil(width / 8);
        const bitmap = Buffer.alloc(stride * height);
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i]! >= 128) continue;
          const index = i / 4;
          bitmap[index >> 3] = bitmap[index >> 3]! | (128 >> (index % 8));
        }
        const len = bitmap.length;
        yield Buffer.from(`^XA^PW${width}^LL${height}^FO0,0^GFA,${len},${len},${stride},${bitmap.toString("hex").toUpperCase()}^FS^XZ\n`);
      } finally {
        factory.destroy(target);
        page.cleanup();
      }
    }
  } finally { await task.destroy(); }
}
