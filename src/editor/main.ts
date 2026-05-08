import CreativeEditorSDK from "@cesdk/cesdk-js";
import { registerTemplatesDock } from "./templates-dock";

declare global {
  interface Window {
    __CESDK_LICENSE__?: string;
    __CESDK_TEMPLATE_ID__?: string;
    __CESDK_API_BASE__?: string;
  }
}

async function main() {
  const license = window.__CESDK_LICENSE__;
  const id = window.__CESDK_TEMPLATE_ID__;
  const api = window.__CESDK_API_BASE__;
  if (!license || !id || !api) {
    document.body.textContent = "Editor bootstrap missing (license/id/api)";
    return;
  }

  // Save is wired via the configuration `callbacks.onSave`. The default save
  // button in the navigation bar invokes this callback with the serialized scene.
  const cesdk = await CreativeEditorSDK.create("#cesdk", {
    license,
    callbacks: {
      onSave: async (sceneJson) => {
        await fetch(`${api}/scene/${id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: sceneJson,
        });
      },
    },
  });

  // Load the current scene
  const sceneJson = await fetch(`${api}/scene/${id}`).then((r) => r.text());
  await cesdk.engine.scene.loadFromString(sceneJson);

  // Register the one custom dock entry
  registerTemplatesDock(cesdk, api);
}

main().catch((e) => {
  console.error(e);
  document.body.textContent = String(e);
});
