export const maxArquivo = 5 * 1024 * 1024;
export function formatoArquivo(bytes: Uint8Array) {
  const inicio = Array.from(bytes.slice(0, 12), (x) =>
    String.fromCharCode(x),
  ).join("");
  if (inicio.startsWith("%PDF-")) return "application/pdf";
  if (inicio.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (inicio.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (inicio.startsWith("RIFF") && inicio.endsWith("WEBP")) return "image/webp";
  return null;
}
