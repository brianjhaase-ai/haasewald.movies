/** Browser version: downloads the file (on an iPhone it goes to Files / the share sheet). */
export async function saveTextFile(name: string, text: string, mimeType: string): Promise<string> {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
}
