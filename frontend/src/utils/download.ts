/** Has the browser save `blob` as a file named `fileName`. */
export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  // Some browsers only follow links that are in the page.
  document.body.append(link)
  link.click()
  link.remove()
  // Some browsers read the blob after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/** A week label made safe for a file name: "16/11 - 22/11" → "16_11_-_22_11". */
export const fileNamePart = (text: string) => text.replace(/[^\w-]+/g, '_')
