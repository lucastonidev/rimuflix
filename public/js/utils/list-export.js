export function sanitizeFileName(name) {
  return (
    String(name || "lista")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9-_]+/gi, "_")
      .replace(/^_+|_+$/g, "")
      .toLowerCase() || "lista"
  );
}

export function exportTitlesToTxt(listName, titles) {
  const cleanTitles = (titles || [])
    .map((t) => String(t || "").trim())
    .filter(Boolean);

  if (cleanTitles.length === 0) {
    return false;
  }

  const content = cleanTitles
    .map((title, index) => `#${index + 1}. ${title}`)
    .join("\n");

  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${sanitizeFileName(listName)}.txt`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
