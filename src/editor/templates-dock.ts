import type CreativeEditorSDK from "@cesdk/cesdk-js";

type TemplateInfo = { id: string; name: string; editUrl: string };

export function registerTemplatesDock(cesdk: CreativeEditorSDK, apiBase: string): void {
  cesdk.ui.registerComponent("cesdk-mcp.templates-button", ({ builder }) => {
    builder.Button("templates", {
      label: "Templates",
      icon: "@imgly/Library",
      onClick: async () => {
        const list: TemplateInfo[] = await fetch(`${apiBase}/api/templates`).then((r) =>
          r.json(),
        );
        if (list.length === 0) {
          window.alert("Keine Templates vorhanden.");
          return;
        }
        const choice = window.prompt(
          "Templates:\n" +
            list.map((t, i) => `${i + 1}. ${t.name} (${t.id})`).join("\n") +
            "\n\nNummer eingeben:",
        );
        if (!choice) return;
        const idx = Number(choice) - 1;
        const target = list[idx];
        if (Number.isFinite(idx) && target) {
          window.location.href = target.editUrl;
        }
      },
    });
  });

  cesdk.ui.insertOrderComponent({ in: "ly.img.dock", position: "end" }, [
    "ly.img.spacer",
    "cesdk-mcp.templates-button",
  ]);
}
