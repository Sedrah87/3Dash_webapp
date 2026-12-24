# Changes against kdcius/3Dash_webapp 1.2.9

- `server/`: small Node server that stores config and model in `/data`, serves the app and proxies the Home Assistant WebSocket with the Supervisor token. Only the message types the dashboard uses are passed on.
- `src/services/serverApi.ts`: shared storage client. Model, lights, displays, walls, tubes, side panel and location are shared; theme, camera, home view and render quality stay per device.
- Add-on uses ingress instead of port 8099; prebuilt files are committed, nothing is compiled on the Home Assistant machine.
- Redirects after onboarding are relative; no offline cache in the add-on build.
- Light color temperature uses `color_temp_kelvin` (`color_temp` was removed in Home Assistant 2026.3).
- `card/3dash-card.js`: dashboard card.
- Removed the original publishing workflows.
- `Replace Model` in the system settings swaps only the model file.
- Model materials accept more than four lights, so all lamps shine with `Textures` on. The limit is 48 lights.
- Parts of one lamp that stand at least 0.75 m apart get their own light (at most four).
- Compact view (`?view=compact`, card option `view: compact`): the plan from above with lamp buttons, transparent background and few frames while nothing changes.
- Devices: any Home Assistant entity (vacuum, switch, sensor and more) can be placed in the editor and shows as a button or value in the full and the compact view. A vacuum can clean one room per button. The proxy passes `config/area_registry/list` for the room picker.
- Card option `background` for the compact view: `transparent`, `grass`, `card` or any CSS background.
- Setting the model orientation shows a compass in the model. The environment settings move to the side so the model stays visible, the dial turns with the view, and changing the coordinates no longer resets the orientation.
- Lamp shades: model meshes named `Lampenschirm…` or `Lampshade…` cast no lamp or sun shadows and glow in the color of the lamp placed inside them. A tap on the shade switches the lamp.
- Dimmed lamps stay visibly lit instead of turning into a dark ball surrounded by light.
- Phones have a settings button at the top right. Before, the settings could not be opened there while the side panel had no cards.
- Ceilings: every model mesh named `Boden…` or `Floor…` gets an invisible ceiling of the same shape at the top of its walls. It only casts shadows: the sun no longer shines into rooms from above, and lamps with shadows light less into neighboring rooms. A lamp above the wall top lifts its ceiling.
