# Monster Smart Lights for SignalRGB

[![Add to SignalRGB](https://marketplace.signalrgb.com/resources/add-extension-256.png)](https://go.signalrgb.com/app/addon/install?url=https://github.com/ftopete1980/monster-smart-signalrgb)

A SignalRGB add-on for Monster Smart Lighting Wi-Fi lights that support Razer Chroma. It controls them directly over your home network. You don't need Razer Synapse, the Monster desktop app or a Monster login.

**Status: early.** Finding the light, switching it to live mode and streaming have been checked on one real strip (firmware `led_rgbic 2.6.3`), using this plugin's code outside SignalRGB. It has not yet been confirmed inside SignalRGB itself. Reports are welcome in Issues.

## Set up

1. Add the lights to your Wi-Fi with the Monster Smart Lighting phone app, on the same network as your PC.
2. Click the button above, or copy `MonsterSmart.js` and `MonsterSmart.qml` into `Documents\WhirlwindFX\Plugins`.
3. Restart SignalRGB. The lights should show up by themselves.

If they don't, open the add-on's page in SignalRGB and type in the light's IP address, which your router can show you. Reserving that address in your router stops it from changing.

## Good to know

- **Five zones.** The light's live feed takes five colors, however many LEDs the strip has.
- **Which lights:** the newer ones that use the *Monster Smart Lighting* app. The older Tuya-based ones that use the *Monster Smart* app won't work.
- **Phone app:** changing the light from the phone takes it out of live mode. The plugin takes it back within about 10 seconds.
- **On exit** the light shows your chosen shutdown color, or turns off. The shutdown color replaces the solid color saved on the light. Your saved effects are not changed.

## Protocol

UDP, little-endian. Serials are 15 characters, padded with zeros to 16 bytes.

| Message | Send to | Contents |
|---|---|---|
| Hello | light, port 64000 | `u16` 1, `u16` token, `u16` port, `char[16]` serial or `ALL_DEVICE` |
| Control | light, port 64000 | `u8` 2, on, mode, r, g, b, brightness, zone, `char[16]` serial, `u8` temporary |
| Colors | the light or 239.255.255.250, on the port from Hello | `u16` 3, `u16` token, 5 × r, g, b |
| Status (reply) | the sender | `u8` 0, then the same fields as Control |

- You pick the token and port. There is no key or password.
- Mode 0 is the live feed and mode 1 is a solid color.
- A Hello to `ALL_DEVICE` can be sent to 255.255.255.255 to find lights. Each one replies with its serial.
- Control needs the real serial.
- With temporary set to 1, a solid color didn't take the light out of live mode. With 0 it did.

## Not affiliated

This is an unofficial project. It isn't made or endorsed by Monster, JEM Accessories, Razer or SignalRGB.

MIT licence.
