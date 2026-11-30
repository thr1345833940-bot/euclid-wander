# Aladin Lite 3.8.2

- Project: https://github.com/cds-astro/aladin-lite
- Documentation: https://cds-astro.github.io/aladin-lite/
- Package: https://registry.npmjs.org/aladin-lite/3.8.2
- Source tarball: https://registry.npmjs.org/aladin-lite/-/aladin-lite-3.8.2.tgz
- Version: 3.8.2 (fixed non-beta release)
- License: LGPL-3.0-or-later; preserve `COPYING`, `COPYING.LESSER`, and `LICENSE`.
- Upstream source tag: https://github.com/cds-astro/aladin-lite/tree/v3.8.2

`dist/aladin.js` is the unmodified official npm ES-module bundle. The source tarball was checked against the npm registry SHA-1 before extraction. No engine code is modified.

The npm bundle embeds its WASM core as a base64 data URL and injects its own CSS; no separate engine WASM or CSS fetch is necessary. Toolbar icon assets are also embedded as data URLs. Remote astronomical image tiles and optional search/catalog services still require network access. Set `log: false` to disable the default CDS startup log request. The SAMP feature is off by default and should remain off in this application.

Keep Aladin's logo and project link intact in the viewer (per upstream embedding terms). There is no `showLogo` option in this version.

## Module usage

```html
<div id="sky" style="height:100vh"></div>
<script type="module">
import A from './vendor/aladin-lite-3.8.2/dist/aladin.js';
await A.init;
const sky = A.aladin('#sky', {
  survey: 'https://sky.esa.int/esasky-tap/hips/DSSColor/',
  target: '10.6847 41.2688',
  fov: 3,
  cooFrame: 'ICRSd',
  projection: 'SIN',
  showLayersControl: false,
  showZoomControl: false,
  showFullscreenControl: false,
  showSimbadPointerControl: false,
  showCooGridControl: false,
  showSettingsControl: false,
  showColorPickerControl: false,
  showShareControl: false,
  showFrame: false,
  showFov: false,
  showCooLocation: false,
  showProjectionControl: false,
  showContextMenu: false,
  showStatusBar: false,
  showReticle: false,
  gridOptions: { enabled: false, showLabels: true },
  log: false,
  samp: false
});
</script>
```

Serve over localhost HTTP rather than opening the HTML with file://. A WebGL2-capable browser is required.

## Image layer API details for 3.8.2

Both `A.HiPS(url, options)` and its compatibility alias `A.imageHiPS(url, options)` are present. Prefer `A.HiPS`.

`sky.setBaseImageLayer(hipsOrUrl)` returns the HiPS object, not a Promise. The HiPS object's `.query` is the Promise for reading/validating its properties. Awaiting `.query` does not mean all visible image tiles have loaded. To know when it has been added to the rendering engine, provide `successCallback` on `A.HiPS`. Provide `errorCallback` for metadata/addition failures. These callbacks also do not mean all visible tiles have arrived.

```js
const hips = A.HiPS(serviceUrl, {
  name: '巡天名称',
  successCallback(layer) { /* layer has been added */ },
  errorCallback(error) { /* metadata/addition error */ }
});
sky.setBaseImageLayer(hips);
hips.query.catch(error => { /* properties fetch failed */ });
```

Pass an explicit verified service URL to avoid a startup dependency on the CDS registry for ID resolution. A catalogue identifier such as `P/DSS2/color` invokes the CDS registry. If an image load fails and the viewer is empty, upstream may attempt its built-in default DSS fallback.
