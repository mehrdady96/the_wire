# Known Bugs and Limitations

- **Software-rendering performance:** Recent offline SwiftShader soaks averaged about 22–24 FPS. These are not hardware-rendering benchmarks.
- **Memory measurement:** The soak measures renderer geometry, texture, and program counts, not GPU memory bytes. JS heap telemetry is browser-dependent. The weak-rope soak covered one biome cycle without a rendered rebase, so long-run weak-rope memory behavior is not yet verified.
