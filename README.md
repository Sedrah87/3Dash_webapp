# 3Dash Shared

An interactive 3D floorplan for [Home Assistant](https://www.home-assistant.io/), with **one setup for all devices**. Load a 3D model of your home, place your lights in it, and control them from the sidebar or a dashboard.

This is a fork of [kdcius/3Dash_webapp](https://github.com/kdcius/3Dash_webapp). The original keeps the model and the setup in each browser. Here, a Home Assistant app stores them on the server:

- Set up once, and every phone, tablet and computer shows the same home.
- It opens through Home Assistant, so there is no extra port, no access token and no separate HTTPS setup.
- A card shows the 3D view inside any dashboard.
- The model can be replaced without starting over.

[CHANGES.md](CHANGES.md) lists all differences from the original.

## Features

- **3D floorplan**: load a `.glb` model and move around in it
- **Lights**: switch, dim and color lights in the scene (on/off, dimmable, warm/cold, RGB, RGBW and IR remote)
- **Candles**: a light with the shape *Candle* or *Three candles* gets moving flames and a flickering light
- **Wall displays**: show sensor values on surfaces inside the model. A display hides while its sensors are unknown or unavailable, unless *Show without value* is on
- **Network tubes**: animated tubes for network throughput
- **Sun and weather**: the sun follows your location, with optional rain, snow and clouds
- **Side panel**: cards for scripts, indicators and graphs
- **Editor**: place lights, devices, displays, shadow walls and tubes in the browser
- **Backup**: export and import the setup as a ZIP file
- **Two looks**: the model's own materials, or a sketch style

## Installation

You need a Home Assistant installation that supports apps (formerly called add-ons), on `amd64` or `aarch64`.

[![Add repository to Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2FSedrah87%2F3Dash_webapp%23server-storage)

1. Use the button, or open the app store in Home Assistant's settings, choose **Repositories** in the menu and add this address, including the part after `#`:

   ```
   https://github.com/Sedrah87/3Dash_webapp#server-storage
   ```

2. Install **3Dash Shared**, start it and turn on **Show in sidebar**.
3. Open **3Dash** in the sidebar. Choose **Connect to Home Assistant** to upload a model, or **Import Backup** to take over an existing 3Dash setup.

To update, choose **Check for updates** in the app store, then reload the 3D view on each device.

## Dashboard card

1. Copy [`card/3dash-card.js`](card/3dash-card.js) to `config/www/3dash-card.js`.
2. Add `/local/3dash-card.js` as a JavaScript module under the dashboard resources.
3. Add the card:

   ```yaml
   type: custom:threedash-card
   ```

| Option | Meaning | Default |
|---|---|---|
| `slug` | Full slug of the app, only needed without the sidebar entry | found automatically |
| `height` | Height of the card, such as `600px` | full height |
| `view` | `compact` shows the plan from above, for a small card | full app |
| `aspect_ratio` | Compact view: width divided by height, unless `height` is set | `1` |
| `textures` | Compact view: `false` for the sketch style | `true` |
| `navigation_path` | Compact view: adds a button that opens this dashboard page | none |
| `background` | Compact view: `transparent`, `grass`, `card` (the theme's card color) or any CSS background, such as `"#203040"` or `url(/local/garden.jpg) center / cover` | `transparent` |

A view of type **Panel** gives the card the whole page.

**Compact view:** a small card for an overview page. Tap a lamp or device button to use it, hold it for Home Assistant's dialog. The camera is fixed, so the page still scrolls on touch screens. Needs version 1.4.0 or later.

```yaml
type: custom:threedash-card
view: compact
aspect_ratio: 1.05
navigation_path: /my-dashboard/3d
background: grass
```

After an update, copy the new `3dash-card.js` as well.

## Devices

Besides lights, any Home Assistant entity can sit on the plan: a vacuum, a switch, a temperature sensor. They show in the full and the compact view.

1. Open the editor, choose **Devices** and **Add Device**.
2. Pick the entity, then **Click Model to Place**.
3. Choose what a tap does. Sensors show their value as text.

| Tap | Does | For |
|---|---|---|
| Open details | Shows the state and main actions | all entities |
| Switch / run | Toggles, runs or presses | switches, fans, scripts, scenes, buttons and similar |
| Start or send home | Starts cleaning, or returns to the dock while cleaning | vacuums |
| Clean one room | Cleans one Home Assistant area | vacuums that support cleaning by area |

The same entity can be placed more than once, for example one vacuum button per room. Holding a button always opens the details.

**Value from another entity** (under *Look*) shows a second entity's value next to the icon, for example the time remaining on the dishwasher button. It appears only while that entity has a value.

## The 3D model

- **Format:** one `.glb` file in meters, up to 500 MB. Every device loads the whole file, so smaller is better, especially on phones. Large textures and very detailed furniture are the usual causes of big files.
- **Exporting from Blender:** turn on **Apply Modifiers**, otherwise walls made by modifiers are missing. Limit the export to visible and renderable objects to leave out helper objects.
- **Lamp shades:** name a shade `Lampenschirm…` or `Lampshade…` and place the lamp inside it. The shade then lets the light through, glows in the color of the lamp and switches it when tapped. Needs version 1.7.0 or later.
- **Ceilings:** name each room floor `Boden…` or `Floor…`. The room then gets an invisible ceiling at the top of its walls, so the sun only comes in through windows and doors. Needs version 1.8.0 or later.
- **Rooms:** the same floors tell the app which room each lamp is in. A lamp lights only its own room and, if it casts shadows, the rooms next to it, so light falls through open doors but not through walls. **Settings → Render → lamp shadows**: 512 gives shadows to 13 lamps, 256 to 53. Needs version 1.9.0 or later.
- **Replacing it:** **Settings → System → Replace Model** swaps only the file, for all devices. Lights and settings stay. Keep the same origin, orientation and scale, because everything is placed by coordinates.

**Settings → Environment → Model Orientation** tells the app where north is, so the sun shines in from the right side. While the page is open, a compass lies on the model: drag the dial until its red needle points to real north.

**Settings → Render → Textures** chooses the look. *On* uses the model's materials, including transparent glass. *Off* (the default) draws everything in one opaque color, so window panes are no longer see-through.

## What is shared

| Shared by all devices | Separate on each device |
|---|---|
| 3D model | Theme |
| Lights, devices, displays, shadow walls, tubes | Camera and home view |
| Side panel | Render settings |
| Location | |

Open dashboards pick up changes from other devices within about 30 seconds. If two devices edit the same section at once, the last change wins.

The data lives in the app's `/data` folder and is part of its Home Assistant backup.

**Access:** every Home Assistant user who can open the app can edit the setup and control devices with the app's rights.

**External service:** weather effects send the configured location to [Open-Meteo](https://open-meteo.com/). Turn them off under **Settings → Environment**.

## Troubleshooting

| Problem | Solution |
|---|---|
| Some lamps do not light up the room | Update to 1.3.3 or later. |
| Walls are missing | Export the model again with modifiers applied. |
| Windows are opaque | Turn on **Textures**, or export the model without panes. |
| Lights are in the wrong place after replacing the model | Export the model with the same origin, orientation and scale as before. |
| The camera looks off after replacing the model | Use **Reset** under **Settings → Controls → Home View**. |
| The card reports "App not found" | Turn on **Show in sidebar** for the app, or set `slug` in the card. |

## Development

Built with React, TypeScript, Babylon.js and Vite, plus a small Node server.

```bash
git clone -b server-storage https://github.com/Sedrah87/3Dash_webapp.git
cd 3Dash_webapp
npm ci
npm run dev            # development server
npx tsc --noEmit       # type check
npm run build:addon    # build the app into 3dash-addon/app
```

The built files in `3dash-addon/app` are committed, so nothing is compiled on the Home Assistant machine. For a release, also raise `version` in `3dash-addon/config.yaml`.

```
src/            Web app: 3D scene, editor, onboarding, settings
server/         Node server: storage and connection to Home Assistant
3dash-addon/    Home Assistant app with the built files and its documentation
card/           Dashboard card
public/         Demo model, fonts, icons
```

`npm run build` still creates the version that stores everything in the browser, as in the original project.

## License

[Apache-2.0](LICENSE). Based on [3Dash](https://github.com/kdcius/3Dash_webapp) by kdcius.
