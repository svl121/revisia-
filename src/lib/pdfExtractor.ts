import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export interface ExtractedPdfResult {
  text: string;
  pageCount: number;
  bytes: Uint8Array;
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function extractTextFromPdfBytes(data: Uint8Array): Promise<ExtractedPdfResult> {
  // Copie car pdf.js peut transférer/détacher le buffer
  const copy = new Uint8Array(data);
  const loadingTask = pdfjsLib.getDocument({ data: copy });
  const pdf = await loadingTask.promise;
  const pages: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const strings = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .filter(Boolean);
    const pageText = strings.join(' ').replace(/\s+/g, ' ').trim();
    if (pageText) {
      pages.push(`--- Page ${pageNum} ---\n${pageText}`);
    }
  }

  return {
    text: pages.join('\n\n'),
    pageCount: pdf.numPages,
    bytes: data,
  };
}

export async function extractTextFromBase64Pdf(base64: string): Promise<ExtractedPdfResult> {
  return extractTextFromPdfBytes(base64ToUint8Array(base64));
}

export async function extractTextFromFile(file: File): Promise<ExtractedPdfResult> {
  const buffer = await file.arrayBuffer();
  return extractTextFromPdfBytes(new Uint8Array(buffer));
}
