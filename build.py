from pathlib import Path

root = Path(__file__).resolve().parent
three = root / "node_modules" / "three"
library = (three / "build" / "three.min.js").read_text()
library = "void " + library[library.index("/**"):]
license_text = (three / "LICENSE").read_text()
page = (root / "page.html").read_text()
page = page.replace("/* LICENSE */", "/*\n" + license_text + "\n*/")
page = page.replace("/* THREE */", library)
page = page.replace("/* SCENE */", (root / "scene.js").read_text())
game = root / "game.js"
page = page.replace("/* GAME */", game.read_text() if game.exists() else "renderScene();")
(root / "the-wire.html").write_text(page)
