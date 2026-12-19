import type { Piece, Print } from "../../lib/pages.ts";

// Reads print out of photos and scans, in this browser. The picture itself is never sent anywhere.

const WIDE = 2200;

/** Grey, with the lightest paper made white and the darkest ink made black, so shadows matter less. */
function prepare(source: CanvasImageSource, width: number, height: number) {
  const scale = Math.min(2.5, Math.max(width < WIDE ? WIDE / width : 1, 0), 3200 / width, 4500 / height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const pen = canvas.getContext("2d", { willReadFrequently: true })!;
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(source, 0, 0, canvas.width, canvas.height);
  const image = pen.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = image;
  const [w, h] = [canvas.width, canvas.height];
  const grey = new Uint8ClampedArray(w * h);
  for (let i = 0; i < grey.length; i++) grey[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
  // The paper's own brightness around each spot: the light end of every small square.
  const size = 48;
  const [across, down] = [Math.ceil(w / size), Math.ceil(h / size)];
  const paper = new Float32Array(across * down);
  for (let y = 0; y < down; y++) {
    for (let x = 0; x < across; x++) {
      const seen = new Uint32Array(256);
      let n = 0;
      for (let j = y * size; j < Math.min(h, (y + 1) * size); j += 3) for (let i = x * size; i < Math.min(w, (x + 1) * size); i += 3, n++) seen[grey[j * w + i]]++;
      let left = n * 0.2;
      let level = 255;
      while (level > 1 && (left -= seen[level]) > 0) level--;
      paper[y * across + x] = Math.max(level, 60);
    }
  }
  const at = (x: number, y: number) => paper[Math.min(down - 1, Math.max(0, y)) * across + Math.min(across - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) {
    const gy = y / size - 0.5;
    const [y0, fy] = [Math.floor(gy), gy - Math.floor(gy)];
    for (let x = 0; x < w; x++) {
      const gx = x / size - 0.5;
      const [x0, fx] = [Math.floor(gx), gx - Math.floor(gx)];
      const light = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
      const v = Math.min(255, Math.max(0, ((grey[y * w + x] / light - 0.35) / 0.55) * 255));
      const i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  pen.putImageData(image, 0, 0);
  return canvas;
}

/** Each page of a scanned PDF, drawn as a picture. */
async function pages(file: File, password?: string) {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()), { password });
  const made: HTMLCanvasElement[] = [];
  for (let n = 1; n <= Math.min(pdf.numPages, 30); n++) {
    const page = await pdf.getPage(n);
    const plain = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: WIDE / plain.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
    made.push(prepare(canvas, canvas.width, canvas.height));
  }
  return made;
}

type Word = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } };
const MONEY = /^[-(+]?₦?\d[\d.,]*[.,]\d{2}\)?(CR|DR|-)?$/i;

/** Commas and full stops look alike in print, so money is put back in its usual form and marked for checking. */
function tidy(word: Word): Word {
  let text = word.text.replace(/[|[\]{}]/g, "").trim();
  let confidence = word.confidence;
  if (MONEY.test(text) && !/^[-(+]?₦?(\d{1,3}(,\d{3})+|\d+)\.\d{2}\)?(CR|DR|-)?$/i.test(text)) {
    const [, start, digits, kobo, end] = text.match(/^([-(+]?₦?)(\d[\d.,]*)[.,](\d{2})(\)?(?:CR|DR|-)?)$/i)!;
    text = `${start}${Number(digits.replace(/[.,]/g, "")).toLocaleString("en-US")}.${kobo}${end}`;
    confidence = Math.min(confidence, 60);
  }
  return { ...word, text, confidence };
}

/** Ruled lines and the edge of the paper come out as a stray letter or two that the reader itself does not believe. */
const speck = (w: Word) => w.confidence < 40 && w.text.length <= 2 && !/\d/.test(w.text);

/** Words on the same level become one line of print, split where there is a wide space or an amount. */
export function toPrints(words: Word[], page: number): Print[] {
  const lines: { y: number; tall: number; words: Word[] }[] = [];
  for (const word of words.map(tidy).filter((w) => w.text && !/^[-_—~.=]+$/.test(w.text.length > 1 ? w.text : "") && !speck(w)).sort((a, b) => a.bbox.y0 + a.bbox.y1 - b.bbox.y0 - b.bbox.y1)) {
    const [y, tall] = [(word.bbox.y0 + word.bbox.y1) / 2, word.bbox.y1 - word.bbox.y0];
    const line = lines.findLast((l) => Math.abs(l.y - y) < Math.max(l.tall, tall) * 0.5);
    if (!line) lines.push({ y, tall, words: [word] });
    else {
      line.words.push(word);
      line.y += (y - line.y) / line.words.length;
      line.tall = Math.max(line.tall, tall);
    }
  }
  const usual = lines.map((l) => l.tall).sort((a, b) => a - b)[lines.length >> 1] ?? 20;
  return lines.map(({ y, tall, words: some }) => {
    const pieces: Piece[] = [];
    for (const w of some.sort((a, b) => a.bbox.x0 - b.bbox.x0)) {
      const last = pieces.at(-1);
      const apart = !last || w.bbox.x0 - last.to > usual * 1.1 || MONEY.test(w.text) || MONEY.test(last.text);
      if (apart) pieces.push({ text: w.text, from: w.bbox.x0, to: w.bbox.x1, sure: w.confidence });
      else {
        last.text += ` ${w.text}`;
        last.to = w.bbox.x1;
        last.sure = Math.min(last.sure!, w.confidence);
      }
    }
    return { page, down: y, tall: Math.min(tall, usual * 1.5), pieces };
  });
}

export const isPicture = (file: File) => file.type.startsWith("image/") || /\.(jpe?g|png|webp|bmp|heic)$/i.test(file.name);

/** `tell` is given a line to show while it works, which takes some seconds for each page. */
export async function readPictures(files: File[], tell: (progress: string) => void, password?: string): Promise<Print[]> {
  tell("Getting the reader ready");
  const sheets: HTMLCanvasElement[] = [];
  for (const file of files) {
    if (!isPicture(file)) sheets.push(...(await pages(file, password)));
    else {
      const image = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
      if (!image) throw new Error("This picture could not be opened. Save it as JPG or PNG and try again.");
      sheets.push(prepare(image, image.width, image.height));
    }
  }
  const { createWorker, PSM } = await import("tesseract.js");
  let page = 0;
  const reader = await createWorker("eng", 1, {
    workerPath: "/ocr/worker.min.js", corePath: "/ocr/tesseract-core-simd-lstm.wasm.js", langPath: "/ocr", workerBlobURL: false,
    logger: (m) => m.status === "recognizing text" && tell(`Reading page ${page} of ${sheets.length}, ${Math.round(m.progress * 100)}%`),
  });
  try {
    await reader.setParameters({ tessedit_pageseg_mode: PSM.AUTO, preserve_interword_spaces: "1" });
    const prints: Print[] = [];
    for (const sheet of sheets) {
      page++;
      const { data } = await reader.recognize(sheet, { rotateAuto: true }, { blocks: true });
      const words = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)));
      prints.push(...toPrints(words, page));
    }
    if (!prints.length) throw new Error("No print could be read. Take the picture again in good light, flat and close.");
    return prints;
  } finally {
    await reader.terminate();
  }
}
