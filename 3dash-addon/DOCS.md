# 3Dash Shared

3D floorplan dashboard for Home Assistant, with one setup shared by all devices. Fork of kdcius/3Dash_webapp.

## Setup

1. Start the app and turn on **Show in sidebar**.
2. Open **3Dash** in the sidebar. Choose **Import Backup** to take over an existing 3Dash setup, or **Connect to Home Assistant** to upload a model. No URL or token is needed.
3. Other devices show the same setup right away.

## Dashboard card

Copy `card/3dash-card.js` to `config/www/3dash-card.js`, add `/local/3dash-card.js` as a JavaScript module resource, then use:

```yaml
type: custom:threedash-card
```

Options: `slug` (the app's full slug, only needed without the sidebar entry) and `height` (default: full height).

For a small card, use `view: compact`: the plan from above with lamp buttons. Tap switches a lamp, hold opens its dialog. More options: `aspect_ratio` (default 1), `textures: false` for the sketch style, `navigation_path` for a button to a full view, and `background` (`transparent`, `grass`, `card` or any CSS background).

## Devices

In the editor, **Devices → Add Device** places any Home Assistant entity on the plan: a vacuum, a switch, a sensor. Choose the entity, place it, and choose what a tap does. A vacuum can start, go home or clean one room (a Home Assistant area); place it once per room for one button each. Holding a button always opens the details.

## Replace the model

**Settings → System → Replace Model** swaps only the `.glb` file, for all devices. Lights, displays, walls and settings are kept.

Everything is placed by coordinates, so export the new file with the same origin, orientation and scale. Otherwise the lights end up in the wrong place. If the camera looks off afterwards, use **Reset** under Home View in the settings.

## Good to know

- Models can be up to 500 MB, but every device has to load the whole file. Smaller models start faster, especially on phones.
- Shared: model, lights, devices, displays, walls, tubes, side panel, location. Per device: theme, camera, home view, render quality.
- Open dashboards pick up changes from other devices within about 30 seconds.
- If two devices edit the same section at once, the last change wins.
- Every Home Assistant user who can open the app can edit the setup and control devices with the app's rights.
- The data is part of the app's Home Assistant backup.
