from pathlib import Path
from subprocess import check_output

root = Path(__file__).resolve().parent
three = root / "node_modules" / "three"
bundle = check_output(
    ["node", "-e", """
        const { buildSync } = require('esbuild');
        const result = buildSync({
          entryPoints: ['src/main.js'], bundle: true, write: false,
          format: 'iife', target: 'es2022', minify: true,
          supported: { 'template-literal': false },
        });
        process.stdout.write(result.outputFiles[0].text);
    """],
    cwd=root,
    encoding="utf-8",
)
license_text = (three / "LICENSE").read_text(encoding="utf-8")
page = (root / "page.html").read_text(encoding="utf-8")
page = page.replace("/* BUNDLE */", "/*\n" + license_text + "\n*/\n" + bundle)
(root / "the-wire.html").write_text(page, encoding="utf-8")
