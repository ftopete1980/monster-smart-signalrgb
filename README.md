# Monster Smart Lights for SignalRGB

A SignalRGB add-on for Monster Smart Lighting Wi-Fi lights that support Razer Chroma. It controls them directly over your home network. You don't need Razer Synapse, the Monster desktop app or a Monster login.

**Status: early.** Tested on one real strip (firmware `led_rgbic 2.6.3`). Reports are welcome in Issues.

## Set up

1. Add the lights to your Wi-Fi with the Monster Smart Lighting phone app, on the same network as your PC.
2. Download this repo (Code > Download ZIP) and copy `MonsterSmart.js` and `MonsterSmart.qml` into `Documents\WhirlwindFX\Plugins`.
3. Restart SignalRGB. The lights should show up by themselves.

If they don't, open the add-on's page in SignalRGB and type in the light's IP address, which your router can show you. Reserving that address in your router stops it from changing.

## Good to know

- **One color at a time.** The whole light shows a single color that follows your effect. By default that's the brightest spot passing over the light, so it pulses with moving effects. Set **Whole bar follows** to Average for something calmer.
- **Why not separate cells?** The light has a five-color live feed, but on the strip tested it strobes at every speed from 5 to 500 packets a second and shows only the first color. Per-LED patterns do work, but the light saves each one to permanent memory, so streaming them could wear it out.
- **Colors setting:** *Whole bar* is the normal mode. *Light's own effect* leaves the light alone, so it keeps playing whatever you set in the phone app. *14 cells (slow)* needs a separate helper program that **isn't included here**; without it you get the whole bar color.
- **Which lights:** the newer ones that use the *Monster Smart Lighting* app. The older Tuya-based ones that use the *Monster Smart* app won't work.
- **Phone app:** while SignalRGB is running it takes the light back within about 2 seconds of a change on the phone.
- **On exit** the light shows your chosen shutdown color, or turns off. The shutdown color replaces the solid color saved on the light. Your saved effects are not changed.

## Protocol

UDP, little-endian. Serials are 15 characters, padded with zeros to 16 bytes.

| Message | Send to | Contents |
|---|---|---|
| Hello | light, port 64000 | `u16` 1, `u16` token, `u16` port, `char[16]` serial or `ALL_DEVICE` |
| Control | light, port 64000 | `u8` 2, on, mode, r, g, b, brightness, zone, `char[16]` serial, `u8` temporary |
| Live colors (not used) | the light, on the port from Hello | `u16` 3, `u16` token, 5 × r, g, b |
| Status (reply) | the sender | `u8` 0, then the same fields as Control |

- You pick the token and port. There is no key or password.
- Mode 0 is the live feed and mode 1 is a solid color.
- A Hello to `ALL_DEVICE` can be sent to 255.255.255.255 to find lights. Each one replies with its serial.
- Control needs the real serial.
- With temporary set to 1, a solid color shows at once and stays until the next one, and the light's mode setting doesn't change. With 0 the light switches to solid color mode.
- Setting a different zone number for each color didn't give separate zones: the last color won.

## Not affiliated

This is an unofficial project. It isn't made or endorsed by Monster, JEM Accessories, Razer or SignalRGB.

MIT licence.
