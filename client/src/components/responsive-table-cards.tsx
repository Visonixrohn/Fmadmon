import { useEffect } from "react";

export function ResponsiveTableCards() {
  useEffect(() => {
    const root = document.querySelector("main");
    if (!root) return;

    const enhanceTable = (table: HTMLTableElement) => {
      const headerRow = table.querySelector<HTMLTableRowElement>(":scope > thead > tr");
      if (!headerRow) return;

      const labels = Array.from(headerRow.cells, (cell) => cell.textContent?.trim() || "");
      if (!labels.some(Boolean)) return;

      table.dataset.mobileCardView = "true";
      Array.from(table.tBodies).forEach((body) => {
        Array.from(body.rows).forEach((row) => {
          Array.from(row.cells).forEach((cell, index) => {
            const label = labels[index];
            if (label) cell.dataset.mobileLabel = label;
          });
        });
      });
    };

    const enhanceTables = (node: ParentNode) => {
      if (node instanceof HTMLTableElement) enhanceTable(node);
      node.querySelectorAll("table").forEach(enhanceTable);
    };

    enhanceTables(root);

    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (node instanceof HTMLElement) enhanceTables(node);
        });
        if (mutation.type === "characterData" || mutation.type === "childList") {
          const table = mutation.target instanceof HTMLTableElement
            ? mutation.target
            : mutation.target.parentElement?.closest("table");
          if (table) enhanceTable(table);
        }
      });
    });

    observer.observe(root, { childList: true, characterData: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  return null;
}
