# Vega Editor reproduction for [vega/vega#4574](https://github.com/vega/vega/pull/4574)

Both screenshots show the **first uncheck of `showRed`** with the Canvas renderer. Both data tables contain just the blue row. The parent still draws and picks the removed red rectangle.

| [Parent 900d5b17](before-editor.png) | [Patch e7811b3f](after-editor.png) |
| --- | --- |
| ![Red square with showRed unchecked](before-1.png) | ![Blue square with showRed unchecked](after-1.png) |
| [Measurements](before-results.json) · [SVG](before-1.svg) | [Measurements](after-results.json) · [SVG](after-1.svg) |

## Manual check

1. Open a locally built Vega Editor or the corresponding preview. Select Vega, load [this specification](spec.json), choose Canvas in Settings, and reload with that setting saved. Use the same specification on each build.
2. Start with the red square. Uncheck `showRed`, move the pointer over the square, then check and uncheck it again. The patch draws and picks red → blue → red → blue. The parent stays red through all four states.
3. Inspect the SVG exports from the unchecked states. The patched view exports one blue path in the rectangle mark. The parent includes a red path too.

These are local production builds using the [project’s preview script](https://github.com/vega/vega/blob/e7811b3fc943a42e7974b076cc0105bd5760ee11/scripts/build-editor-preview.sh). The [hosted preview job](https://github.com/vega/vega/actions/runs/52869889400) was awaiting approval at the time of the check. The reload starts each measurement with Canvas already selected. Switching from SVG to Canvas in place initially produced a blank canvas in a separate trial on the patch. This check covers the filter interaction with an initialized Canvas renderer.

## Reproduce both builds

The test used Chrome 159.0.8154.113 in headless mode, a 1250 × 875 CSS viewport, a 2× display scale, macOS arm64, Node 26.15.1, and [Editor 16e0d3b](https://github.com/vega/editor/tree/16e0d3bdd3a2fb8368d1fe81670bb52ff8d20043). Use a separate Vega checkout. The preview script clones the latest Editor by default. To reproduce the pinned version when that changes, check out the Editor commit above in the script just after cloning and before npm ci. Keep both builds on that commit.

```sh
# In a fresh vega/vega checkout with PR 4574 fetched
git checkout --detach e7811b3fc943a42e7974b076cc0105bd5760ee11
export DISABLE_POSTINSTALL_SCRIPT=1 NOYARNPOSTINSTALL=1 HUSKY=0
npm ci
npm run build-editor-preview
mv editor/dist ../after
# Only vega-view-transforms changed at runtime. Reuse the linked packages.
git checkout --detach 900d5b1750a731674efbf69ad199a5ae15b0f1b6
VEGA_EDITOR_PREVIEW=1 npm run build -w vega-view-transforms
(cd editor && npm run build:only -- --base /)
mv editor/dist ../before
```

Place the `before` and `after` folders alongside the scripts in a separate copy of this evidence directory. Set `CHROME` to an installed Chrome executable. The Editor loads its pinned Monaco assets from jsDelivr. The browser check permits those assets and the local Editor origin.

```sh
npm install --ignore-scripts --no-save playwright-core@1.66.1 lz-string@1.5.0
CHROME="/path/to/chrome" python3 run-local.py after before
```

For a hosted build, use `CHROME="/path/to/chrome" node editor-check.cjs "$EDITOR_URL" after capture`. The assertions check the specification, renderer, checkbox, filtered rows, center pixel before and after pointer movement, pointer hit and SVG fills. The files with suffixes 0–3 correspond to the four checkbox states. Full Editor screenshots show the first uncheck.

OpenAI Codex built both Editors, wrote and ran the browser checks, and captured the screenshots at the account holder’s direction.
