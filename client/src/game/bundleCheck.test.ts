import { describe, expect, test } from "bun:test";
import {
  bundlePathsFromHtml,
  bundlePathsFromScriptUrls,
  isNewBundleAvailable,
} from "./bundleCheck";

// v2.77: cliente preso em bundle antigo (cache do WebView) tem que
// perceber o bundle novo na abertura e recarregar uma vez.
describe("conferência de bundle novo", () => {
  test("extrai o bundle do index publicado", () => {
    const html = '<script type="module" src="/assets/index-abc123.js"></script>';
    expect(bundlePathsFromHtml(html)).toEqual(["/assets/index-abc123.js"]);
    expect(bundlePathsFromHtml("<html>sem bundle</html>")).toEqual([]);
  });

  test("extrai o bundle rodando das URLs de script", () => {
    expect(
      bundlePathsFromScriptUrls([
        "https://gg-bilhar.onrender.com/assets/index-old999.js",
        "https://gg-bilhar.onrender.com/src/main.tsx",
      ]),
    ).toEqual(["/assets/index-old999.js"]);
  });

  test("bundle publicado diferente = recarrega; igual = fica", () => {
    expect(isNewBundleAvailable(["/assets/index-old.js"], ["/assets/index-new.js"])).toBe(true);
    expect(isNewBundleAvailable(["/assets/index-new.js"], ["/assets/index-new.js"])).toBe(false);
    expect(isNewBundleAvailable([], ["/assets/index-new.js"])).toBe(false);
    expect(isNewBundleAvailable(["/assets/index-old.js"], [])).toBe(false);
  });
});
