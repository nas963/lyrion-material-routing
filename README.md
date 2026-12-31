# Material Routing for Lyrion Music Server

Material Skin opens Server settings, plugin settings, extra player settings and Extras pages in a dialog, and the address bar never changes. So a refresh takes you back to the home screen, and the browser's Back button closes the whole dialog instead of returning to the previous page.

This plugin makes the address bar follow the settings dialog:

- **The address shows the open page.** For example, `…/material/#settings=/material/plugins/Waveform/settings/basic.html`. You can bookmark it.
- **Refresh** opens the dialog again on the same page.
- **Back** (in the browser, or the arrow in the dialog) goes to the previous page in the dialog. Saving a form does not count as a new page. Only when there is no previous page does it close the dialog, as before.

Material Skin itself is not changed. Material 6.5.1 and newer loads the script from the plugin. For an older version the plugin adds a small marked block to `<prefs>/material-skin/custom.js`; the rest of that file is left untouched. The script relies on Material Skin internals (tested with 6.5.2 and with the development version of 6.6.0). If a later Material version does the same by itself, the plugin steps aside: it only opens links saved earlier, and can then be removed. If the internals change, Material keeps working normally, just without this add-on.

## Install

In LMS, go to Settings > Plugins and add this repository URL at the bottom of the page:

```
https://nas963.github.io/lyrion-material-routing/repo.xml
```

Then enable **Material Routing**, restart LMS and reload Material in the browser.

## Development

- `tools/run-tests.sh` runs the tests (run it on the server).
- `python tools/build-release.py X.Y.Z` builds `dist/MaterialRouting-X.Y.Z.zip` and rewrites `repo.xml`.

## License

GPL-2.0, see [LICENSE](LICENSE).
