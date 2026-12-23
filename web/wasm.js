// Loads blood.wasm one time. The page works without it.
let ex = null;
const needs = ["sfx_render", "sfx_ptr", "fluid_init", "fluid_step", "fluid_splash", "fluid_ptr"];

export const wasm = () => ex;
export const wasmReady = (async () => {
  try {
    const res = await fetch("blood.wasm");
    if (!res.ok) return null;
    const { instance } = await WebAssembly.instantiate(await res.arrayBuffer(), {});
    if (!(instance.exports.memory instanceof WebAssembly.Memory) || needs.some((n) => typeof instance.exports[n] !== "function")) return null;
    return (ex = instance.exports);
  } catch { return null; }
})();
