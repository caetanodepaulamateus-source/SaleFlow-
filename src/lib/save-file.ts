/**
 * Salva um arquivo gerado pelo app. Dentro do Claude usa o recurso de
 * downloads da página; no navegador comum, um link de download.
 */
type Downloads = { save(r: { filename: string; data: Blob | string }): Promise<unknown> };
type ClaudeHost = { use(name: string): Promise<unknown> };

export async function saveFile(filename: string, data: Blob | string) {
  const host = (window as unknown as { claude?: ClaudeHost }).claude;
  if (host?.use) {
    const downloads = (await host.use("downloads")) as Downloads | null;
    if (!downloads) throw new Error("Não dá para salvar arquivos aqui.");
    await downloads.save({ filename, data });
    return;
  }
  const blob = typeof data === "string" ? new Blob([data]) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
