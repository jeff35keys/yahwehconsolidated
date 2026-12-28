export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function getServerTimestamp() {
  const response = await fetch("/api/time", { cache: "no-store" });
  if (!response.ok) {
    throw new Error("Could not retrieve the server time for this export.");
  }

  const result = (await response.json()) as { timestamp?: unknown };
  if (typeof result.timestamp !== "string") {
    throw new Error("The server returned an invalid timestamp.");
  }

  const timestamp = new Date(result.timestamp);
  if (Number.isNaN(timestamp.getTime())) {
    throw new Error("The server returned an invalid timestamp.");
  }

  const iso = timestamp.toISOString();
  return {
    date: iso.slice(0, 10),
    display: `${iso.slice(0, 19).replace("T", " ")} UTC`,
  };
}

export async function loadShoppingHubLogo() {
  const response = await fetch(
    "/images/EMC%20Shopping%20Hub%20Promotional%20Banner.png",
  );
  if (!response.ok) {
    throw new Error("Could not load the EMC Shopping Hub banner for an export.");
  }
  const blob = await response.blob();
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(
          new Error("Could not prepare the EMC Shopping Hub banner for an export."),
        );
        return;
      }
      resolve(reader.result);
    };
    reader.onerror = () =>
      reject(
        reader.error ?? new Error("Could not read the EMC Shopping Hub banner."),
      );
    reader.readAsDataURL(blob);
  });
  return { bytes, dataUrl };
}
