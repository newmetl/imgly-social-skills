import CreativeEngine from "@cesdk/node";
import { writeFile } from "node:fs/promises";

async function main() {
  const license = process.env.CESDK_TEST_LICENSE;
  if (!license) throw new Error("CESDK_TEST_LICENSE env var required");

  const engine = await CreativeEngine.init({ license });
  try {
    engine.scene.create();
    const page = engine.scene.getCurrentPage();
    if (page == null) throw new Error("scene.create did not produce a page");
    engine.block.setFloat(page, "width", 1080);
    engine.block.setFloat(page, "height", 1080);

    const bg = engine.block.create("graphic");
    engine.block.setShape(bg, engine.block.createShape("rect"));
    engine.block.setFill(bg, engine.block.createFill("image"));
    engine.block.setFloat(bg, "width", 1080);
    engine.block.setFloat(bg, "height", 1080);
    engine.block.setName(bg, "background");
    engine.block.setPlaceholderEnabled(bg, true);
    engine.block.appendChild(page, bg);

    const headline = engine.block.create("text");
    engine.block.setString(headline, "text/text", "{{headline}}");
    engine.block.setFloat(headline, "x", 64);
    engine.block.setFloat(headline, "y", 480);
    engine.block.setFloat(headline, "width", 952);
    engine.block.setFloat(headline, "height", 200);
    engine.block.appendChild(page, headline);
    engine.variable.setString("headline", "");

    const json = await engine.scene.saveToString();
    await writeFile("assets/base-template.scene", json, "utf8");
    console.log("Wrote assets/base-template.scene");
  } finally {
    engine.dispose?.();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
